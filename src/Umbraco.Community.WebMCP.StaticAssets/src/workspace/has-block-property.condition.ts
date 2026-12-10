import { hasBlockEditor } from './block-layout.ts';
import { UMB_CONTENT_WORKSPACE_CONTEXT } from '@umbraco-cms/backoffice/content';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UmbDataTypeItemRepositoryManager } from '@umbraco-cms/backoffice/data-type';
import type { UmbConditionConfigBase, UmbConditionControllerArguments } from '@umbraco-cms/backoffice/extension-api';
import { UmbConditionBase } from '@umbraco-cms/backoffice/extension-registry';
import { mergeObservables } from '@umbraco-cms/backoffice/observable-api';

/**
 * Permits an extension while the open content workspace's type has a Block List or Block Grid property, its own or
 * from a composition. It reads the data types the workspace's structure has already loaded for its properties, and
 * follows them, so it changes when the workspace moves on to a document of another type. Umbraco 17.0 to 17.2 don't
 * load data types into the structure (`contentTypeDataTypeDetailOf` arrived in 17.3), so there it asks the data type
 * item repository for their editors instead.
 */
export class UmbWebMcpHasBlockPropertyCondition extends UmbConditionBase<UmbConditionConfigBase> {
	#dataTypeItems?: UmbDataTypeItemRepositoryManager;

	constructor(host: UmbControllerHost, args: UmbConditionControllerArguments<UmbConditionConfigBase>) {
		super(host, args);
		this.consumeContext(UMB_CONTENT_WORKSPACE_CONTEXT, (workspace) => {
			const structure = workspace?.structure;
			this.observe(
				structure?.contentTypeDataTypeUniques,
				(uniques) => {
					if (!structure || !uniques?.length) {
						this.removeUmbControllerByAlias('observeDataTypes');
						this.permitted = false;
						return;
					}
					if (typeof structure.contentTypeDataTypeDetailOf !== 'function') {
						this.#observeDataTypeItems(uniques);
						return;
					}
					this.observe(
						mergeObservables(
							uniques.map((unique) => structure.contentTypeDataTypeDetailOf(unique)),
							(details) => hasBlockEditor(details.map((detail) => detail?.editorAlias)),
						),
						(permitted) => (this.permitted = permitted),
						'observeDataTypes',
					);
				},
				'observeDataTypeUniques',
			);
		});
	}

	/** Umbraco 17.0 to 17.2: reads the data types' editors from the item repository. */
	#observeDataTypeItems(uniques: Array<string>) {
		this.#dataTypeItems ??= new UmbDataTypeItemRepositoryManager(this);
		this.#dataTypeItems.setUniques(uniques);
		this.observe(
			this.#dataTypeItems.items,
			(items) => (this.permitted = hasBlockEditor(items.map((item) => item.propertyEditorSchemaAlias))),
			'observeDataTypes',
		);
	}
}

export { UmbWebMcpHasBlockPropertyCondition as api };
