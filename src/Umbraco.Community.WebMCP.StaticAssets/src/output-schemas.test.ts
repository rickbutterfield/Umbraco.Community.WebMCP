import { expect } from '@open-wc/testing';
import * as outputSchemas from './output-schemas.js';

/**
 * The problems in a schema and what it holds: a `required` key that `properties` doesn't define can never be told
 * apart from a typo, and `additionalProperties: false` would reject output a tool is free to add to.
 */
function findProblems(schema: unknown, path: string): Array<string> {
	if (!schema || typeof schema !== 'object') return [];
	if (Array.isArray(schema)) return schema.flatMap((entry, i) => findProblems(entry, `${path}[${i}]`));
	const node = schema as Record<string, unknown>;
	const problems: Array<string> = [];
	if (node.additionalProperties === false) problems.push(`${path} is closed`);
	if (Array.isArray(node.required)) {
		const defined = Object.keys((node.properties as object | undefined) ?? {});
		for (const key of node.required as Array<string>) {
			if (!defined.includes(key)) problems.push(`${path} requires "${key}", which it does not define`);
		}
	}
	for (const [key, value] of Object.entries(node)) problems.push(...findProblems(value, `${path}.${key}`));
	return problems;
}

describe('output schemas', () => {
	for (const [name, schema] of Object.entries(outputSchemas)) {
		it(`${name} requires only keys it defines and is not closed`, () => {
			expect(findProblems(schema, name)).to.deep.equal([]);
		});
	}

	it('describe a successful open path as only needing navigatedTo', () => {
		expect(outputSchemas.OPEN_PATH_SCHEMA.required).to.deep.equal(['navigatedTo']);
		expect(Object.keys(outputSchemas.OPEN_PATH_SCHEMA.properties)).to.include.members([
			'workspaceReady',
			'workspaceTools',
			'workspace',
		]);
	});
});
