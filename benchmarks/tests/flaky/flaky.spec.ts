import { expect, type Page } from '@playwright/test';
import { ConstantHelper, NotificationConstantHelper, test, type UiHelpers } from '@umbraco-cms/acceptance-test-helpers';
import { callTool } from '../webmcp-tools';

// Does getting to the step under test with WebMCP tools make a flaky test steadier?
//
// Adapted from Umbraco-CMS tests/Umbraco.Tests.AcceptanceTest (MIT). Each test is one the CMS team has had to fix
// for flakiness since mid-2025 (see RESULTS.md, "Flakiness"). Each runs two ways, and only the steps before the
// step under test differ:
// - ui: the original clicks
// - hybrid: WebMCP tools open the screen or modal; the step under test still goes through the UI
//
// FLAKY_CPU_THROTTLE=<n> slows the page's CPU n times through the DevTools protocol, the way a busy CI agent would.
// The config has no retries, so every failure counts.

const throttle = Number(process.env.FLAKY_CPU_THROTTLE ?? 1);

test.beforeEach(async ({ page }) => {
	if (throttle > 1) {
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
	}
	test.info().annotations.push({ type: 'cpu-throttle', description: String(throttle) });
});

type Variant = 'ui' | 'hybrid';
const variants: Variant[] = ['ui', 'hybrid'];

/** The newest open modal's key, once a modal is open. */
async function openModalKey(page: Page) {
	await expect.poll(async () => (await callTool(page, 'umbraco_list_modals')).length).toBeGreaterThan(0);
	return (await callTool(page, 'umbraco_list_modals')).at(-1).key as string;
}

async function runEntityAction(page: Page, entityType: string, unique: string, action: string) {
	const result = await callTool(page, 'umbraco_run_entity_action', { entityType, unique, action });
	expect(result.error, `run ${action}`).toBeUndefined();
}

async function goToContent(ui: UiHelpers) {
	await ui.goToBackOffice();
	await ui.content.goToSection(ConstantHelper.sections.content);
}

// DataType/DataTypeFolder.spec.ts. Flaky fixes: the rename field's async prefill clobbered the typed name (#23190).
test.describe('data type folders', () => {
	const folderName = 'FlakyDataTypeFolder';
	const wrongFolderName = 'FlakyWrongFolder';
	const dataTypeName = 'FlakyDataType';

	test.beforeEach(async ({ umbracoApi, umbracoUi }) => {
		for (const name of [folderName, wrongFolderName, dataTypeName]) await umbracoApi.dataType.ensureNameNotExists(name);
		await umbracoUi.goToBackOffice();
		await umbracoUi.dataType.goToSettingsTreeItem('Data Types');
	});

	test.afterEach(async ({ umbracoApi }) => {
		for (const name of [folderName, wrongFolderName, dataTypeName]) await umbracoApi.dataType.ensureNameNotExists(name);
	});

	for (const variant of variants) {
		test(`${variant}: can rename a data type folder`, async ({ umbracoApi, umbracoUi, page }) => {
			const folderId = await umbracoApi.dataType.createFolder(wrongFolderName);

			if (variant === 'ui') {
				await umbracoUi.dataType.clickRootFolderCaretButton();
				await umbracoUi.dataType.clickActionsMenuForDataType(wrongFolderName);
				await umbracoUi.dataType.clickRenameActionMenuOption();
			} else {
				await runEntityAction(page, 'data-type-folder', folderId, 'Rename');
			}
			// The step under test
			await umbracoUi.dataType.enterRenameFolderName(folderName);
			await umbracoUi.dataType.clickConfirmRenameButtonAndWaitForDataTypeToBeRenamed();

			await expect.poll(() => umbracoApi.dataType.doesNameExist(folderName)).toBeTruthy();
			expect(await umbracoApi.dataType.doesNameExist(wrongFolderName)).toBeFalsy();
		});

		// Flaky fixes: the move/duplicate modal buttons were relabelled (#23410)
		test(`${variant}: can move a data type to a data type folder`, async ({ umbracoApi, umbracoUi, page }) => {
			const dataTypeId = await umbracoApi.dataType.create(dataTypeName, 'Umbraco.ColorPicker', 'Umb.PropertyEditorUi.ColorPicker', []);
			const folderId = await umbracoApi.dataType.createFolder(folderName);

			if (variant === 'ui') {
				await umbracoUi.dataType.clickRootFolderCaretButton();
				await umbracoUi.dataType.clickActionsMenuForDataType(dataTypeName);
				await umbracoUi.dataType.clickMoveToActionMenuOption();
				await umbracoUi.dataType.click(umbracoUi.dataType.sidebarModal.getByText(folderName, { exact: true }));
			} else {
				await runEntityAction(page, 'data-type', dataTypeId, 'Move to');
				const picked = await callTool(page, 'umbraco_select_picker_item', { key: await openModalKey(page), unique: folderId });
				expect(picked.error).toBeUndefined();
			}
			// The step under test
			await umbracoUi.dataType.clickChooseModalButton();

			await umbracoUi.dataType.doesSuccessNotificationHaveText(NotificationConstantHelper.success.moved);
			await expect.poll(async () => (await umbracoApi.dataType.getChildren(folderId))[0]?.id).toEqual(dataTypeId);
		});
	}
});

