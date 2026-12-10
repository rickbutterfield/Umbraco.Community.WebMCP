import type { UmbWebMcpTool, UmbWebMcpToolCall } from '../model-context.ts';
import { startOutcome } from '../outcome.ts';
import { MODAL_BUTTONS_SCHEMA, MODAL_OUTCOME_SCHEMA, SORTABLE_ITEMS_SCHEMA } from '../output-schemas.ts';
import { toPlain, waitUntil } from '../utils.ts';
import { findButton, findModalElement, getButtons } from './modal-buttons.ts';
import { findPicker, findPickerItem } from './picker.ts';
import { applyOrder, findSortableTable, getSortableItems, orderItems } from './sortable.ts';
import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import { UmbTableSortedEvent } from '@umbraco-cms/backoffice/components';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UmbLocalizationController } from '@umbraco-cms/backoffice/localization-api';
import { UMB_MODAL_MANAGER_CONTEXT, type UmbModalContext } from '@umbraco-cms/backoffice/modal';

const KEY_PROPERTY = { key: { type: 'string', description: 'From umbraco_list_modals.' } };

class UmbWebMcpModalWatcher extends UmbControllerBase {
	modals: ReadonlyArray<UmbModalContext> = [];

	constructor(host: UmbControllerHost) {
		super(host);
		this.consumeContext(UMB_MODAL_MANAGER_CONTEXT, (manager) => {
			if (!manager) return;
			this.observe(manager.modals, (modals) => (this.modals = modals), '_observeModals');
		});
	}

	get(key: string) {
		const modal = this.modals.find((x) => x.key === key);
		if (!modal) throw new Error(`No open modal has key "${key}". Use umbraco_list_modals.`);
		return modal;
	}

	isOpen(key: string) {
		return this.modals.some((x) => x.key === key);
	}
}

/**
 * Tools for the modals and sidebars that actions open, such as pickers, confirmations and Deploy's transfer dialogs.
 */
