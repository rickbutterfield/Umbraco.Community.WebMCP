import type { UmbVariantId } from '@umbraco-cms/backoffice/variant';

/** The part of the workspace's `propertyWriteGuard` the tools use. */
export interface UmbWebMcpPropertyWriteGuard {
	getIsPermittedForVariantAndProperty(
		propertyVariantId: UmbVariantId,
		propertyType: { unique: string },
		datasetVariantId: UmbVariantId,
	): boolean;
}

export interface UmbWebMcpGuardedProperty {
	unique: string;
	alias: string;
	variesByCulture: boolean;
	variesBySegment: boolean;
}

/**
 * Throws when the workspace's property write guard doesn't let the current user change the property, as the editor
 * would show it read-only. Umbraco 19 locks a culture the user has no access to, and, without the invariant-for-variant
 * permission, the shared (culture-invariant) properties of a document that varies by culture. The server drops such a
 * value without an error, so the tool has to refuse it.
 * @param guard The workspace's propertyWriteGuard.
 * @param property The property being written.
 * @param dataset The variant being edited: the culture of the document, or invariant when it doesn't vary.
 * @param documentVariesByCulture Whether the document varies by culture.
 */
export function assertPropertyWritable(
	guard: UmbWebMcpPropertyWriteGuard,
	property: UmbWebMcpGuardedProperty,
	dataset: UmbVariantId,
	documentVariesByCulture: boolean,
) {
	const propertyVariant = dataset.toVariant(property.variesByCulture, property.variesBySegment);
	if (guard.getIsPermittedForVariantAndProperty(propertyVariant, property, dataset)) return;
	throw new Error(
		documentVariesByCulture && !property.variesByCulture
			? `You don't have permission to edit shared properties on this document: "${property.alias}" does not vary by culture, and your user group lacks the permission to edit shared properties on content that varies by culture. Nothing was changed.`
			: `You don't have permission to edit "${property.alias}"${dataset.culture ? ` in ${dataset.culture}` : ''}. Nothing was changed.`,
	);
}
