import { expect } from '@playwright/test';
import { AliasHelper, test, UiHelpers } from '@umbraco-cms/acceptance-test-helpers';
import path from 'node:path';
import { callTool } from '../webmcp-tools';

// Umbraco 19 lets only user groups with the invariant-for-variant permission edit the shared (culture-invariant)
// properties of a document that varies by culture. Without it the backoffice shows them read-only, and the server drops
// a value sent anyway without an error. The tools must refuse the edit instead of staging a value that never saves.

const names = {
	documentType: 'WebMcpE2eSharedPropertyPage',
	document: 'WebMCP shared property page',
	danishName: 'WebMCP delt egenskab side',
	group: 'WebMCP shared property group',
	user: 'WebMCP shared property editor',
	email: 'webmcp-shared-property@example.com',
};
const sharedAlias = AliasHelper.toAlias('Shared');
const varyingAlias = AliasHelper.toAlias('Varying');

async function cleanUp(umbracoApi: any) {
	await umbracoApi.document.ensureNameNotExists(names.document);
	await umbracoApi.documentType.ensureNameNotExists(names.documentType);
	await umbracoApi.user.ensureNameNotExists(names.user);
	await umbracoApi.userGroup.ensureNameNotExists(names.group);
	await umbracoApi.language.ensureIsoCodeNotExists('da');
}

/** A culture-variant document with a shared and a varying property, and a user who can edit both cultures. */
async function arrange(umbracoApi: any, browser: any, testInfo: any, hasAccessToInvariantForVariant: boolean) {
	const password = process.env.UMBRACO_USER_PASSWORD!;
	await cleanUp(umbracoApi);
	await umbracoApi.language.createDanishLanguage();
	const textstring = (await umbracoApi.dataType.getByName('Textstring')).id;
	const documentType = await umbracoApi.documentType.createVariantDocumentTypeWithVaryingAndSharedProperties(
		names.documentType,
		textstring,
		'Varying',
		'Shared',
	);
	const documentId = await umbracoApi.document.create({
		documentType: { id: documentType },
		parent: null,
		template: null,
		variants: [
			{ culture: 'en-US', segment: null, name: names.document },
			{ culture: 'da', segment: null, name: names.danishName },
		],
		values: [
			{ alias: sharedAlias, editorAlias: 'Umbraco.TextBox', culture: null, segment: null, value: 'original shared' },
			{ alias: varyingAlias, editorAlias: 'Umbraco.TextBox', culture: 'en-US', segment: null, value: 'english' },
			{ alias: varyingAlias, editorAlias: 'Umbraco.TextBox', culture: 'da', segment: null, value: 'dansk' },
		],
	});
	const groupId = await umbracoApi.userGroup.createUserGroupWithAllLanguages(
		names.group,
		hasAccessToInvariantForVariant,
	);
	await umbracoApi.user.setUserPermissions(names.user, names.email, password, groupId, [], true);

	// A fresh context: the default one is signed in as the admin, who has every permission
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const page = await context.newPage();
	if (testInfo.project.name === 'webmcp-polyfill') {
		await page.addInitScript({ path: path.join(import.meta.dirname, 'webmcp-polyfill.js') });
	}
	const ui = new UiHelpers(page);
	await ui.goToBackOffice();
	await ui.login.enterEmail(names.email);
	await ui.login.enterPassword(password);
	await ui.login.clickLoginButtonAndWaitForBackOffice();
	await callTool(page, 'umbraco_open_document', { documentKey: documentId });
	return { page, context, documentId };
}

const valueOf = (document: any, alias: string, culture: string | null) =>
	document.values.find((x: any) => x.alias === alias && (x.culture ?? null) === culture)?.value;

test('refuses to edit a shared property without the permission, and still edits a varying one', async ({
	browser,
	umbracoApi,
}, testInfo) => {
	const { page, context, documentId } = await arrange(umbracoApi, browser, testInfo, false);
	try {
		const refused = await callTool(page, 'umbraco_set_document_property_value', {
			alias: sharedAlias,
			value: 'changed',
		});
		expect(refused.error).toContain("You don't have permission to edit shared properties on this document");
		const refusedWithCulture = await callTool(page, 'umbraco_set_document_property_value', {
			alias: sharedAlias,
			value: 'changed',
			culture: 'da',
		});
		expect(refusedWithCulture.error).toContain('shared properties');
		// Nothing was staged, so there is nothing to lose on save
		expect((await callTool(page, 'umbraco_get_document_state')).hasUnsavedChanges).toBe(false);

		const set = await callTool(page, 'umbraco_set_document_property_value', {
			alias: varyingAlias,
			culture: 'da',
			value: 'ændret',
		});
		expect(set.ok).toBe(true);
		const saved = await callTool(page, 'umbraco_save_document', { cultures: ['da'] });
		expect(saved.completed).toBe(true);

		const document = await umbracoApi.document.get(documentId);
		expect(valueOf(document, varyingAlias, 'da')).toBe('ændret');
		expect(valueOf(document, sharedAlias, null)).toBe('original shared');
	} finally {
		await context.close();
		await cleanUp(umbracoApi);
	}
});

test('edits a shared property with the permission, and ignores a culture passed for it', async ({
	browser,
	umbracoApi,
}, testInfo) => {
	const { page, context, documentId } = await arrange(umbracoApi, browser, testInfo, true);
	try {
		// A culture for a property that doesn't vary by culture would store a value the server rejects on save
		const set = await callTool(page, 'umbraco_set_document_property_value', {
			alias: sharedAlias,
			value: 'changed shared',
			culture: 'da',
		});
		expect(set.ok).toBe(true);
		const saved = await callTool(page, 'umbraco_save_document', { cultures: ['da'] });
		expect(saved.completed).toBe(true);

		const document = await umbracoApi.document.get(documentId);
		expect(valueOf(document, sharedAlias, null)).toBe('changed shared');
		expect(document.values.filter((x: any) => x.alias === sharedAlias)).toHaveLength(1);
	} finally {
		await context.close();
		await cleanUp(umbracoApi);
	}
});
