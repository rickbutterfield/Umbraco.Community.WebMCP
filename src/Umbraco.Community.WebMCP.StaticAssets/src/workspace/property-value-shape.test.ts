import { expect } from '@open-wc/testing';
import {
	configToObject,
	describeValueShape,
	describeValueShapeWithSchemaFallback,
	getBlockElementTypeKeys,
	inferShape,
	type UmbWebMcpElementType,
} from './property-value-shape.js';

/** Keys in order, so examples with new keys can be compared. */
function keys() {
	let i = 0;
	return () => `key-${++i}`;
}

const heroKey = 'hero-type';
const heroSettingsKey = 'hero-settings-type';
const heroType: UmbWebMcpElementType = {
	key: heroKey,
	alias: 'hero',
	name: 'Hero',
	variesByCulture: false,
	variesBySegment: false,
	properties: [
		{
			alias: 'headline',
			name: 'Headline',
			dataTypeKey: 'textstring',
			editorAlias: 'Umbraco.TextBox',
			editorUiAlias: 'Umb.PropertyEditorUi.TextBox',
			config: {},
			variesByCulture: false,
			variesBySegment: false,
		},
	],
};
const heroSettingsType: UmbWebMcpElementType = {
	...heroType,
	key: heroSettingsKey,
	alias: 'heroSettings',
	properties: [],
};

