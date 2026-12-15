import type { UmbWebMcpToolsetApi } from '../extension-types.ts';
import type { UmbWebMcpTool, UmbWebMcpToolCall } from '../model-context.ts';
import { startOutcome } from '../outcome.ts';
import { DOCUMENT_STATE_SCHEMA, OK_SCHEMA, SAVE_DOCUMENT_SCHEMA } from '../output-schemas.ts';
import { toPlain, waitUntil, whenWorkspaceReady } from '../utils.ts';
import { assertPropertyWritable } from './property-write-guard.ts';
import {
	configToObject,
	describeValueShapeWithSchemaFallback,
	getBlockElementTypeKeys,
	type UmbWebMcpElementType,
} from './property-value-shape.ts';
import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UmbDataTypeDetailRepository, type UmbDataTypeDetailModel } from '@umbraco-cms/backoffice/data-type';
import {
	UMB_DOCUMENT_PUBLISHING_WORKSPACE_CONTEXT,
	UMB_DOCUMENT_WORKSPACE_CONTEXT,
	type UmbDocumentPublishingWorkspaceContext,
	type UmbDocumentWorkspaceContext,
} from '@umbraco-cms/backoffice/document';
import { UmbDocumentTypeDetailRepository } from '@umbraco-cms/backoffice/document-type';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';
import { DataTypeService } from '@umbraco-cms/backoffice/external/backend-api';
import { UmbId } from '@umbraco-cms/backoffice/id';
import { UMB_MODAL_MANAGER_CONTEXT, type UmbModalContext } from '@umbraco-cms/backoffice/modal';
import { tryExecute } from '@umbraco-cms/backoffice/resources';
import { UmbVariantId } from '@umbraco-cms/backoffice/variant';

interface UmbVariantInput {
	culture?: string | null;
	segment?: string | null;
}

const VARIANT_PROPERTIES = {
	culture: { type: ['string', 'null'], description: 'The culture, for example en-US. Omit for invariant content.' },
	segment: { type: ['string', 'null'], description: 'The segment. Omit unless the document type varies by segment.' },
};

const CULTURES_PROPERTY = {
	cultures: {
		type: 'array',
		items: { type: 'string' },
		description:
			'For documents that vary by culture: the cultures to act on, such as ["en-US", "da"], from variantOptions in umbraco_get_document_state. The tool answers the dialog that asks which variants, as choosing them there does.',
	},
};

const ELEMENT_TYPE_SCHEMA = {
	type: 'object',
	properties: {
		alias: { type: 'string' },
		name: { type: 'string' },
		variesByCulture: { type: 'boolean' },
		variesBySegment: { type: 'boolean' },
		properties: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					alias: { type: 'string' },
					name: { type: 'string' },
					dataTypeKey: { type: 'string' },
					editorAlias: { type: ['string', 'null'] },
					variesByCulture: { type: 'boolean' },
					variesBySegment: { type: 'boolean' },
				},
			},
		},
	},
};