// Content/TrashContent/TrashContent.spec.ts. Flaky fixes: the reference list and confirm dialog (#23190, #24019).
test.describe('trash content', () => {
	const contentName = 'FlakyTrashContent';
	const documentTypeName = 'FlakyTrashDocumentType';
	const pickerName = 'FlakyTrashPicker';
	const pickerDocumentTypeName = 'FlakyTrashPickerDocumentType';

	test.beforeEach(async ({ umbracoApi }) => {
		await umbracoApi.document.ensureNameNotExists(pickerName);
		await umbracoApi.document.ensureNameNotExists(contentName);
		await umbracoApi.documentType.ensureNameNotExists(documentTypeName);
		await umbracoApi.documentType.ensureNameNotExists(pickerDocumentTypeName);
	});

	test.afterEach(async ({ umbracoApi }) => {
		await umbracoApi.document.ensureNameNotExists(pickerName);
		await umbracoApi.document.ensureNameNotExists(contentName);
		await umbracoApi.document.emptyRecycleBin();
		await umbracoApi.documentType.ensureNameNotExists(documentTypeName);
		await umbracoApi.documentType.ensureNameNotExists(pickerDocumentTypeName);
	});

	for (const variant of variants) {
		test(`${variant}: can trash a content node that references one item`, async ({ umbracoApi, umbracoUi, page }) => {
			const dataType = await umbracoApi.dataType.getByName('Textstring');
			const documentTypeId = await umbracoApi.documentType.createDocumentTypeWithPropertyEditor(documentTypeName, 'Textstring', dataType.id);
			const contentId = await umbracoApi.document.createDocumentWithTextContent(contentName, documentTypeId, 'Text', 'Textstring');
			await umbracoApi.document.publish(contentId);
			await umbracoApi.document.createDefaultDocumentWithOneDocumentLink(pickerName, contentName, contentId, pickerDocumentTypeName);
			await goToContent(umbracoUi);

			if (variant === 'ui') {
				await umbracoUi.content.clickActionsMenuForContent(contentName);
				await umbracoUi.content.clickTrashActionMenuOption();
			} else {
				await runEntityAction(page, 'document', contentId, 'Trash');
			}
			// The step under test: the confirmation lists the reference, then trashes. Umbraco 19 lists references in
			// their own modal; the locators are the CMS repo's (lib/helpers/UiBaseLocators.ts), which the published
			// 19.0.0 helpers predate.
			const referencesModal = page.locator('umb-entity-references-modal');
			await page.locator('umb-entity-references-summary uui-button').filter({ hasText: 'View items that depend on this' }).click();
			const references = referencesModal.locator('uui-ref-list').first().getByTestId('entity-item-ref');
			await expect(references).toHaveCount(1);
			await expect(references.locator(`uui-ref-node[name="${pickerName}"]`)).toBeVisible();
			await referencesModal.getByLabel('Close').click();
			await expect(referencesModal).toBeHidden();
			await umbracoUi.content.clickConfirmTrashButtonAndWaitForContentToBeTrashed();

			await expect.poll(() => umbracoApi.document.doesNameExist(contentName), { timeout: 20_000 }).toBeFalsy();
			await expect.poll(() => umbracoApi.document.doesItemExistInRecycleBin(contentName), { timeout: 20_000 }).toBeTruthy();
		});
	}
});

