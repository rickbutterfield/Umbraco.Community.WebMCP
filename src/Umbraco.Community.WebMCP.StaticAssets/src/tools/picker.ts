import { walk } from './modal-buttons.ts';

/** The selection manager a tree's context holds, which a click on a tree item goes through. */
export interface UmbWebMcpTreeSelection {
	getSelection(): Array<string | null>;
	getMultiple(): boolean;
	getSelectable(): boolean;
	select(unique: string | null): void;
	deselect(unique: string | null): void;
}

export interface UmbWebMcpTreeContext {
	selection: UmbWebMcpTreeSelection;
	selectableFilter?: (item: any) => boolean;
}

export interface UmbWebMcpPickerItem {
	name: string;
	unique: string | null;
	entityType: string;
	/** False when the picker's filter rejects the item, such as a form when only folders can be picked. */
	pickable: boolean;
}

export interface UmbWebMcpPicker {
	/** What the picker shows: a tree, or a collection when it browses into a node that has one (Umbraco 19's document picker). */
	kind: 'tree' | 'collection';
	/** The tree's or collection's context, whose selection a click on an item goes through. */
	tree: UmbWebMcpTreeContext;
	/** The items the picker has rendered: the root items and the children of expanded items, or the collection's page. */
	items: Array<UmbWebMcpPickerItem>;
}

/** The collection context an umb-collection element holds, for the parts a picker uses. */
interface UmbWebMcpCollectionContext {
	selection: UmbWebMcpTreeSelection & { selectableFilter?: (item: any) => boolean };
	getItems(): Array<any>;
}

/** A collection item's name: document items have none of their own, only their variants' names. */
function collectionItemName(item: any): string {
	return item.name ?? item.variants?.find((x: any) => x.name)?.name ?? '';
}

/**
 * Finds the tree a picker modal renders, through the tree items in it: each one's api holds the tree context. When the
 * picker browses into a node that shows a collection, there are no tree items: the umb-collection element's api is
 * the collection context, with its own selection, which the picker listens to as it does to the tree's. Pickers that
 * are neither, such as the media picker, return undefined. Trees and collections in modals opened on top are left
 * out. Names such as the root's "#treeHeaders_content" are passed through `localize`.
 */
export function findPicker(
	modalElement: Element,
	localize: (text: string) => string = (text) => text,
): UmbWebMcpPicker | undefined {
	const isOtherModal = (element: Element) => element !== modalElement && (element as any).modalContext !== undefined;
	let tree: UmbWebMcpTreeContext | undefined;
	let collection: UmbWebMcpCollectionContext | undefined;
	const items: Array<UmbWebMcpPickerItem> = [];
	for (const element of walk(modalElement, isOtherModal)) {
		if (element.localName === 'umb-collection') {
			// The element keeps its api in a protected field
			const api = (element as any)._api as UmbWebMcpCollectionContext | undefined;
			if (api?.selection && typeof api.getItems === 'function') collection ??= api;
			continue;
		}
		const { item, api } = element as any;
		const context = api?.treeContext as UmbWebMcpTreeContext | undefined;
		if (!item || !context?.selection) continue;
		tree ??= context;
		if (context !== tree || items.some((x) => x.unique === item.unique)) continue;
		items.push({
			name: localize(item.name ?? ''),
			unique: item.unique ?? null,
			entityType: item.entityType,
			pickable: tree.selectableFilter ? tree.selectableFilter(item) !== false : true,
		});
	}
	if (tree) return { kind: 'tree', tree, items };
	if (!collection) return undefined;
	const { selection } = collection;
	return {
		kind: 'collection',
		tree: { selection, selectableFilter: selection.selectableFilter },
		items: collection.getItems().map((item) => ({
			name: localize(collectionItemName(item)),
			unique: item.unique ?? null,
			entityType: item.entityType,
			pickable: selection.selectableFilter ? selection.selectableFilter(item) !== false : true,
		})),
	};
}

/**
 * Finds the item to pick by its unique (null for the root), or else by its name, ignoring case, among the items the
 * picker has rendered. Throws an error that lists the names to choose from.
 */
export function findPickerItem(
	items: Array<UmbWebMcpPickerItem>,
	{ unique, name }: { unique?: string | null; name?: string },
): UmbWebMcpPickerItem | { unique: string | null } {
	const shown = () => items.map((x) => `${x.name} (${x.unique ?? 'null'})`).join(', ') || 'none';
	if (unique !== undefined) {
		// An item inside a collapsed folder isn't rendered, but can still be selected by its unique
		return items.find((x) => x.unique === unique) ?? { unique };
	}
	if (!name) throw new Error('Pass the unique or the name of the item to pick.');
	const matches = items.filter((x) => x.name.toLowerCase() === name.toLowerCase());
	if (matches.length === 1) return matches[0];
	if (matches.length > 1) throw new Error(`More than one item is named "${name}": pass its unique. Shown: ${shown()}.`);
	throw new Error(
		`No item named "${name}" is shown in the picker. Pass its unique if it is inside a collapsed folder. Shown: ${shown()}.`,
	);
}