const VALUE_SHAPE_SCHEMA = {
	type: 'object',
	properties: {
		alias: { type: 'string', description: 'Only when asked by alias.' },
		culture: { type: ['string', 'null'], description: 'Only when asked by alias.' },
		segment: { type: ['string', 'null'], description: 'Only when asked by alias.' },
		dataTypeKey: { type: 'string' },
		dataTypeName: { type: 'string' },
		editorAlias: { type: ['string', 'null'] },
		editorUiAlias: { type: ['string', 'null'] },
		shape: { type: 'string', description: 'The stored value type, written as TypeScript.' },
		example: {},
		notes: { type: 'array', items: { type: 'string' } },
		inferred: { type: 'boolean', description: 'True when the editor is unknown and shape comes from the current value.' },
			jsonSchema: {
				description: "Only for editors without a description here: the JSON Schema Umbraco gives for the editor's value.",
			},
			valueTypeName: { type: ['string', 'null'], description: 'Only with jsonSchema: the value type name in Umbraco.' },
		allowedValues: { type: 'array' },
		config: {
			type: 'object',
			description: 'The data type configuration by alias. For block editors, without blocks: blockTypes has them.',
		},
		blockTypes: {
			type: 'array',
			description:
				"Only for block editors: each block type with its element types and the rest of its settings from the data type, such as allowAtRoot, areas and columnSpanOptions.",
			items: {
				type: 'object',
				properties: {
					label: { type: 'string' },
					contentElementTypeKey: { type: 'string' },
					contentElementType: ELEMENT_TYPE_SCHEMA,
					settingsElementTypeKey: { type: 'string' },
					settingsElementType: ELEMENT_TYPE_SCHEMA,
				},
			},
		},
		currentValue: { description: 'Only with includeCurrentValue, when asked by alias.' },
	},
	required: ['dataTypeKey', 'editorAlias', 'editorUiAlias', 'shape', 'notes', 'inferred', 'config'],
};

/** Whether a block type setting says nothing: null, an empty string or an empty list. */
const isEmptySetting = (value: unknown) =>
	value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

/** A property of the open document, with the key of its data type. */
interface UmbDocumentPropertyRef {
	alias: string;
	dataTypeKey: string;
	variesByCulture: boolean;
	variesBySegment: boolean;
}

interface UmbCultureOption {
	unique: string;
	culture: string | null;
	language: string | null;
	isMandatory: boolean;
	isDefault: boolean;
	name: string | null;
	state: string | null;
	readOnly: boolean;
}

/** The first value of an observable, such as the workspace's variant options. */
const firstValue = <T>(observable: { subscribe(next: (value: T) => void): { unsubscribe(): void } }) =>
	new Promise<T>((resolve) => {
		let done = false;
		const subscription = observable.subscribe((value) => {
			if (done) return;
			done = true;
			resolve(value);
			queueMicrotask(() => subscription.unsubscribe());
		});
	});

/**
 * Document tools, registered as a `webMcpWorkspaceToolset` so they exist only while a document workspace is open.
 */
export class UmbDocumentWebMcpToolset extends UmbControllerBase implements UmbWebMcpToolsetApi {
	#workspace?: UmbDocumentWorkspaceContext;
	#publishing?: UmbDocumentPublishingWorkspaceContext;
	#modals: ReadonlyArray<UmbModalContext> = [];
	#dataTypeRepository?: UmbDataTypeDetailRepository;
	#documentTypeRepository?: UmbDocumentTypeDetailRepository;

