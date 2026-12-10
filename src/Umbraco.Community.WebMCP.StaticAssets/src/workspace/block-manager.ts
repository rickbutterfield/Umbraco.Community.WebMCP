import { waitUntil } from '../utils.ts';
import {
	externalContentKeys,
	hasLayoutKey,
	insertBlock,
	withLayoutKeys,
	type UmbBlockLayoutEntry,
} from './block-layout.ts';
import {
	UmbBlockManagerContext,
	type UmbBlockDataModel,
	type UmbBlockDataObjectModel,
	type UmbBlockWorkspaceOriginData,
} from '@umbraco-cms/backoffice/block';
import type { UmbBlockTypeBaseModel } from '@umbraco-cms/backoffice/block-type';

/**
 * A layout entry as Umbraco 19's block manager types it, with a key. Umbraco 17 and 18 have no key at runtime, so the
 * package works with `UmbBlockLayoutEntry`, where it's optional, and only this class converts between the two.
 */
export type UmbWebMcpManagedLayoutEntry = UmbBlockLayoutEntry & { key: string };

/** A block the manager created, not yet inserted. Its layout entry has a key on Umbraco 19 only. */
export interface UmbWebMcpCreatedBlock {
	layout: UmbBlockLayoutEntry;
	content: UmbBlockDataModel;
	settings?: UmbBlockDataModel;
}

/** Where to insert a block: at an index of the root, or of an area of a Block Grid block. */
export interface UmbWebMcpBlockOrigin extends UmbBlockWorkspaceOriginData {
	index: number;
	parentUnique: string | null;
	areaKey: string | null;
}

/**
 * The backoffice's block manager, for Block List and Block Grid alike, without the property editor that normally
 * hosts it. Creating a block goes through the manager's own code, so it gets the property value presets, the settings
 * data and the expose entries a block added in the editor gets. Inserting puts the layout entry where the origin says,
 * including into a Block Grid area, which Block List's manager can't do and Block Grid's isn't exported to do.
 */
export class UmbWebMcpBlockManager extends UmbBlockManagerContext<
	UmbBlockTypeBaseModel,
	UmbWebMcpManagedLayoutEntry,
	UmbWebMcpBlockOrigin
> {
	/** Whether this Umbraco has layout entry keys and Library blocks (19 and later). */
	static readonly hasLayoutKeys = 'isExternalContentOf' in UmbBlockManagerContext.prototype;

	/**
	 * The content keys of the Library blocks, nested ones included. Umbraco 19's manager fetches those Elements for
	 * these keys and ignores content edits to them; its Block List version reads the root only. Umbraco 17 and 18 never
	 * call it.
	 */
	protected override _collectExternalContentKeys(layouts: Array<UmbWebMcpManagedLayoutEntry>): Array<string> {
		return externalContentKeys(layouts);
	}

	/**
	 * Waits for the Elements of Library blocks to arrive. The manager fetches them after the layouts are set, so their
	 * content isn't there straight away. Returns the content keys still missing after `maxMs`: an Element that was
	 * deleted, or one the user can't read, never arrives.
	 */
	async whenExternalContentLoaded(signal?: AbortSignal, maxMs = 3000): Promise<Array<string>> {
		const missing = () => externalContentKeys(this.getEntries()).filter((key) => !this.getContentOf(key));
		await waitUntil(() => missing().length === 0, signal, maxMs);
		return missing();
	}

	/** The layout entries. On Umbraco 17 and 18 they have no key. */
	getEntries(): Array<UmbBlockLayoutEntry> {
		return this.getLayouts();
	}

	/**
	 * Sets the layout entries. On Umbraco 17 and 18 they have no key, whatever the 19 types say. On 19 the Block Grid
	 * matches entries by key, but its manager and the server give a key to the root entries only, so every entry gets
	 * one here, as it would have been created with.
	 */
	setEntries(entries: Array<UmbBlockLayoutEntry>) {
		this.setLayouts(
			(UmbWebMcpBlockManager.hasLayoutKeys ? withLayoutKeys(entries) : entries) as Array<UmbWebMcpManagedLayoutEntry>,
		);
	}

	async createWithPresets(
		contentElementTypeKey: string,
		partialLayoutEntry?: Omit<UmbBlockLayoutEntry, 'contentKey' | 'key'>,
	): Promise<UmbBlockDataObjectModel<UmbWebMcpManagedLayoutEntry> | undefined> {
		return this._createBlockData(contentElementTypeKey, partialLayoutEntry);
	}

	/** Creates a block with the element type's presets, as `createWithPresets`, typed as the package reads it. */
	createBlock(
		contentElementTypeKey: string,
		partialLayoutEntry?: Omit<UmbBlockLayoutEntry, 'contentKey' | 'key'>,
	): Promise<UmbWebMcpCreatedBlock | undefined> {
		return this.createWithPresets(contentElementTypeKey, partialLayoutEntry);
	}

	insert(
		layoutEntry: UmbBlockLayoutEntry,
		content: UmbBlockDataModel,
		settings: UmbBlockDataModel | undefined,
		originData: UmbWebMcpBlockOrigin,
	): boolean {
		// Umbraco 19 matches entries by key, so the entry needs one, whichever way it was created. 17 and 18 have none.
		const entry =
			UmbWebMcpBlockManager.hasLayoutKeys && !hasLayoutKey(layoutEntry)
				? { ...layoutEntry, key: layoutEntry.contentKey }
				: layoutEntry;
		this.setEntries(
			insertBlock(this.getEntries(), entry, {
				parentKey: originData.parentUnique,
				areaKey: originData.areaKey,
				index: originData.index,
			}),
		);
		// Adds the content and settings, and exposes the block in the current variant (and mandatory languages)
		this.insertBlockData(entry as UmbWebMcpManagedLayoutEntry, content, settings, originData);
		return true;
	}
}
