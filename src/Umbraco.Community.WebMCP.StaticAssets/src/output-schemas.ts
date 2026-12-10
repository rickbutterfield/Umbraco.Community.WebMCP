/**
 * JSON Schemas for what tools return, shared by the tools that return the same shape. Each describes the JSON form of
 * the value a tool's `execute` resolves with: keys set to undefined are left out, so only keys that are always set are
 * required. They are never closed (no additionalProperties: false), so a tool can return more than they describe.
 */

const STRING = { type: 'string' };
const BOOLEAN = { type: 'boolean' };
const NULLABLE_STRING = { type: ['string', 'null'] };

/** An alias and label pair, such as the action a tool ran. */
export const ALIAS_AND_LABEL_SCHEMA = {
	type: 'object',
	properties: { alias: STRING, label: STRING },
	required: ['alias', 'label'],
};

/** What an action's or modal's work reports: the notifications it showed, and where it navigated if it did. */
export const OUTCOME_PROPERTIES = {
	notifications: {
		type: 'array',
		items: {
			type: 'object',
			properties: { color: NULLABLE_STRING, headline: NULLABLE_STRING, message: NULLABLE_STRING },
			required: ['color', 'headline', 'message'],
		},
	},
	navigatedTo: { type: 'string', description: 'The new path. Only present when the action navigated.' },
};

export const WORKSPACE_INFO_SCHEMA = {
	type: 'object',
	properties: {
		workspaceAlias: NULLABLE_STRING,
		entityType: NULLABLE_STRING,
		unique: NULLABLE_STRING,
		isNew: { type: ['boolean', 'null'] },
		hasUnsavedChanges: { type: ['boolean', 'null'] },
		ready: BOOLEAN,
		actions: { type: 'array', items: ALIAS_AND_LABEL_SCHEMA },
	},
	required: ['workspaceAlias', 'entityType', 'unique', 'isNew', 'hasUnsavedChanges', 'ready', 'actions'],
};

/** What opening a backoffice path returns. The workspace keys are present only when the path opened a workspace. */
const OPEN_PATH_PROPERTIES = {
	navigatedTo: STRING,
	workspaceReady: BOOLEAN,
	workspaceTools: { type: 'array', items: STRING },
	workspace: WORKSPACE_INFO_SCHEMA,
};

export const OPEN_PATH_SCHEMA = {
	type: 'object',
	properties: OPEN_PATH_PROPERTIES,
	required: ['navigatedTo'],
};

/** What running an entity action or create option returns: its actions listed, or the outcome of running one. */
export const ENTITY_ACTION_SCHEMA = {
	type: 'object',
	properties: {
		completed: BOOLEAN,
		available: {
			type: 'array',
			description: 'Only when no action was given.',
			items: {
				type: 'object',
				properties: { alias: STRING, label: STRING, kind: NULLABLE_STRING },
				required: ['alias', 'label', 'kind'],
			},
		},
		ran: ALIAS_AND_LABEL_SCHEMA,
		...OUTCOME_PROPERTIES,
		...OPEN_PATH_PROPERTIES,
	},
	required: ['completed'],
};

export const MODAL_BUTTONS_SCHEMA = {
	type: 'array',
	items: {
		type: 'object',
		properties: { id: NULLABLE_STRING, label: STRING, disabled: BOOLEAN },
		required: ['id', 'label', 'disabled'],
	},
};

export const SORTABLE_ITEMS_SCHEMA = {
	type: 'array',
	items: { type: 'object', properties: { unique: STRING, name: STRING }, required: ['unique', 'name'] },
};

/** What a modal tool returns after it clicked, submitted or closed a modal. */
export const MODAL_OUTCOME_SCHEMA = {
	type: 'object',
	properties: { closed: BOOLEAN, ...OUTCOME_PROPERTIES },
	required: ['closed', 'notifications'],
};

/** A culture the open document can have. */
const CULTURE_OPTION_SCHEMA = {
	type: 'object',
	properties: {
		unique: STRING,
		culture: NULLABLE_STRING,
		language: NULLABLE_STRING,
		isMandatory: BOOLEAN,
		isDefault: BOOLEAN,
		name: NULLABLE_STRING,
		state: NULLABLE_STRING,
		readOnly: BOOLEAN,
	},
	required: ['unique', 'culture', 'language', 'isMandatory', 'isDefault', 'name', 'state', 'readOnly'],
};