	constructor(host: UmbControllerHost) {
		super(host);

		this.consumeContext(UMB_DOCUMENT_PUBLISHING_WORKSPACE_CONTEXT, (publishing) => {
			this.#publishing = publishing;
		});

		this.consumeContext(UMB_DOCUMENT_WORKSPACE_CONTEXT, (workspace) => {
			this.#workspace = workspace;
		});

		// Saving or publishing a document that varies by culture opens a dialog to choose the variants
		this.consumeContext(UMB_MODAL_MANAGER_CONTEXT, (manager) => {
			if (!manager) return;
			this.observe(manager.modals, (modals) => (this.#modals = modals), '_observeModals');
		});
	}

	/**
	 * The culture variants the save and publish dialogs offer (one per language when the document type varies by
	 * culture), with whether each exists, is mandatory or is read-only for the current user.
	 */
	async #getCultureOptions(): Promise<Array<UmbCultureOption>> {
		const workspace = this.#getWorkspace();
		const options = ((await firstValue(workspace.variantOptions as any)) ?? []) as Array<any>;
		return options
			.filter((option) => !option.segment)
			.map((option) => ({
				unique: option.unique,
				culture: option.culture ?? null,
				language: option.language?.name ?? null,
				isMandatory: Boolean(option.language?.isMandatory),
				isDefault: Boolean(option.language?.isDefault),
				name: option.variant?.name ?? null,
				state: option.variant?.state ?? null,
				readOnly: workspace.readOnlyGuard?.getIsPermittedForVariant?.(UmbVariantId.Create(option)) ?? false,
			}));
	}

	/**
	 * The variant ids to answer the dialog with, one per culture asked for. Throws an error that lists the cultures
	 * there are, and refuses read-only ones. When publishing, mandatory languages that aren't published yet must be in
	 * the selection, or the server refuses the publish.
	 */
	async #selectCultures(cultures: Array<string>, publishing: boolean) {
		const options = await this.#getCultureOptions();
		const available = () => options.map((x) => x.culture ?? 'invariant').join(', ');
		const selected = cultures.map((culture) => {
			const option = options.find((x) => (x.culture ?? '').toLowerCase() === culture.toLowerCase());
			if (!option) throw new Error(`"${culture}" is not a culture of this document. Cultures: ${available()}.`);
			if (option.readOnly) throw new Error(`You can't edit the "${option.culture}" variant.`);
			return option;
		});
		if (publishing) {
			const published = ['Published', 'PublishedPendingChanges'];
			const missing = options.filter((x) => x.isMandatory && !published.includes(x.state ?? '') && !selected.includes(x));
			if (missing.length) {
				throw new Error(
					`Mandatory languages must be published too: ${missing.map((x) => x.culture).join(', ')}. Add them to cultures.`,
				);
			}
		}
		return selected.map((x) => x.unique);
	}

	/**
	 * Runs a save or publish. If it opens the dialog to choose variants, answers it with the selection when there is
	 * one, through the modal's value, because its confirm button would rebuild the value from its own checkboxes.
	 * Without a selection, returns with the dialog open and completed false.
	 */
	async #runWithVariantDialog(work: () => Promise<unknown>, selection: Array<string> | undefined, signal?: AbortSignal) {
		const before = new Set(this.#modals.map((x) => x.key));
		let settled = false;
		let error: unknown;
		work().then(
			() => (settled = true),
			(reason) => {
				settled = true;
				error = reason;
			},
		);
		const dialog = () => this.#modals.find((x) => !before.has(x.key) && Array.isArray((x.getValue() as any)?.selection));
		await waitUntil(() => settled || dialog() !== undefined, signal, 5000);
		const modal = settled ? undefined : dialog();
		if (modal && selection) {
			modal.setValue({ ...(modal.getValue() as object), selection });
			modal.submit();
			await waitUntil(() => settled, signal, 30000);
		}
		if (error) throw error instanceof Error ? error : new Error(String(error));
		return {
			completed: settled,
			variantDialog:
				modal && !selection
					? { key: modal.key, value: toPlain(modal.getValue()), hint: 'Pass cultures to choose the variants.' }
					: undefined,
		};
	}

