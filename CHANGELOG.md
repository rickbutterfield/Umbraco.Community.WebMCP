# Changelog

All notable changes to `Umbraco.Community.WebMCP` and `Umbraco.Community.WebMCP.StaticAssets` are documented in this
file. Both packages are released together, with the same version.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Each version is tagged `release-<version>`.

## [Unreleased]

### Added

- Umbraco 19 support. The packages now allow `Umbraco.Cms.Infrastructure` up to (not including) 20, and the client
  builds against `@umbraco-cms/backoffice` 19. One release covers Umbraco 17, 18 and 19.
- Block tools handle Umbraco 19 Library blocks: `umbraco_list_blocks` reports `contentKey`, `isExternalContent` and the
  Element's values, `umbraco_set_block_values` sets only a Library block's settings, and removing or moving one
  placement leaves the Element and its other placements alone.
- `umbraco_get_property_value_shape` describes Umbraco 19's renamed limit settings (`validationRange`,
  `validationLimit`) and its new editors (single media, URL and dropdown pickers, range slider, multiple document and
  member pickers, typed labels). Its block examples give each layout entry a `key`.
- The test site runs on Umbraco 19 with `-p:UmbracoMajor=19`, on a database of its own. See the README.

- Every tool registers an `outputSchema` (Chrome 159+), so agents know what it returns; `umbraco_get_tool_description`
  returns it too. Toolset tools can declare one as well.
- Agents are asked to wait while tools are still registering, through `document.modelContext.waitForToolsUntil`
  (Chrome 160+): when the backoffice starts, and after each navigation until the section's or workspace's tools have
  arrived.
- `Umbraco:Community:WebMCP:DebuggingAnnotation` (default `true`). Set it to `false` to leave WebMCP's `debugging`
  annotation off the tools, so general-purpose agents don't filter them out.

### Changed

- **Breaking:** on Umbraco 19, the block tools identify a block by its layout entry's own key, not its content key.
  On 17 and 18 the two are the same value.
- **Breaking:** `umbraco_set_document_name` takes a culture only, not a segment. Umbraco 19 throws for a segment's
  name.
- `umbraco_search_entities` says that results can be missing while the search index builds, after startup or an
  upgrade.
- Tools return their results to WebMCP as values, which WebMCP serialises, instead of as JSON strings. Scripts calling
  `executeTool` still get a JSON string. In browsers or polyfills that JSON-encode every result, strings were
  encoded twice.
- The benchmarks use Google's WebMCP polyfill 0.2.0 (`Tool` objects, `outputSchema`) and check results against each
  tool's `outputSchema`.

### Removed

- The fallbacks for `navigator.modelContext` and `unregisterTool`, which Chrome removed in versions 152 and 148.

### Fixed

- The block tools were missing on Umbraco 17.0 to 17.4: their code used backoffice APIs first added in 17.3 and 17.5.
- Block Grid area limits weren't enforced on Umbraco 19, which moved them to `validationLimit`.
- The modal tools listed a hidden "More" button that Umbraco 19's tab groups render.

## [1.0.0-alpha.2] - 2026-10-20

### Added

- Block tools for Block List and Block Grid properties: `umbraco_list_blocks`, `umbraco_add_block`,
  `umbraco_set_block_values`, `umbraco_move_block` and `umbraco_remove_block`. They're offered only while the open
  document's type has a block property, its own or from a composition.
- `umbraco_select_picker_item`, to pick items in picker modals.
- `umbraco_sort_modal_items`, to sort items in drag-and-drop sort modals, such as sorting children.
- `umbraco_get_property_value_shape`, to describe the format a property stores its value in.
- `umbraco_save_document` and `umbraco_save_and_publish_document` take `cultures`, and answer the dialog that asks
  which variants to save or publish. They refuse cultures the document doesn't have or the user can't edit, and, when
  publishing, mandatory languages that would be left unpublished.
- `umbraco_get_document_state` returns `variantOptions`, every culture whether created or not, and
  `umbraco_create_document` takes `names` and `culturedValues` by culture.
- The example Forms toolset on the test site sets question settings, conditions and workflows.

### Changed

- Opening an entity in a reused workspace waits for its tool registrations to settle, so the reported
  `workspaceTools` match the document that's open.
- The example Forms toolset's tools are named `umbraco_forms_*`.

### Fixed

- `umbraco_list_modals`, `umbraco_select_picker_item` and `umbraco_click_modal_button` no longer list a picker's tree
  item actions as the modal's buttons.

## [1.0.0-alpha] - 2026-10-13

### Added

- WebMCP tools for the Umbraco 17 and 18 backoffice, registered on `document.modelContext` for the logged-in user:
  sections and section menus, trees, search, workspaces and workspace actions, entity actions, create options,
  modals, and creating, editing, saving and publishing documents. See [docs/tools.md](docs/tools.md).
- `webMcpToolset` and `webMcpWorkspaceToolset` extension types, so packages can add their own tools. See
  [docs/extending.md](docs/extending.md).
- The `Umbraco:Community:WebMCP:Enabled` and `Umbraco:Community:WebMCP:ModelContext` settings. By default the tools are
  only served in the `Development` environment.

[Unreleased]: https://github.com/rickbutterfield/Umbraco.Community.WebMCP/compare/release-1.0.0-alpha.2...HEAD
[1.0.0-alpha.2]: https://github.com/rickbutterfield/Umbraco.Community.WebMCP/compare/release-1.0.0-alpha...release-1.0.0-alpha.2
[1.0.0-alpha]: https://github.com/rickbutterfield/Umbraco.Community.WebMCP/tree/release-1.0.0-alpha