// Content/SortChildren.spec.ts. Flaky fixes: the sort modal's locator never matched documents' modal (#24019).
test.describe('sort children', () => {
	const rootDocumentTypeName = 'FlakySortRootType';
	const childDocumentTypeName = 'FlakySortChildType';
	const rootName = 'FlakySortRoot';
	let rootId = '';
	let childTypeId = '';

	test.beforeEach(async ({ umbracoApi, umbracoUi }) => {
		await umbracoApi.document.ensureNameNotExists(rootName);
		await umbracoApi.documentType.ensureNameNotExists(rootDocumentTypeName);
		await umbracoApi.documentType.ensureNameNotExists(childDocumentTypeName);
		childTypeId = await umbracoApi.documentType.createDefaultDocumentType(childDocumentTypeName);
		const rootTypeId = await umbracoApi.documentType.createDocumentTypeWithAllowedChildNode(rootDocumentTypeName, childTypeId);
		rootId = await umbracoApi.document.createDefaultDocument(rootName, rootTypeId);
		await goToContent(umbracoUi);
	});

	test.afterEach(async ({ umbracoApi }) => {
		await umbracoApi.document.ensureNameNotExists(rootName);
		await umbracoApi.documentType.ensureNameNotExists(rootDocumentTypeName);
		await umbracoApi.documentType.ensureNameNotExists(childDocumentTypeName);
	});

	const childNames = async (umbracoApi: any) =>
		(await umbracoApi.document.getChildren(rootId)).map((child: any) => child.variants[0].name);

	for (const variant of variants) {
		test(`${variant}: can sort children by dragging`, async ({ umbracoApi, umbracoUi, page }) => {
			await umbracoApi.document.createDefaultDocumentWithParent('FirstChild', childTypeId, rootId);
			await umbracoApi.document.createDefaultDocumentWithParent('SecondChild', childTypeId, rootId);

			if (variant === 'ui') {
				await umbracoUi.content.clickActionsMenuForContent(rootName);
				await umbracoUi.content.clickSortChildrenActionMenuOption();
			} else {
				await runEntityAction(page, 'document', rootId, 'Sort children');
			}
			// The step under test
			await umbracoUi.content.dragAndDrop(
				umbracoUi.content.getTextLocatorWithName('SecondChild'),
				umbracoUi.content.getTextLocatorWithName('FirstChild'),
			);
			await umbracoUi.content.clickSortButton();

			await expect.poll(() => childNames(umbracoApi)).toEqual(['SecondChild', 'FirstChild']);
		});

		test(`${variant}: can sort children by name`, async ({ umbracoApi, umbracoUi, page }) => {
			for (const name of ['Charlie', 'Alpha', 'Bravo']) await umbracoApi.document.createDefaultDocumentWithParent(name, childTypeId, rootId);

			if (variant === 'ui') {
				await umbracoUi.content.clickActionsMenuForContent(rootName);
				await umbracoUi.content.clickSortChildrenActionMenuOption();
			} else {
				await runEntityAction(page, 'document', rootId, 'Sort children');
			}
			// The step under test
			await umbracoUi.content.prepareSortByField('Name', 'Ascending');
			await umbracoUi.content.clickSortButton();

			await expect.poll(() => childNames(umbracoApi)).toEqual(['Alpha', 'Bravo', 'Charlie']);
		});
	}
});

// Content/ContentWithMediaPicker.spec.ts, the control. Its flaky fixes were product timing under Windows CI load
// (the publish out-racing the picker's change, #23190), which getting there with tools can't change.
test.describe('media picker', () => {
	const contentName = 'FlakyMediaPickerContent';
	const documentTypeName = 'FlakyMediaPickerDocumentType';
	const mediaFileName = 'FlakyMediaFile';
	let mediaFileId = '';

	test.beforeEach(async ({ umbracoApi }) => {
		await umbracoApi.document.ensureNameNotExists(contentName);
		await umbracoApi.documentType.ensureNameNotExists(documentTypeName);
		await umbracoApi.media.ensureNameNotExists(mediaFileName);
		mediaFileId = await umbracoApi.media.createDefaultMediaFile(mediaFileName);
	});

	test.afterEach(async ({ umbracoApi }) => {
		await umbracoApi.document.ensureNameNotExists(contentName);
		await umbracoApi.documentType.ensureNameNotExists(documentTypeName);
		await umbracoApi.media.ensureNameNotExists(mediaFileName);
	});

	for (const variant of variants) {
		test(`${variant}: can create content with the media picker`, async ({ umbracoApi, umbracoUi, page }) => {
			// A fresh Umbraco 19 install names it Single Media Picker; a site installed on an earlier version, Media Picker
			let dataTypeName = 'Single Media Picker';
			let dataType = await umbracoApi.dataType.getByName(dataTypeName);
			if (!dataType?.id) dataType = await umbracoApi.dataType.getByName((dataTypeName = 'Media Picker'));
			expect(dataType?.id, 'a single media picker data type').toBeTruthy();
			const documentTypeId = await umbracoApi.documentType.createDocumentTypeWithPropertyEditor(documentTypeName, dataTypeName, dataType.id);
			await goToContent(umbracoUi);

			if (variant === 'ui') {
				await umbracoUi.content.clickActionsMenuAtRoot();
				await umbracoUi.content.clickCreateActionMenuOption();
				await umbracoUi.content.chooseDocumentType(documentTypeName);
			} else {
				const opened = await callTool(page, 'umbraco_open_new_document', { documentTypeKey: documentTypeId });
				expect(opened.error).toBeUndefined();
			}
			// The step under test
			await umbracoUi.content.enterContentName(contentName);
			await umbracoUi.content.clickChooseButtonAndSelectMediaWithName(mediaFileName);
			await umbracoUi.content.clickChooseModalButton();
			await umbracoUi.content.clickSaveButtonAndWaitForContentToBeCreated();

			await expect.poll(() => umbracoApi.document.doesNameExist(contentName)).toBeTruthy();
			const content = await umbracoApi.document.getByName(contentName);
			expect(content.values[0].value[0].mediaKey).toEqual(mediaFileId);
		});
	}
});
