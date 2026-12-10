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
	UmbBlockLayoutEntry,
	UmbWebMcpBlockOrigin
> {
	/**
	 * The content keys of the Library blocks, nested ones included. Umbraco 19's manager fetches those Elements for
	 * these keys and ignores content edits to them; its Block List version reads the root only.
	 */
	protected override _collectExternalContentKeys(layouts: Array<UmbBlockLayoutEntry>): Array<string> {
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

	/** The layout entries. */
	getEntries(): Array<UmbBlockLayoutEntry> {
		return this.getLayouts();
	}

	/**
	 * Sets the layout entries. The Block Grid matches entries by key, but its manager and the server give a key to the
	 * root entries only, so every entry gets one here, as it would have been created with.
	 */
	setEntries(entries: Array<UmbBlockLayoutEntry>) {
		this.setLayouts(withLayoutKeys(entries));
	}

	async createWithPresets(
		contentElementTypeKey: string,
		partialLayoutEntry?: Omit<UmbBlockLayoutEntry, 'contentKey' | 'key'>,
	): Promise<UmbBlockDataObjectModel<UmbBlockLayoutEntry> | undefined> {
		return this._createBlockData(contentElementTypeKey, partialLayoutEntry);
	}

	insert(
		layoutEntry: UmbBlockLayoutEntry,
		content: UmbBlockDataModel,
		settings: UmbBlockDataModel | undefined,
		originData: UmbWebMcpBlockOrigin,
	): boolean {
		// Umbraco 19 matches entries by key, so the entry needs one, whichever way it was created
		const entry = hasLayoutKey(layoutEntry) ? layoutEntry : { ...layoutEntry, key: layoutEntry.contentKey };
		this.setEntries(
			insertBlock(this.getEntries(), entry, {
				parentKey: originData.parentUnique,
				areaKey: originData.areaKey,
				index: originData.index,
			}),
		);
		// Adds the content and settings, and exposes the block in the current variant (and mandatory languages)
		this.insertBlockData(entry, content, settings, originData);
		return true;
	}
}
