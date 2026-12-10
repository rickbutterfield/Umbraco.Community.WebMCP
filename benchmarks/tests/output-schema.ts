// A small JSON Schema validator for checking a tool's result against its outputSchema. It supports what the package's
// output schemas use: type (a name or an array of names), properties, required, items, anyOf, oneOf, enum and const.
// Any other keyword is ignored, and an empty schema ({}), true or a non-object schema accepts anything.

/**
 * Returns the path and reason of the first place `value` doesn't match `schema`, or undefined when it matches.
 * Paths look like `$.items[0].name`, with `$` as the root.
 */
export function findOutputSchemaMismatch(value: unknown, schema: unknown, path = '$'): string | undefined {
	if (!isPlainObject(schema)) return undefined;
	const s = schema;

	if ('const' in s && !isDeepEqual(value, s.const)) {
		return `${path}: expected ${JSON.stringify(s.const)}`;
	}
	if (Array.isArray(s.enum) && !s.enum.some((x) => isDeepEqual(value, x))) {
		return `${path}: expected one of ${JSON.stringify(s.enum)}`;
	}

	if (s.type !== undefined) {
		const types: Array<string> = Array.isArray(s.type) ? s.type : [s.type];
		if (!types.some((type) => isOfType(value, type))) {
			return `${path}: expected ${types.join(' or ')}, got ${describeType(value)}`;
		}
	}

	if (Array.isArray(s.anyOf) && !s.anyOf.some((x) => findOutputSchemaMismatch(value, x, path) === undefined)) {
		const reasons = s.anyOf.map((x: unknown) => findOutputSchemaMismatch(value, x, path));
		return `${path}: matches none of the anyOf alternatives (${reasons.join('; ')})`;
	}
	if (Array.isArray(s.oneOf)) {
		const matching = s.oneOf.filter((x) => findOutputSchemaMismatch(value, x, path) === undefined).length;
		if (matching !== 1) return `${path}: matches ${matching} of the oneOf alternatives, expected exactly 1`;
	}

	if (isPlainObject(value)) {
		for (const name of Array.isArray(s.required) ? s.required : []) {
			if (!(name in value)) return `${path}.${name}: required property is missing`;
		}
		for (const [name, propertySchema] of Object.entries(isPlainObject(s.properties) ? s.properties : {})) {
			if (name in value) {
				const mismatch = findOutputSchemaMismatch(value[name], propertySchema, `${path}.${name}`);
				if (mismatch) return mismatch;
			}
		}
	}

	if (Array.isArray(value) && s.items !== undefined) {
		for (let i = 0; i < value.length; i++) {
			const mismatch = findOutputSchemaMismatch(value[i], s.items, `${path}[${i}]`);
			if (mismatch) return mismatch;
		}
	}

	return undefined;
}

/** Throws an error naming the tool and the first mismatching path when `value` doesn't match `schema`. */
export function assertMatchesOutputSchema(toolName: string, value: unknown, schema: unknown): void {
	const mismatch = findOutputSchemaMismatch(value, schema);
	if (mismatch) throw new Error(`The ${toolName} result doesn't match its outputSchema at ${mismatch}`);
}

function isPlainObject(value: unknown): value is Record<string, any> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeType(value: unknown): string {
	return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

function isOfType(value: unknown, type: string): boolean {
	switch (type) {
		case 'null':
			return value === null;
		case 'array':
			return Array.isArray(value);
		case 'object':
			return isPlainObject(value);
		case 'integer':
			return Number.isInteger(value);
		case 'number':
			return typeof value === 'number';
		case 'string':
		case 'boolean':
			return typeof value === type;
		default:
			return false;
	}
}

function isDeepEqual(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}