	/**
	 * The workspace throws a bare "Error saving content" when the server rejects a save and keeps the reason to
	 * itself; the backoffice shows it in a notification, so add the notifications the action showed to the error.
	 */
	async #rethrowWithNotifications(
		error: unknown,
		outcome: ReturnType<typeof startOutcome>,
		signal?: AbortSignal,
	): Promise<never> {
		const { notifications } = await outcome.report({ settleMs: 300, signal });
		const reasons = notifications.map((x) => [x.headline, x.message].filter(Boolean).join(': ')).filter(Boolean);
		const message = error instanceof Error ? error.message : String(error);
		throw reasons.length ? new Error(`${message} (${reasons.join('; ')})`) : error;
	}

	#getWorkspace() {
		if (!this.#workspace) throw new Error('No document workspace is open.');
		return this.#workspace;
	}

	/**
	 * The workspace, once it has loaded. A document reloads after some actions, and setting a value while it does fails
	 * with "Data is missing".
	 */
	async #getReadyWorkspace(signal?: AbortSignal) {
		const workspace = this.#getWorkspace();
		if (!(await whenWorkspaceReady(workspace, signal)))
			throw new Error('The document is still loading. Try again shortly.');
		return workspace;
	}

	async #getState() {
		const workspace = this.#getWorkspace();
		const properties = await workspace.structure.getContentTypeProperties();
		return {
			key: workspace.getUnique() ?? null,
			isNew: workspace.getIsNew() ?? false,
			hasUnsavedChanges: workspace.getHasUnpersistedChanges(),
			documentTypeKey: workspace.getContentTypeUnique() ?? null,
			variants:
				workspace
					.getVariants()
					?.map((variant) => ({
						culture: variant.culture,
						segment: null,
						name: variant.name,
						state: variant.state,
					})) ?? [],
			variantOptions: await this.#getCultureOptions(),
			properties: properties.map(({ alias, name, variesByCulture, variesBySegment, dataType, validation }) => ({
				alias,
				name,
				variesByCulture,
				variesBySegment,
				dataTypeKey: dataType.unique,
				mandatory: validation.mandatory,
			})),
			values:
				workspace.getValues()?.map(({ alias, culture, segment, value }) => ({ alias, culture, segment, value })) ?? [],
		};
	}

	async #getDataType(unique: string, cache: Map<string, Promise<UmbDataTypeDetailModel>>) {
		let dataType = cache.get(unique);
		if (!dataType) {
			this.#dataTypeRepository ??= new UmbDataTypeDetailRepository(this);
			const repository = this.#dataTypeRepository;
			dataType = repository.requestByUnique(unique).then(({ data }) => {
				if (!data) throw new Error(`Data type "${unique}" was not found.`);
				return data;
			});
			cache.set(unique, dataType);
		}
		return dataType;
	}

	/**
	 * Umbraco's value schema for a data type, from the Management API as the logged-in user. Null when the editor has no
	 * schema (404 on Umbraco 19, or an endpoint older versions don't have) or the call fails, so the caller can infer.
	 */
	async #getUmbracoValueSchema(dataTypeKey: string) {
		const { data, error } = await tryExecute(this, DataTypeService.getDataTypeByIdSchema({ path: { id: dataTypeKey } }), {
			disableNotifications: true,
		});
		return error || !data ? null : data;
	}

	/**
	 * The element types that blocks use, with their properties (including ones from compositions) and each property's
	 * data type. Element types that can't be read are left out.
	 */
	async #getElementTypes(keys: Array<string>, dataTypes: Map<string, Promise<UmbDataTypeDetailModel>>) {
		this.#documentTypeRepository ??= new UmbDocumentTypeDetailRepository(this);
		const repository = this.#documentTypeRepository;
		const readType = async (key: string) => (await repository.requestByUnique(key)).data;

		const elementTypes = new Map<string, UmbWebMcpElementType>();
		for (const key of keys) {
			const elementType = await readType(key);
			if (!elementType) continue;
			const properties = [...elementType.properties];
			const seen = new Set([key]);
			const compositions = elementType.compositions.map((x) => x.contentType.unique);
			while (compositions.length) {
				const compositionKey = compositions.shift()!;
				if (seen.has(compositionKey)) continue;
				seen.add(compositionKey);
				const composition = await readType(compositionKey);
				if (!composition) continue;
				properties.push(...composition.properties);
				compositions.push(...composition.compositions.map((x) => x.contentType.unique));
			}
			elementTypes.set(key, {
				key,
				alias: elementType.alias,
				name: elementType.name,
				variesByCulture: elementType.variesByCulture,
				variesBySegment: elementType.variesBySegment,
				properties: await Promise.all(
					properties.map(async (property) => {
						const dataType = await this.#getDataType(property.dataType.unique, dataTypes);
						return {
							alias: property.alias,
							name: property.name,
							dataTypeKey: property.dataType.unique,
							editorAlias: dataType.editorAlias ?? null,
							editorUiAlias: dataType.editorUiAlias ?? null,
							config: configToObject(dataType.values),
							variesByCulture: property.variesByCulture,
							variesBySegment: property.variesBySegment,
						};
					}),
				),
			});
		}
		return elementTypes;
	}

	/**
	 * Describes the stored value of a property of the open document, or of any data type, such as a block element type
	 * property's: the editor, its configuration, the value's shape and an example.
	 */
	async #getPropertyValueShape(
		input: UmbVariantInput & { alias?: string; dataTypeKey?: string; includeCurrentValue?: boolean },
	) {
		const workspace = this.#getWorkspace();
		let property: UmbDocumentPropertyRef | undefined;
		if (input.alias) {
			const properties = await workspace.structure.getContentTypeProperties();
			const found = properties.find((x) => x.alias === input.alias);
			if (!found) {
				throw new Error(
					`"${input.alias}" is not a property of this document. Properties: ${properties.map((x) => x.alias).join(', ') || 'none'}.`,
				);
			}
			property = { ...found, dataTypeKey: found.dataType.unique };
		} else if (!input.dataTypeKey) {
			throw new Error('Pass the alias of a property of the open document, or a dataTypeKey.');
		}

		const dataTypes = new Map<string, Promise<UmbDataTypeDetailModel>>();
		const dataTypeKey = property?.dataTypeKey ?? input.dataTypeKey!;
		const dataType = await this.#getDataType(dataTypeKey, dataTypes);
		const config = configToObject(dataType.values);
		const editorAlias = dataType.editorAlias ?? null;
		// A data type without a UI uses its schema's default, as the property does
		const editorUiAlias =
			dataType.editorUiAlias ||
			(editorAlias ? umbExtensionsRegistry.getByAlias<any>(editorAlias)?.meta?.defaultPropertyEditorUiAlias : null) ||
			null;

		const culture = property && !property.variesByCulture ? null : (input.culture ?? null);
		const segment = property && !property.variesBySegment ? null : (input.segment ?? null);
		const values = property ? (workspace.getValues() ?? []).filter((x) => x.alias === property.alias) : [];
		const current = values.find((x) => (x.culture ?? null) === culture && (x.segment ?? null) === segment);

		const elementTypes = await this.#getElementTypes(getBlockElementTypeKeys(config), dataTypes);
		const shape = await describeValueShapeWithSchemaFallback(
			{
				editorAlias,
				editorUiAlias,
				config,
				// An unknown editor's shape can come from another variant's value
				value: (current ?? values[0])?.value,
				elementTypes,
				culture,
				segment,
				newKey: () => UmbId.new(),
			},
			() => this.#getUmbracoValueSchema(dataTypeKey),
		);

		const blockTypes = elementTypes.size
			? (Array.isArray(config.blocks) ? config.blocks : []).map((block: Record<string, unknown>) => {
					const describe = (key: unknown) => {
						const elementType = typeof key === 'string' ? elementTypes.get(key) : undefined;
						return elementType
							? {
									alias: elementType.alias,
									name: elementType.name,
									variesByCulture: elementType.variesByCulture,
									variesBySegment: elementType.variesBySegment,
									// Without their configuration: ask for a property's dataTypeKey to get it
									properties: elementType.properties.map((x) => ({
										alias: x.alias,
										name: x.name,
										dataTypeKey: x.dataTypeKey,
										editorAlias: x.editorAlias,
										variesByCulture: x.variesByCulture,
										variesBySegment: x.variesBySegment,
									})),
								}
							: undefined;
					};
					const { label, contentElementTypeKey, settingsElementTypeKey, ...settings } = block;
					return {
						label: label || undefined,
						contentElementTypeKey,
						contentElementType: describe(contentElementTypeKey),
						settingsElementTypeKey: settingsElementTypeKey || undefined,
						settingsElementType: describe(settingsElementTypeKey),
						// The rest of the block type's settings (allowAtRoot, areas, columnSpanOptions), leaving out empty ones
						...Object.fromEntries(Object.entries(settings).filter(([, value]) => !isEmptySetting(value))),
					};
				})
			: undefined;

		return {
			alias: property?.alias,
			culture: property ? culture : undefined,
			segment: property ? segment : undefined,
			dataTypeKey,
			dataTypeName: dataType.name,
			editorAlias,
			editorUiAlias,
			...shape,
			// blockTypes carries the blocks, with their element types, so they aren't repeated here
			config: blockTypes ? Object.fromEntries(Object.entries(config).filter(([key]) => key !== 'blocks')) : config,
			blockTypes,
			// umbraco_get_document_state returns every value, so repeat this one only when asked
			currentValue: property && input.includeCurrentValue ? (current?.value ?? null) : undefined,
		};
	}

	getTools(): Array<UmbWebMcpTool> {
		return [
			{
				name: 'umbraco_get_document_state',
				title: 'Get open document state',
				description:
					'Returns the document open in the workspace, including unsaved edits: key, variants and names, variantOptions (every culture it can have, including ones not created yet, with whether each is mandatory or read-only), the document type properties and the current property values.',
				annotations: { readOnlyHint: true, untrustedContentHint: true },
				outputSchema: DOCUMENT_STATE_SCHEMA,
				execute: () => this.#getState(),
			},
			{
				name: 'umbraco_set_document_name',
				title: 'Set document name',
				description: 'Sets the name of the open document for a culture. Does not save.',
				inputSchema: {
					type: 'object',
					// Names belong to cultures, not segments: Umbraco 19 throws for a segmented variant's name
					properties: { name: { type: 'string' }, culture: VARIANT_PROPERTIES.culture },
					required: ['name'],
				},
				outputSchema: OK_SCHEMA,
				execute: async (input: { name: string; culture?: string | null }, call?: UmbWebMcpToolCall) => {
					(await this.#getReadyWorkspace(call?.signal)).setName(input.name, new UmbVariantId(input.culture ?? null));
					return { ok: true };
				},
			},
			{
				name: 'umbraco_get_property_value_shape',
				title: 'Get property value shape',
				description:
					"Describes the stored format of a property value, as umbraco_set_document_property_value takes it. Returns the property editor (editorAlias and editorUiAlias), the data type configuration, the shape of the value as a TypeScript type, an example, and notes such as allowed values, limits and how to build blocks. Pass includeCurrentValue for the current value as well. For block editors, blockTypes lists the allowed element types and their properties; pass a property's dataTypeKey to describe a block property. Editors it has no description for use the JSON Schema Umbraco gives for the editor (jsonSchema and valueTypeName, Umbraco 17.4+), and are otherwise described from the current value, with inferred true.",
				annotations: { readOnlyHint: true, untrustedContentHint: true },
				inputSchema: {
					type: 'object',
					properties: {
						alias: { type: 'string', description: 'The property alias, from umbraco_get_document_state.' },
						dataTypeKey: {
							type: 'string',
							description:
								"Instead of alias: a data type key, such as a block element type property's dataTypeKey from blockTypes.",
						},
						includeCurrentValue: {
							type: 'boolean',
							description: 'Also return the current value. umbraco_get_document_state returns every value already.',
						},
						...VARIANT_PROPERTIES,
					},
				},
				outputSchema: VALUE_SHAPE_SCHEMA,
				execute: (
					input: UmbVariantInput & { alias?: string; dataTypeKey?: string; includeCurrentValue?: boolean } = {},
				) => this.#getPropertyValueShape(input),
			},
			{
				name: 'umbraco_set_document_property_value',
				title: 'Set document property value',
				description:
					'Sets a property value on the open document, by property alias. The value must be in the stored format of the property editor, which umbraco_get_property_value_shape describes. Culture and segment count only for a property that varies by them. Refuses a property the user has no permission to edit. Does not save.',
				inputSchema: {
					type: 'object',
					properties: {
						alias: { type: 'string', description: 'The property alias, from umbraco_get_document_state.' },
						value: { description: 'The value, in the property editor stored format.' },
						...VARIANT_PROPERTIES,
					},
					required: ['alias', 'value'],
				},
				outputSchema: OK_SCHEMA,
				execute: async (input: UmbVariantInput & { alias: string; value: unknown }, call?: UmbWebMcpToolCall) => {
					const workspace = await this.#getReadyWorkspace(call?.signal);
					const property = await workspace.structure.getPropertyStructureByAlias(input.alias);
					if (!property) {
						const aliases = (await workspace.structure.getContentTypeProperties()).map((x) => x.alias).join(', ');
						throw new Error(`"${input.alias}" is not a property of this document. Properties: ${aliases || 'none'}.`);
					}
					// Culture and segment count only where the document and the property vary by them, as in the editor: a
					// culture passed for a shared property would store a value the server rejects on save
					const variesByCulture = workspace.getVariesByCulture() ?? false;
					const dataset = new UmbVariantId(
						variesByCulture ? (input.culture ?? null) : null,
						workspace.getVariesBySegment() ? (input.segment ?? null) : null,
					);
					assertPropertyWritable(workspace.propertyWriteGuard, property, dataset, variesByCulture);
					await workspace.setPropertyValue(
						input.alias,
						input.value,
						dataset.toVariant(property.variesByCulture, property.variesBySegment),
					);
					return { ok: true };
				},
			},
			{
				name: 'umbraco_save_document',
				title: 'Save document',
				description:
					'Saves the open document, as the Save button does, and returns any notifications it showed. Validation failures are returned as an error. For a document that varies by culture, pass cultures to save those variants; without them, the dialog to choose variants stays open and completed is false.',
				// Not consequential: a save leaves the published version live, and Rollback can restore the version before it
				annotations: { untrustedContentHint: true },
				inputSchema: { type: 'object', properties: CULTURES_PROPERTY },
				outputSchema: SAVE_DOCUMENT_SCHEMA,
				execute: async ({ cultures }: { cultures?: Array<string> } = {}, call?: UmbWebMcpToolCall) => {
					const selection = cultures?.length ? await this.#selectCultures(cultures, false) : undefined;
					const outcome = startOutcome();
					const result = await this.#runWithVariantDialog(
						() => this.#getWorkspace().requestSave(),
						selection,
						call?.signal,
					).catch((error) => this.#rethrowWithNotifications(error, outcome, call?.signal));
					return { ...result, ...(await outcome.report()), state: await this.#getState() };
				},
			},
			{
				name: 'umbraco_save_and_publish_document',
				title: 'Save and publish document',
				description:
					'Saves and publishes the open document, as the Save and publish button does, and returns the notifications it showed. For a document that varies by culture, pass cultures to publish those variants; mandatory languages that are not published yet must be included. Without cultures, the dialog to choose variants stays open and completed is false.',
				annotations: { consequentialHint: true, untrustedContentHint: true },
				inputSchema: { type: 'object', properties: CULTURES_PROPERTY },
				outputSchema: SAVE_DOCUMENT_SCHEMA,
				execute: async ({ cultures }: { cultures?: Array<string> } = {}, call?: UmbWebMcpToolCall) => {
					if (!this.#publishing) throw new Error('Publishing is not available for this document.');
					const publishing = this.#publishing;
					const selection = cultures?.length ? await this.#selectCultures(cultures, true) : undefined;
					const outcome = startOutcome();
					const result = await this.#runWithVariantDialog(
						() => publishing.saveAndPublish(),
						selection,
						call?.signal,
					).catch((error) => this.#rethrowWithNotifications(error, outcome, call?.signal));
					return { ...result, ...(await outcome.report()), state: await this.#getState() };
				},
			},
		];
	}
}

export { UmbDocumentWebMcpToolset as api };
