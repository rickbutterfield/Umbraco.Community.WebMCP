# Changelog

All notable changes to `Umbraco.Community.WebMCP` and `Umbraco.Community.WebMCP.StaticAssets` are documented in this
file. Both packages are released together, with the same version.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Each version is tagged `release-<version>`.

## [Unreleased]

## [19.0.0-alpha.1] - 2026-12-16

### Added

- `umbraco_get_property_value_shape` returns Umbraco's own JSON Schema (`jsonSchema` and `valueTypeName`, `inferred:
  false`) for editors it has no description for, such as Image Cropper and Member Picker, before inferring the shape
  from the current value. It asks `GET /data-type/{id}/schema` only for those editors, and infers as before when
  Umbraco has no schema.
- Umbraco 19 support, on .NET 11. The packages need `Umbraco.Cms.Infrastructure` 19 (`[19.0.0, 20.0.0)`), and the
  client builds against `@umbraco-cms/backoffice` 19. The block tools read Block Grid area limits from
  `validationLimit`, and the modal tools skip the hidden "More" button of tab groups.
- Block tools handle Umbraco 19 Library blocks: `umbraco_list_blocks` reports `contentKey`, `isExternalContent` and the
  Element's values, `umbraco_set_block_values` sets only a Library block's settings, and removing or moving one
  placement leaves the Element and its other placements alone.
- `umbraco_get_property_value_shape` describes Umbraco 19's renamed limit settings (`validationRange`,
  `validationLimit`) and its new editors (single media, URL and dropdown pickers, range slider, multiple document and
  member pickers, typed labels). Its block examples give each layout entry a `key`.
- Every tool registers an `outputSchema` (Chrome 159+), so agents know what it returns; `umbraco_get_tool_description`
  returns it too. Toolset tools can declare one as well.
- Agents are asked to wait while tools are still registering, through `document.modelContext.waitForToolsUntil`
  (Chrome 160+): when the backoffice starts, and after each navigation until the section's or workspace's tools have
  arrived.
- `Umbraco:Community:WebMCP:DebuggingAnnotation` (default `true`). Set it to `false` to leave WebMCP's `debugging`
  annotation off the tools, so general-purpose agents don't filter them out.
- Tools register through `window.toolManager` in a browser that has it, as the WebMCP draft has done since
  14-12-2026, and through `document.modelContext` otherwise. No browser had `window.toolManager` on 15-12-2026.

### Changed

- `umbraco_search_entities` returns up to 5 matches from each search by default (it was 10), and `more` says which
  searches found others, so results stay within what agents see whole. Pass `take` for more.
- `umbraco_get_property_value_shape` returns the current value only with `includeCurrentValue: true`, since
  `umbraco_get_document_state` already returns it. For block editors, each `blockTypes` entry carries the block type's
  other settings (such as `allowAtRoot`, `areas` and `columnSpanOptions`), and `config` leaves out `blocks`. A Block
  Grid's shape on the test site went from 8,628 to 4,435 characters.
- `umbraco_save_document` is no longer marked `consequentialHint`. The hint now marks only tools that can publish,
  unpublish, trash or delete, as Google's WebMCP guidance recommends, so hosts that confirm every consequential call
  don't ask before each save. `umbraco_save_and_publish_document` and the tools whose effect depends on the input
  (such as `umbraco_run_workspace_action`) are still marked.

- **Breaking:** the package's major version now matches the Umbraco major it supports, with one branch per major:
  19.x supports Umbraco 19 only. `1.0.0-alpha.1` and `1.0.0-alpha.2` supported Umbraco 17 and 18; use 18.x or 17.x
  for those from now on. See "Versions" in the README.
- **Breaking:** the block tools identify a block by its layout entry's own key, which Umbraco 19 adds, not its content
  key.
- **Breaking:** `umbraco_set_document_name` takes a culture only, not a segment. Umbraco 19 throws for a segment's
  name.
- The test site runs Umbraco 19 and Umbraco Forms 19, on its own database file (`Umbraco19.sqlite.db`).
- `umbraco_search_entities` says that results can be missing while the search index builds, after startup or an
  upgrade.
- Tools return their results to WebMCP as values, which WebMCP serialises, instead of as JSON strings. Scripts calling
  `executeTool` still get a JSON string. In browsers or polyfills that JSON-encode every result, strings were
  encoded twice.
- The benchmarks use Google's WebMCP polyfill 0.2.0 (`Tool` objects, `outputSchema`) and check results against each
  tool's `outputSchema`.

### Fixed

- `umbraco_set_document_property_value` and the block tools refuse to change a property the user can't edit, as the
  editor shows it read-only, with an error that says why. Umbraco 19 lets only user groups with the permission to edit
  shared properties change the culture-invariant properties of a document that varies by culture; without it the server
  dropped the value and the save looked successful.
- `umbraco_set_document_property_value` ignores a culture or segment passed for a property that doesn't vary by it, as
  the other tools do. It used to store a value the server rejects on save. It also names the document's properties when
  the alias is unknown.
- `umbraco_save_document` and `umbraco_save_and_publish_document` add the notifications the backoffice showed to the
  error when the server rejects a save, which carry its reason, in place of a bare "Error saving content".
- `umbraco_run_entity_action` and `umbraco_run_create_option` wait until every action's conditions have answered
  before listing or running one. They used to stop after 200 ms without a change, so on a busy machine a document's
  actions that depend on user permissions, such as Trash and Sort children, were missing and the tools said they weren't
  available. Umbraco 19 only: the backoffice API it waits on doesn't exist in Umbraco 18 or 17, so those lines keep the
  200 ms wait.

### Removed

- The fallbacks for `navigator.modelContext` and `unregisterTool`, which Chrome removed in versions 152 and 148.

### Fixed

- `umbraco_select_picker_item` returned an empty selection, with no explanation, from a picker that keeps the choice
  itself and clears its tree's selection (as Forms 17.0's Move to does). The result now has a `note` saying so.
- `umbraco_select_picker_item` failed with "This modal has no tree to pick from" once the document picker browsed
  into a node that has a collection, such as the starter kit's Blog. It now picks from the collection the picker shows.
- `umbraco_get_property_value_shape` said a multiple media picker "Holds one item" when its data type had no
  `multiple` setting, such as the default Multiple Media Picker. Umbraco 19 no longer reads that setting.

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

[Unreleased]: https://github.com/rickbutterfield/Umbraco.Community.WebMCP/compare/release-19.0.0-alpha.1...HEAD
[19.0.0-alpha.1]: https://github.com/rickbutterfield/Umbraco.Community.WebMCP/compare/release-1.0.0-alpha.2...release-19.0.0-alpha.1
[1.0.0-alpha.2]: https://github.com/rickbutterfield/Umbraco.Community.WebMCP/compare/release-1.0.0-alpha...release-1.0.0-alpha.2
[1.0.0-alpha]: https://github.com/rickbutterfield/Umbraco.Community.WebMCP/tree/release-1.0.0-alpha