describe('property value shape', () => {
	it('turns a data type configuration into an object by alias', () => {
		expect(configToObject([{ alias: 'maxChars', value: 50 }])).to.deep.equal({ maxChars: 50 });
		expect(configToObject(undefined)).to.deep.equal({});
	});

	it('lists the element types a block configuration uses, once each', () => {
		const config = {
			blocks: [
				{ contentElementTypeKey: 'a', settingsElementTypeKey: 'b' },
				{ contentElementTypeKey: 'a', settingsElementTypeKey: null },
			],
		};

		expect(getBlockElementTypeKeys(config)).to.deep.equal(['a', 'b']);
		expect(getBlockElementTypeKeys({})).to.deep.equal([]);
	});

	describe('inferring a shape from a value', () => {
		it('writes objects and arrays as TypeScript', () => {
			expect(inferShape([{ key: 'a', crops: [], focalPoint: null }])).to.equal(
				'Array<{ key: string; crops: Array<unknown>; focalPoint: null }>',
			);
		});

		it('quotes keys that are not identifiers', () => {
			expect(inferShape({ 'Umbraco.BlockList': 1 })).to.equal('{ "Umbraco.BlockList": number }');
		});

		it('stops at the depth limit', () => {
			expect(inferShape({ a: { b: { c: 1 } } }, 2)).to.equal('{ a: { b: object } }');
		});
	});

	describe('describing an editor', () => {
		it('describes text, with the maximum length from the configuration', () => {
			const shape = describeValueShape({ editorAlias: 'Umbraco.TextBox', config: { maxChars: 20 } });

			expect(shape.shape).to.equal('string');
			expect(shape.inferred).to.equal(false);
			expect(shape.notes).to.include('At most 20 characters.');
		});

		it('takes the allowed values of a dropdown from its items, as strings or name and value', () => {
			const strings = describeValueShape({
				editorAlias: 'Umbraco.DropDown.Flexible',
				config: { items: ['Red', 'Blue'] },
			});
			const objects = describeValueShape({
				editorAlias: 'Umbraco.CheckBoxList',
				config: { items: [{ name: 'Red', value: 'r' }] },
			});

			expect(strings.allowedValues).to.deep.equal(['Red', 'Blue']);
			expect(strings.example).to.deep.equal(['Red']);
			expect(objects.allowedValues).to.deep.equal(['r']);
		});

		it('stores one radio button value as a string', () => {
			const shape = describeValueShape({ editorAlias: 'Umbraco.RadioButtonList', config: { items: ['Yes', 'No'] } });

			expect(shape.shape).to.equal('string');
			expect(shape.example).to.equal('Yes');
		});

		it('adds the # to hex colors, as the color picker stores them', () => {
			const shape = describeValueShape({
				editorAlias: 'Umbraco.ColorPicker',
				config: { items: [{ value: 'ff0000', label: 'Red' }] },
			});

			expect(shape.example).to.deep.equal({ label: 'Red', value: '#ff0000' });
		});

		it('builds a media picker entry with a new key and an empty media type alias', () => {
			const shape = describeValueShape({
				editorAlias: 'Umbraco.MediaPicker3',
				config: { multiple: false, validationLimit: { min: 1, max: null } },
				newKey: keys(),
			});

			expect(shape.example).to.deep.equal([
				{ key: 'key-1', mediaKey: '<media key>', mediaTypeAlias: '', focalPoint: null, crops: [] },
			]);
			expect(shape.notes).to.include('Minimum items: 1.');
			expect(shape.notes).to.include('Holds one item: multiple is off.');
		});

		it('picks the entity type of a multinode tree picker from its start node', () => {
			const shape = describeValueShape({
				editorAlias: 'Umbraco.MultiNodeTreePicker',
				config: { startNode: { type: 'media' }, maxNumber: 2 },
			});

			expect(shape.example).to.deep.equal([{ type: 'media', unique: '<media key>' }]);
			expect(shape.notes).to.include('Maximum items: 2.');
		});

		it('stores a date picker value with a time, whatever the display format', () => {
			const shape = describeValueShape({ editorAlias: 'Umbraco.DateTime', config: { format: 'YYYY-MM-DD' } });

			expect(shape.example).to.equal('2026-01-31 00:00:00');
		});

		it('uses the configured time zone in a date with a time zone', () => {
			const shape = describeValueShape({
				editorAlias: 'Umbraco.DateTimeWithTimeZone',
				config: { timeZones: { mode: 'custom', timeZones: ['Europe/London'] } },
			});

			expect((shape.example as any).timeZone).to.equal('Europe/London');
			expect(shape.notes).to.include('timeZone is one of: Europe/London.');
		});

		it('keeps a slider range collapsed when ranges are off', () => {
			const shape = describeValueShape({ editorAlias: 'Umbraco.Slider', config: { minVal: 5, maxVal: 50 } });

			expect(shape.example).to.deep.equal({ from: 5, to: 5 });
		});

		describe('reading renamed settings, new key first and then the old one', () => {
			it('reads the integer range from validationRange, or from min and max on 17 and 18', () => {
				const migrated = describeValueShape({
					editorAlias: 'Umbraco.Integer',
					config: { validationRange: { min: 3, max: 9 } },
				});
				const old = describeValueShape({ editorAlias: 'Umbraco.Integer', config: { min: 3, max: 9 } });

				expect(migrated.example).to.equal(3);
				expect(migrated.notes).to.include('At least 3.');
				expect(migrated.notes).to.include('At most 9.');
				expect(old.notes).to.deep.equal(migrated.notes);
			});

			it('reads the decimal range from validationRange', () => {
				const shape = describeValueShape({
					editorAlias: 'Umbraco.Decimal',
					config: { validationRange: { min: 2.5, max: null } },
				});

				expect(shape.example).to.equal(2.5);
				expect(shape.notes).to.deep.equal(['At least 2.5.']);
			});

			it('reads the slider range from validationRange, or from minVal and maxVal on 17 and 18', () => {
				const migrated = describeValueShape({
					editorAlias: 'Umbraco.Slider.Range',
					config: { validationRange: { min: 10, max: 40 } },
				});
				const old = describeValueShape({
					editorAlias: 'Umbraco.Slider',
					config: { enableRange: true, minVal: 10, maxVal: 40 },
				});

				expect(migrated.example).to.deep.equal({ from: 10, to: 40 });
				expect(old.example).to.deep.equal({ from: 10, to: 40 });
			});

			it('reads the picker limits from validationLimit, or from minNumber and maxNumber on 17 and 18', () => {
				for (const editorAlias of ['Umbraco.MultiNodeTreePicker', 'Umbraco.MultiUrlPicker']) {
					const migrated = describeValueShape({ editorAlias, config: { validationLimit: { min: 1, max: 4 } } });
					const old = describeValueShape({ editorAlias, config: { minNumber: 1, maxNumber: 4 } });

					expect(migrated.notes.some((x) => x.startsWith('Minimum ') && x.endsWith(': 1.'))).to.equal(true);
					expect(migrated.notes.some((x) => x.startsWith('Maximum ') && x.endsWith(': 4.'))).to.equal(true);
					expect(old.notes).to.deep.equal(migrated.notes);
				}
			});

			it('reads the repeatable text string limits from validationLimit', () => {
				const shape = describeValueShape({
					editorAlias: 'Umbraco.MultipleTextstring',
					config: { validationLimit: { min: 2, max: 5 } },
				});

				expect(shape.notes).to.deep.equal(['Minimum items: 2.', 'Maximum items: 5.']);
			});
		});

		describe('describing the editors Umbraco 19 added', () => {
			it('stores a range slider as from and to, with the step', () => {
				const shape = describeValueShape({
					editorAlias: 'Umbraco.Slider.Range',
					config: { validationRange: { min: 0, max: null }, step: 5 },
				});

				expect(shape.inferred).to.equal(false);
				expect(shape.shape).to.equal('{ from: number; to: number }');
				expect(shape.example).to.deep.equal({ from: 0, to: 100 });
				expect(shape.notes).to.include('In steps of 5.');
			});

			it('stores a single media picker as the media picker does, one item', () => {
				const shape = describeValueShape({
					editorAlias: 'Umbraco.MediaPicker.Single',
					config: { filter: 'image-type' },
					newKey: keys(),
				});

				expect(shape.inferred).to.equal(false);
				expect(shape.example).to.deep.equal([
					{ key: 'key-1', mediaKey: '<media key>', mediaTypeAlias: '', focalPoint: null, crops: [] },
				]);
				expect(shape.notes).to.include('Holds one item.');
				expect(shape.notes).to.include('Only media of these media types (keys): image-type.');
			});

			it('stores a single URL picker as an array with one link', () => {
				const shape = describeValueShape({ editorAlias: 'Umbraco.UrlPicker.Single', config: {} });

				expect(shape.inferred).to.equal(false);
				expect((shape.example as Array<unknown>).length).to.equal(1);
				expect(shape.notes).to.include('Holds one link.');
			});

			it('stores a single dropdown as an array with one of the allowed values', () => {
				const shape = describeValueShape({
					editorAlias: 'Umbraco.DropDown.Single',
					config: { items: ['Red', 'Blue'] },
				});

				expect(shape.inferred).to.equal(false);
				expect(shape.shape).to.equal('Array<string>');
				expect(shape.example).to.deep.equal(['Red']);
				expect(shape.allowedValues).to.deep.equal(['Red', 'Blue']);
			});

			it('stores the multiple document and member pickers as an array of keys', () => {
				const documents = describeValueShape({
					editorAlias: 'Umbraco.DocumentPicker.Multiple',
					config: { validationLimit: { min: 1, max: 3 }, allowedContentTypes: 'page-type' },
				});
				const members = describeValueShape({
					editorAlias: 'Umbraco.MemberPicker.Multiple',
					config: { validationLimit: { min: null, max: 2 } },
				});

				expect(documents.inferred).to.equal(false);
				expect(documents.shape).to.equal('Array<string>');
				expect(documents.example).to.deep.equal(['<document key>']);
				expect(documents.notes).to.include('Minimum documents: 1.');
				expect(documents.notes).to.include('Maximum documents: 3.');
				expect(documents.notes).to.include('Only documents of these document types (keys): page-type.');
				expect(members.inferred).to.equal(false);
				expect(members.example).to.deep.equal(['<member key>']);
				expect(members.notes).to.include('Maximum members: 2.');
			});

			it('describes every label editor as read-only', () => {
				for (const type of ['Text', 'Integer', 'BigInt', 'Decimal', 'DateTime', 'Time']) {
					const shape = describeValueShape({ editorAlias: `Umbraco.Label.${type}`, config: {} });

					expect(shape.inferred, type).to.equal(false);
					expect(shape.notes[0], type).to.contain('Read-only');
				}
			});
		});
	});

	describe('describing block editors', () => {
		const config = {
			blocks: [{ contentElementTypeKey: heroKey, settingsElementTypeKey: heroSettingsKey }],
			validationLimit: { min: null, max: 3 },
		};
		const elementTypes = new Map([
			[heroKey, heroType],
			[heroSettingsKey, heroSettingsType],
		]);

		it('builds a block list example from the first block type, with content, settings and expose', () => {
			const shape = describeValueShape({ editorAlias: 'Umbraco.BlockList', config, elementTypes, newKey: keys() });

			expect(shape.example).to.deep.equal({
				layout: { 'Umbraco.BlockList': [{ key: 'key-1', contentKey: 'key-1', settingsKey: 'key-2' }] },
				contentData: [
					{
						key: 'key-1',
						contentTypeKey: heroKey,
						values: [
							{ alias: 'headline', editorAlias: 'Umbraco.TextBox', culture: null, segment: null, value: 'Some text' },
						],
					},
				],
				settingsData: [{ key: 'key-2', contentTypeKey: heroSettingsKey, values: [] }],
				expose: [{ contentKey: 'key-1', culture: null }],
			});
			expect(shape.notes).to.include('Maximum blocks: 3.');
		});

		it('exposes a block in the culture when its element type varies by culture', () => {
			const variant = new Map([[heroKey, { ...heroType, variesByCulture: true }]]);
			const shape = describeValueShape({
				editorAlias: 'Umbraco.BlockList',
				config: { blocks: [{ contentElementTypeKey: heroKey }] },
				elementTypes: variant,
				culture: 'da',
				newKey: keys(),
			});

			expect((shape.example as any).expose).to.deep.equal([{ contentKey: 'key-1', culture: 'da' }]);
		});

		it('exposes a block in the segment when its element type varies by segment, for Umbraco 17 and 18', () => {
			const variant = new Map([[heroKey, { ...heroType, variesBySegment: true }]]);
			const shape = describeValueShape({
				editorAlias: 'Umbraco.BlockList',
				config: { blocks: [{ contentElementTypeKey: heroKey }] },
				elementTypes: variant,
				segment: 'vip',
				newKey: keys(),
			});

			expect((shape.example as any).expose).to.deep.equal([{ contentKey: 'key-1', culture: null, segment: 'vip' }]);
		});

		it('gives a block grid layout entry the full width and the block type areas', () => {
			const shape = describeValueShape({
				editorAlias: 'Umbraco.BlockGrid',
				config: {
					gridColumns: 6,
					blocks: [{ contentElementTypeKey: heroKey, areas: [{ key: 'area-1', alias: 'main' }] }],
				},
				elementTypes,
				newKey: keys(),
			});

			expect((shape.example as any).layout['Umbraco.BlockGrid']).to.deep.equal([
				{ key: 'key-1', contentKey: 'key-1', columnSpan: 6, rowSpan: 1, areas: [{ key: 'area-1', items: [] }] },
			]);
		});

		it('gives the block grid layout entry a key equal to its contentKey, and no segment in expose', () => {
			const shape = describeValueShape({
				editorAlias: 'Umbraco.BlockGrid',
				config: { blocks: [{ contentElementTypeKey: heroKey }] },
				elementTypes,
				newKey: keys(),
			});
			const [entry] = (shape.example as any).layout['Umbraco.BlockGrid'];

			expect(entry.key).to.equal(entry.contentKey);
			expect((shape.example as any).expose[0]).to.not.have.property('segment');
			expect(shape.shape).to.contain('{ key: string; contentKey: string;');
			expect(shape.notes.some((x) => x.includes('Give every layout entry a key'))).to.equal(true);
		});

		it('leaves the example empty without element types, as for a block editor inside a block', () => {
			const shape = describeValueShape({ editorAlias: 'Umbraco.BlockList', config });

			expect(shape.example).to.deep.equal({
				layout: { 'Umbraco.BlockList': [] },
				contentData: [],
				settingsData: [],
				expose: [],
			});
		});

		it('explains block markup for rich text that allows blocks', () => {
			const shape = describeValueShape({ editorAlias: 'Umbraco.RichText', config });

			expect(shape.notes.some((x) => x.includes('<umb-rte-block data-content-key='))).to.equal(true);
		});
	});

	describe('describing an unknown editor', () => {
		it('infers the shape from the current value and uses it as the example', () => {
			const value = [{ id: 1, label: 'One' }];
			const shape = describeValueShape({ editorAlias: 'My.Editor', config: {}, value });

			expect(shape.inferred).to.equal(true);
			expect(shape.shape).to.equal('Array<{ id: number; label: string }>');
			expect(shape.example).to.equal(value);
		});

		it('says so when there is no value to infer from', () => {
			const shape = describeValueShape({ editorAlias: 'My.Editor', config: {} });

			expect(shape.shape).to.equal('unknown');
			expect(shape.example).to.equal(null);
			expect(shape.notes[0]).to.contain('no value to infer it from');
		});
	});

	describe('falling back to the schema Umbraco gives', () => {
		const schema = { valueTypeName: 'MemberValue', jsonSchema: { type: 'string', format: 'uuid' } };

		it('does not ask for a schema when the editor has a describer', async () => {
			let calls = 0;
			const shape = await describeValueShapeWithSchemaFallback(
				{ editorAlias: 'Umbraco.TextBox', config: {} },
				async () => {
					calls++;
					return schema;
				},
			);

			expect(calls).to.equal(0);
			expect(shape.jsonSchema).to.equal(undefined);
		});

		it('returns the schema for an editor without a describer', async () => {
			const shape = await describeValueShapeWithSchemaFallback(
				{ editorAlias: 'My.Editor', config: {} },
				async () => schema,
			);

			expect(shape.jsonSchema).to.equal(schema.jsonSchema);
			expect(shape.valueTypeName).to.equal('MemberValue');
			expect(shape.inferred).to.equal(false);
			expect(shape.shape).to.equal('See jsonSchema.');
		});

		it('uses the current value as the example next to the schema', async () => {
			const shape = await describeValueShapeWithSchemaFallback(
				{ editorAlias: 'My.Editor', config: {}, value: 'abc' },
				async () => schema,
			);

			expect(shape.example).to.equal('abc');
		});

		it('infers the shape when Umbraco has no schema (404)', async () => {
			const shape = await describeValueShapeWithSchemaFallback(
				{ editorAlias: 'My.Editor', config: {}, value: { id: 1 } },
				async () => null,
			);

			expect(shape.inferred).to.equal(true);
			expect(shape.shape).to.equal('{ id: number }');
			expect(shape.jsonSchema).to.equal(undefined);
		});

		it('infers the shape when reading the schema throws', async () => {
			const shape = await describeValueShapeWithSchemaFallback(
				{ editorAlias: 'My.Editor', config: {}, value: 1 },
				async () => {
					throw new Error('offline');
				},
			);

			expect(shape.inferred).to.equal(true);
		});
	});
});