export function createModalTools(host: UmbControllerHost): Array<UmbWebMcpTool> {
	const watcher = new UmbWebMcpModalWatcher(host);
	const localize = new UmbLocalizationController(host);

	/**
	 * After a modal has been clicked, submitted or closed: waits for it to close and for the notifications the work
	 * it started shows, then reports them. A modal that stays open (a validation error, or a second step) is reported
	 * with closed false, and the agent carries on with umbraco_list_modals.
	 */
	async function reportAfter(key: string, outcome: ReturnType<typeof startOutcome>, signal?: AbortSignal) {
		const closed = await waitUntil(() => !watcher.isOpen(key), signal, 2000);
		return { closed, ...(await outcome.report({ settleMs: closed ? 300 : 0, signal })) };
	}

	return [
		{
			name: 'umbraco_list_modals',
			title: 'List open modals',
			description:
				'Lists the open modals and sidebars, topmost last, with the data they were opened with, their current value and their buttons (id, label and whether disabled). A modal whose items are sorted by dragging, such as Sort children, also lists them in sortableItems, in their current order.',
			annotations: { readOnlyHint: true, untrustedContentHint: true },
			outputSchema: {
				type: 'array',
				items: {
					type: 'object',
					properties: {
						key: { type: 'string' },
						alias: { type: 'string' },
						type: { type: 'string', description: 'dialog or sidebar.' },
						data: { description: 'What the modal was opened with.' },
						value: { description: 'The modal value now.' },
						buttons: {
							...MODAL_BUTTONS_SCHEMA,
							type: ['array', 'null'],
							description: 'Null when the modal is not rendered yet.',
						},
						sortableItems: { ...SORTABLE_ITEMS_SCHEMA, description: 'Only for a modal with items to sort.' },
					},
					required: ['key', 'alias', 'type', 'buttons'],
				},
			},
			async execute() {
				return watcher.modals.map((modal) => {
					const element = findModalElement(modal.key);
					const table = element ? findSortableTable(element) : undefined;
					return {
						key: modal.key,
						alias: modal.alias.toString(),
						type: modal.type,
						data: toPlain(modal.data),
						value: toPlain(modal.getValue()),
						buttons: element ? getButtons(element).map(({ id, label, disabled }) => ({ id, label, disabled })) : null,
						...(table ? { sortableItems: getSortableItems(table) } : {}),
					};
				});
			},
		},
		{
			name: 'umbraco_set_modal_value',
			title: 'Set modal value',
			description:
				"Replaces the value of an open modal. The shape depends on the modal: read its current value with umbraco_list_modals first. To choose items in a picker, use umbraco_select_picker_item instead: pickers keep their selection in their tree, and some, such as Forms' Move to, ignore this value.",
			annotations: { untrustedContentHint: true },
			inputSchema: {
				type: 'object',
				properties: { ...KEY_PROPERTY, value: { description: 'The new value.' } },
				required: ['key', 'value'],
			},
			outputSchema: {
				type: 'object',
				properties: { value: { description: 'The value the modal holds now.' } },
				required: ['value'],
			},
			async execute({ key, value }: { key: string; value: unknown }) {
				const modal = watcher.get(key);
				modal.setValue(value);
				return { value: toPlain(modal.getValue()) };
			},
		},
		{
			name: 'umbraco_select_picker_item',
			title: 'Select a picker item',
			description:
				"Selects an item in an open picker modal, such as Move to, Copy to or a content, media or document type picker, as clicking it in the picker's tree does, so the picker shows it and its confirm button is enabled. Pass the item's unique (null for the root, for example to move a form out of a folder) or its name as shown. Pickers that take several items add one per call; pass deselect to remove one. Returns the picker's selection, the items it shows and its buttons; finish with umbraco_click_modal_button.",
			annotations: { untrustedContentHint: true },
			inputSchema: {
				type: 'object',
				properties: {
					...KEY_PROPERTY,
					unique: {
						type: ['string', 'null'],
						description: 'The unique (key) of the item to pick, or null for the root.',
					},
					name: { type: 'string', description: 'The name of an item the picker shows, if you have no unique.' },
					deselect: { type: 'boolean', description: 'Remove the item from the selection instead.' },
				},
				required: ['key'],
			},
			outputSchema: {
				type: 'object',
				properties: {
					selection: {
						type: 'array',
						items: {
							type: 'object',
							properties: { unique: { type: ['string', 'null'] }, name: { type: ['string', 'null'] } },
							required: ['unique', 'name'],
						},
					},
					multiple: { type: 'boolean' },
					note: {
						type: 'string',
						description: "Set when the picker's tree didn't keep the selection, as when the picker keeps the choice itself.",
					},
					shown: {
						type: 'array',
						description: 'The tree items the picker has rendered.',
						items: {
							type: 'object',
							properties: {
								name: { type: 'string' },
								unique: { type: ['string', 'null'] },
								entityType: { type: 'string' },
								pickable: { type: 'boolean' },
							},
							required: ['name', 'unique', 'pickable'],
						},
					},
					value: {},
					buttons: MODAL_BUTTONS_SCHEMA,
				},
				required: ['selection', 'multiple', 'shown', 'value', 'buttons'],
			},
			async execute({
				key,
				unique,
				name,
				deselect,
			}: {
				key: string;
				unique?: string | null;
				name?: string;
				deselect?: boolean;
			}) {
				const modal = watcher.get(key);
				const element = findModalElement(key);
				if (!element) throw new Error(`The element for modal "${key}" is not rendered yet. Try again shortly.`);
				const picker = findPicker(element, (text) => localize.string(text));
				if (!picker) {
					throw new Error(
						'This modal has no tree to pick from, or it has not loaded yet. Read its value with umbraco_list_modals and use umbraco_set_modal_value.',
					);
				}
				const { tree, items } = picker;
				if (!tree.selection.getSelectable()) throw new Error('This picker does not allow selecting items.');
				const item = findPickerItem(items, { unique, name });
				if ('pickable' in item && !item.pickable && !deselect) {
					const pickable = items.filter((x) => x.pickable).map((x) => x.name);
					throw new Error(`"${item.name}" can't be picked here. Pickable: ${pickable.join(', ') || 'none'}.`);
				}
				if (deselect) tree.selection.deselect(item.unique);
				else tree.selection.select(item.unique);
				// The picker updates its value and buttons from the selection events
				await new Promise((resolve) => setTimeout(resolve, 100));
				// Some pickers, such as Forms 17.0's Move to, keep the choice themselves and clear the tree's selection
				const kept = deselect || tree.selection.getSelection().includes(item.unique);
				return {
					selection: tree.selection
						.getSelection()
						.map((x) => ({ unique: x, name: items.find((i) => i.unique === x)?.name ?? null })),
					multiple: tree.selection.getMultiple(),
					shown: items,
					value: toPlain(modal.getValue()),
					buttons: getButtons(element).map(({ id, label, disabled }) => ({ id, label, disabled })),
					...(kept
						? {}
						: {
								note: "The picker's tree didn't keep the selection. Some pickers keep the choice themselves: check its buttons, such as whether Move is enabled, before clicking one.",
							}),
				};
			},
		},
		{
			name: 'umbraco_sort_modal_items',
			title: 'Sort modal items',
			description:
				"Puts the items of an open sort modal, such as Sort children of a document or media item, in a new order, as dragging them does, so the modal's Sort button saves that order. Pass order: the items' uniques, or their names as shown. The items you list move to the top in that order, and the rest keep their order after them. Only the items the modal has loaded can be sorted: it loads 50 at a time, so click its Load more button first for more. Returns the new order and the modal's buttons; finish with umbraco_click_modal_button.",
			annotations: { untrustedContentHint: true },
			inputSchema: {
				type: 'object',
				properties: {
					...KEY_PROPERTY,
					order: {
						type: 'array',
						items: { type: 'string' },
						description:
							'Uniques or names of the items, in their new order, from sortableItems in umbraco_list_modals.',
					},
				},
				required: ['key', 'order'],
			},
			outputSchema: {
				type: 'object',
				properties: { sortableItems: SORTABLE_ITEMS_SCHEMA, buttons: MODAL_BUTTONS_SCHEMA },
				required: ['sortableItems', 'buttons'],
			},
			async execute({ key, order }: { key: string; order: Array<string> }, call?: UmbWebMcpToolCall) {
				watcher.get(key);
				const element = findModalElement(key);
				if (!element) throw new Error(`The element for modal "${key}" is not rendered yet. Try again shortly.`);
				// The modal loads its items after it opens
				await waitUntil(() => findSortableTable(element) !== undefined, call?.signal, 3000);
				const table = findSortableTable(element);
				if (!table) {
					throw new Error(
						'This modal has no items to sort, or they have not loaded yet. Check its sortableItems with umbraco_list_modals.',
					);
				}
				const ordered = orderItems(getSortableItems(table), order);
				applyOrder(
					table,
					ordered.map((x) => x.unique),
					(itemId) => new UmbTableSortedEvent({ itemId }),
				);
				await new Promise((resolve) => setTimeout(resolve, 100));
				return {
					sortableItems: getSortableItems(table),
					buttons: getButtons(element).map(({ id, label, disabled }) => ({ id, label, disabled })),
				};
			},
		},
		{
			name: 'umbraco_click_modal_button',
			title: 'Click modal button',
			description:
				'Clicks a button in an open modal, such as Delete, Submit or Choose, then reports whether the modal closed and the notifications it caused. Pass the button id where it has one, because labels change when the backoffice is translated; otherwise its label. Prefer this to umbraco_submit_modal, because many modals do their work in the button handler before submitting.',
			annotations: { consequentialHint: true },
			inputSchema: {
				type: 'object',
				properties: {
					...KEY_PROPERTY,
					id: { type: 'string', description: 'A button id from umbraco_list_modals. Preferred to label.' },
					label: { type: 'string', description: 'A button label from umbraco_list_modals, if it has no id.' },
				},
				required: ['key'],
			},
			outputSchema: MODAL_OUTCOME_SCHEMA,
			async execute({ key, id, label }: { key: string; id?: string; label?: string }, call?: UmbWebMcpToolCall) {
				watcher.get(key);
				const element = findModalElement(key);
				if (!element) throw new Error(`The element for modal "${key}" is not rendered yet. Try again shortly.`);
				const button = findButton(getButtons(element), { id, label });
				const outcome = startOutcome();
				button.element.click();
				return reportAfter(key, outcome, call?.signal);
			},
		},
		{
			name: 'umbraco_submit_modal',
			title: 'Submit modal',
			description:
				'Submits an open modal with its current value, straight through its context. This skips any work the modal does in its own button handler, so use umbraco_click_modal_button when the modal has a confirm button.',
			annotations: { consequentialHint: true },
			inputSchema: { type: 'object', properties: KEY_PROPERTY, required: ['key'] },
			outputSchema: MODAL_OUTCOME_SCHEMA,
			async execute({ key }: { key: string }, call?: UmbWebMcpToolCall) {
				const modal = watcher.get(key);
				const outcome = startOutcome();
				modal.submit();
				return reportAfter(key, outcome, call?.signal);
			},
		},
		{
			name: 'umbraco_close_modal',
			title: 'Close modal',
			description: 'Closes an open modal without submitting it, as its cancel or close button does.',
			inputSchema: { type: 'object', properties: KEY_PROPERTY, required: ['key'] },
			outputSchema: MODAL_OUTCOME_SCHEMA,
			async execute({ key }: { key: string }, call?: UmbWebMcpToolCall) {
				const modal = watcher.get(key);
				const outcome = startOutcome();
				modal.reject();
				return reportAfter(key, outcome, call?.signal);
			},
		},
	];
}
