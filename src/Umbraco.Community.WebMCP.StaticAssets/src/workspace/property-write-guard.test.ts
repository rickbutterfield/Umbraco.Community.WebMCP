import { expect } from '@open-wc/testing';
import { UmbVariantId } from '@umbraco-cms/backoffice/variant';
import { assertPropertyWritable, type UmbWebMcpPropertyWriteGuard } from './property-write-guard.js';

const shared = { unique: 'p-shared', alias: 'shared', variesByCulture: false, variesBySegment: false };
const varying = { unique: 'p-varying', alias: 'varying', variesByCulture: true, variesBySegment: false };

/** A guard that denies what `denied` says, and records what it was asked. */
function guard(denied: (property: string, variant: UmbVariantId, dataset: UmbVariantId) => boolean) {
	const asked: Array<{ property: string; variant: UmbVariantId; dataset: UmbVariantId }> = [];
	const api: UmbWebMcpPropertyWriteGuard = {
		getIsPermittedForVariantAndProperty: (variant, property, dataset) => {
			asked.push({ property: property.unique, variant, dataset });
			return !denied(property.unique, variant, dataset);
		},
	};
	return { api, asked };
}

describe('assertPropertyWritable', () => {
	it('lets a property the guard permits through', () => {
		const { api } = guard(() => false);
		expect(() => assertPropertyWritable(api, shared, new UmbVariantId('en-US'), true)).to.not.throw();
	});

	it('names the shared-properties permission when a shared property on a culture-variant document is denied', () => {
		const { api } = guard((property) => property === 'p-shared');
		expect(() => assertPropertyWritable(api, shared, new UmbVariantId('en-US'), true)).to.throw(
			"You don't have permission to edit shared properties on this document",
		);
	});

	it('names the culture when a culture-varying property is denied', () => {
		const { api } = guard(() => true);
		expect(() => assertPropertyWritable(api, varying, new UmbVariantId('da'), true)).to.throw(
			`You don't have permission to edit "varying" in da`,
		);
	});

	it('does not call a shared property of an invariant document "shared"', () => {
		const { api } = guard(() => true);
		expect(() => assertPropertyWritable(api, shared, UmbVariantId.CreateInvariant(), false)).to.throw(
			`You don't have permission to edit "shared".`,
		);
	});

	it('asks the guard for the property variant: culture only where the property varies by it', () => {
		const { api, asked } = guard(() => false);
		assertPropertyWritable(api, shared, new UmbVariantId('da'), true);
		assertPropertyWritable(api, varying, new UmbVariantId('da'), true);
		expect(asked.map((x) => x.variant.culture)).to.deep.equal([null, 'da']);
		expect(asked.map((x) => x.dataset.culture)).to.deep.equal(['da', 'da']);
	});
});