export const DOCUMENT_STATE_SCHEMA = {
	type: 'object',
	properties: {
		key: NULLABLE_STRING,
		isNew: BOOLEAN,
		hasUnsavedChanges: BOOLEAN,
		documentTypeKey: NULLABLE_STRING,
		variants: {
			type: 'array',
			items: {
				type: 'object',
				properties: { culture: NULLABLE_STRING, segment: NULLABLE_STRING, name: STRING, state: NULLABLE_STRING },
			},
		},
		variantOptions: { type: 'array', items: CULTURE_OPTION_SCHEMA },
		properties: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					alias: STRING,
					name: STRING,
					variesByCulture: BOOLEAN,
					variesBySegment: BOOLEAN,
					dataTypeKey: STRING,
					mandatory: BOOLEAN,
				},
				required: ['alias', 'dataTypeKey'],
			},
		},
		values: {
			type: 'array',
			items: {
				type: 'object',
				properties: { alias: STRING, culture: NULLABLE_STRING, segment: NULLABLE_STRING, value: {} },
				required: ['alias'],
			},
		},
	},
	required: [
		'key',
		'isNew',
		'hasUnsavedChanges',
		'documentTypeKey',
		'variants',
		'variantOptions',
		'properties',
		'values',
	],
};

/** What saving or publishing the open document returns. */
export const SAVE_DOCUMENT_SCHEMA = {
	type: 'object',
	properties: {
		completed: BOOLEAN,
		variantDialog: {
			type: 'object',
			description: 'Only when the dialog to choose variants is still open.',
			properties: { key: STRING, value: {}, hint: STRING },
			required: ['key', 'hint'],
		},
		...OUTCOME_PROPERTIES,
		state: DOCUMENT_STATE_SCHEMA,
	},
	required: ['completed', 'notifications', 'state'],
};

/** What a tool that only sets something returns. */
export const OK_SCHEMA = { type: 'object', properties: { ok: BOOLEAN }, required: ['ok'] };

const BLOCK_PROPERTIES = {
	key: {
		type: 'string',
		description:
			'Identifies the block in the block tools: its layout entry key on Umbraco 19, its content key on 17 and 18.',
	},
	contentKey: { type: 'string', description: 'The key of its content. A Library block shares it with other blocks.' },
	isExternalContent: { type: 'boolean', description: 'Only when true: a Library block, whose content is an Element.' },
	contentLoaded: { type: 'boolean', description: 'Only when false: the Library Element could not be loaded.' },
	contentNote: { type: 'string', description: 'Why a Library block has no block type or values.' },
	index: { type: 'number' },
	blockType: NULLABLE_STRING,
	contentTypeKey: NULLABLE_STRING,
	values: { type: 'object', description: 'Property values by alias.' },
	settings: { type: 'object', description: 'Settings values by alias. Only when the block has settings.' },
	columnSpan: { type: ['number', 'null'], description: 'Block Grid only.' },
	rowSpan: { type: ['number', 'null'], description: 'Block Grid only.' },
	areas: {
		type: 'array',
		description: 'Block Grid only.',
		items: {
			type: 'object',
			properties: {
				key: STRING,
				alias: STRING,
				blocks: {
					type: 'array',
					description: 'Blocks in the area, in the shape of a block.',
					items: { type: 'object' },
				},
			},
			required: ['key', 'alias', 'blocks'],
		},
	},
};

/** The blocks of a Block List or Block Grid property, and the block types that can be added to it. */
export const BLOCKS_SCHEMA = {
	type: 'object',
	properties: {
		editor: STRING,
		min: { type: ['number', 'null'] },
		max: { type: ['number', 'null'] },
		blockTypes: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					contentTypeKey: STRING,
					name: NULLABLE_STRING,
					hasSettings: BOOLEAN,
					allowAtRoot: { type: 'boolean', description: 'Block Grid only.' },
					allowInAreas: { type: 'boolean', description: 'Block Grid only.' },
					areas: {
						type: 'array',
						description: 'Block Grid only.',
						items: { type: 'object', properties: { key: STRING, alias: STRING }, required: ['key', 'alias'] },
					},
				},
				required: ['name', 'hasSettings'],
			},
		},
		blocks: {
			type: 'array',
			items: {
				type: 'object',
				properties: BLOCK_PROPERTIES,
				required: ['key', 'index', 'blockType', 'contentTypeKey', 'values'],
			},
		},
	},
	required: ['editor', 'min', 'max', 'blockTypes', 'blocks'],
};

/** What adding a block returns: the new block's key, and the blocks. */
export const ADD_BLOCK_SCHEMA = {
	...BLOCKS_SCHEMA,
	properties: { key: STRING, ...BLOCKS_SCHEMA.properties },
	required: ['key', ...BLOCKS_SCHEMA.required],
};
