# Tools

*Last checked: 15-12-2026, against WebMCP (W3C Community Group draft of 14-12-2026) and Chrome's
[WebMCP updates](https://developer.chrome.com/docs/ai/webmcp/updates) (updated 14-12-2026). The annotation names come from
the draft and may change.*

The tools this package registers, and how to call them. Most tools read the backoffice extension registry, so they
work for packages such as Umbraco Forms without any package-specific code.

In the Hints column, R is `readOnlyHint`, C is `consequentialHint` and U is `untrustedContentHint`; see
[Annotations](#annotations). Where a row has two tools, the hints before and after the slash are for each in turn.

| Tool | When registered | What it does | Hints |
|------|-----------------|--------------|-------|
| `umbraco_get_location` | always | Current path, section and open workspace | R |
| `umbraco_navigate` | always | Push a `/umbraco/...` path | none |
| `umbraco_list_sections` | always | Sections the current user can access | R |
| `umbraco_list_section_menu` | always | A section's sidebar menu items, with their tree alias or entity type | R |
| `umbraco_get_tree_items` | always | Root entity and root items of a tree, or the children of an item | R, U |
| `umbraco_search_entities` | always | Find entities by name with the backoffice search; returns their paths, up to 5 per search by default, and which searches found more. Can miss items while the search index builds after startup or an upgrade | R, U |
| `umbraco_open_entity` | always | Open `section/{section}/workspace/{entityType}/edit/{unique}` | none |
| `umbraco_run_entity_action` | always | Run an action from an entity's "..." menu by label, such as Trash; lists them without one | C |
| `umbraco_run_create_option` | always | Run an option from an entity's Create dialog by label, such as New Form; lists them without one | none |
| `umbraco_list_modals` | always | Open modals, with their data, value and buttons (id and label), and the items of a sort modal | R, U |
| `umbraco_click_modal_button` | always | Click a modal button by id, or by label | C |
| `umbraco_set_modal_value` | always | Change a modal's pending value | U |
| `umbraco_select_picker_item` | always | Select an item in an open picker modal, such as Move to, by its unique or name, as clicking it in the picker's tree does | U |
| `umbraco_sort_modal_items` | always | Put the items of a sort modal, such as Sort children, in a new order, as dragging them does | U |
| `umbraco_submit_modal` / `umbraco_close_modal` | always | Submit or dismiss a modal through its context | C / none |
| `umbraco_list_allowed_document_types` | Content section open | Allowed document types at root or under a parent | R, U |
| `umbraco_open_new_document` / `umbraco_open_document` | Content section open | Open the document workspace | none |
| `umbraco_create_document` | Content section open | Open a new document, set its name (or names by culture) and values, and save or publish it, in one call | C, U |
| `umbraco_get_workspace_info` | any workspace open | Workspace alias, entity type, key, new and unsaved state, and footer actions | R |
| `umbraco_run_workspace_action` | any workspace open | Run a workspace footer button by label, such as Save; `umbraco_get_workspace_info` lists them | C |
| `umbraco_get_document_state` | document workspace open | Key, variants, variant options (every culture, created or not), properties and current (unsaved) values | R, U |
| `umbraco_set_document_name` | document workspace open | Set the name for a culture | none |
| `umbraco_get_property_value_shape` | document workspace open | The stored format a property's value needs: editor, data type configuration, shape, example and allowed block types, and the current value on request | R, U |
| `umbraco_set_document_property_value` | document workspace open | Set a value by alias (stored format). Refuses a property the user can't edit, such as a shared property without the permission to edit them; ignores `culture` and `segment` for a property that doesn't vary by them | none |
| `umbraco_save_document` / `umbraco_save_and_publish_document` | document workspace open | Same as the buttons | U / C, U |
| `umbraco_list_blocks` | document with a Block List or Block Grid property open | The blocks in a Block List or Block Grid property (keys, block types, values, settings, grid areas) and the block types that can be added | R, U |
| `umbraco_add_block` | document with a Block List or Block Grid property open | Add a block of an allowed type, with values, at an index or in a Block Grid area | U |
| `umbraco_set_block_values` | document with a Block List or Block Grid property open | Set a block's values or settings by its key (only settings for a Library block, Umbraco 19). Refuses a property the user can't edit | U |
| `umbraco_remove_block` / `umbraco_move_block` | document with a Block List or Block Grid property open | Remove a block (with its area blocks), or move it to an index or into or out of a Block Grid area | U |
| `umbraco_get_tool_description` | WebMCP surface enabled | A tool's full description (WebMCP gets the first sentence only) | R |

Packages can add their own tools; see [Adding tools from a package](extending.md). The test site's example Forms
toolset adds `umbraco_forms_*` tools for the form designer, listed in
[Example: the Forms designer](extending.md#example-the-forms-designer).

## Annotations

Annotations are hints to the agent and its host, not restrictions. The tools enforce nothing themselves, and the
current user's permissions still apply. The host decides what to do with them; for example, the planned
[Copilot bridge](umbraco-ai-copilot.md) would ask the editor to approve consequential calls.

- **`readOnlyHint`:** the tool only reads. It changes nothing, not even what's on screen.
- **`consequentialHint`:** a call may publish, unpublish, trash or delete something: changes that other people see
  straight away, or that are hard to undo. A plain save isn't marked, because the published version stays live and
  Rollback restores the version before it. Google's [tool design
  guidance](https://github.com/GoogleChromeLabs/webmcp-tools/tree/main/webmcp-skills) keeps the hint for actions like
  these, because a host may ask before every call to a marked tool, and users stop reading prompts that come on every
  step. A tool is marked if *any* input can do that. The five tools whose effect depends on the input are always
  marked, failing closed rather than guessing from the input:
  - `umbraco_run_entity_action`: Delete, Trash and Unpublish; Reload doesn't.
  - `umbraco_click_modal_button`: a Delete or Publish confirmation; Cancel or Close don't.
  - `umbraco_submit_modal`: whatever opened the modal acts on the value.
  - `umbraco_run_workspace_action`: Save and publish; plain Save doesn't.
  - `umbraco_create_document`: publishes when asked to.
- **Not consequential:** saving the open document (`umbraco_save_document`), and tools that only change what's on
  screen. Navigating, opening, staging edits in the open workspace (`umbraco_set_document_*`), choosing in a modal (`umbraco_select_picker_item`, `umbraco_set_modal_value`,
  `umbraco_sort_modal_items`), dismissing a modal and `umbraco_run_create_option`
  (which opens an unsaved workspace or a modal) change nothing until something is saved or submitted. Navigating away
  from unsaved changes shows the backoffice's own discard prompt. The block tools (`umbraco_add_block`,
  `umbraco_set_block_values`, `umbraco_remove_block`, `umbraco_move_block`) stage edits the same way.
- **`untrustedContentHint`:** the result can contain text that editors wrote, such as names, property values or a
  modal's value, and that text may have been written to manipulate an agent. Tools that return only aliases, keys,
  flags and labels from extension manifests aren't marked. It's a label, not a defence; the defence is approval on
  consequential calls.
- **`debugging`:** set on every tool by default, because this package is for development and testing.
  General-purpose agents, such as Gemini in Chrome, may leave debugging tools out. To offer the tools to them, set
  `Umbraco:Community:WebMCP:DebuggingAnnotation` to `false` (see the [README](../README.md#enabling)). A tool's own
  `debugging` annotation wins over the setting.

## Behaviour

- **Results stay under 8,000 characters.** Agents may not see a longer result whole: Google's example agent cuts results
  at 8,000 characters. So `umbraco_search_entities` returns 5 matches from each search unless asked for more, and
  `umbraco_get_property_value_shape` leaves out what other tools return. The end-to-end tests fail on any longer
  result. Document state and block lists grow with the content, so very large Block Grids can still go over.
- **Opening a workspace waits for it, and says what it added.** `umbraco_navigate`, the `umbraco_open_*` tools, and
  create options and entity actions that navigate wait until the workspace has loaded (up to 10 s), then return
  `workspaceReady` and `workspaceTools`: the tools that exist only while that workspace is open. Workspace tools are
  only registered once the workspace has loaded, including the data types of its properties, so one that appears can
  be called straight away. Some depend on what's open: the block tools exist only while the document's type has a Block
  List or Block Grid property (its own or from a composition). When the backoffice reuses the open workspace for
  another document, the tools change with it, and the open tools wait for that before returning `workspaceTools`.
- **Actions report what happened.** `umbraco_run_entity_action`, `umbraco_run_workspace_action` and the document save
  tools return the `notifications` the backoffice showed during the action, and `navigatedTo` when the path changed.
  Umbraco 19 shows a notification when you publish or delete, but none for a plain save or a trash, so the list is
  often empty; validation failures come back as an error instead.
- **Modal buttons report the modal closing.** `umbraco_click_modal_button`, `umbraco_submit_modal` and
  `umbraco_close_modal` wait up to 2 s for the modal to close, then briefly for notifications, and return `closed`
  with them. A modal that stays open (a validation error, or a second step) returns `closed: false`.
- **Match modal buttons by `id`.** `umbraco_list_modals` returns each button's `id` (for example `confirm` and
  `cancel` in confirmation dialogs) and label. Labels change when the backoffice is translated; ids don't.
- **Actions that open a modal don't wait for it.** They return straight away with `completed: false`, so the agent
  can finish the modal with the modal tools.
- **Documents that vary by culture.** Saving or publishing one opens a dialog to choose the variants. Pass `cultures`
  to `umbraco_save_document`, `umbraco_save_and_publish_document` or `umbraco_create_document` (which takes `names`
  and `culturedValues` by culture) and the tool answers the dialog with those variants. It refuses cultures the
  document doesn't have or the user can't edit, and, when publishing, mandatory languages that aren't published yet
  and aren't included, which the server would reject. Without `cultures`, the tool returns `completed: false` and
  `variantDialog` with the open dialog. Scheduling and publishing with descendants still open their own dialogs.
- **Ask for a value's format before setting it.** `umbraco_set_document_property_value` takes the stored format, which
  differs by editor. `umbraco_get_property_value_shape` returns the property's editor (`editorAlias`, `editorUiAlias`),
  its data type configuration, the shape as a TypeScript type, an example and notes, from the backoffice's own value
  types and the data type at runtime. Block editors also get `blockTypes`, with each allowed element type's properties
  and the rest of the block type's settings (such as `allowAtRoot`, `areas` and `columnSpanOptions`), so `config`
  leaves out `blocks`; pass a property's `dataTypeKey` to describe it. The current value comes back only with
  `includeCurrentValue: true`, because `umbraco_get_document_state` already returns every value. Editors it has no description for (such as Image Cropper and Member Picker) return the JSON Schema Umbraco gives for the
  editor, as `jsonSchema` and `valueTypeName` with `inferred: false` (Umbraco 17.4 and later; the call is
  `GET /data-type/{id}/schema`, made only for these editors); the current value is the example. Editors with no schema
  either are described from the current value, with `inferred: true`. It covers text, rich text, media, content and multinode tree pickers, multi URL pickers, block list,
  grid and single block, tags, dropdowns, checkbox and radio button lists, toggles, numbers, sliders, dates, colors,
  multiple text strings and upload fields.
- **Pick with `umbraco_select_picker_item`, not `umbraco_set_modal_value`.** Pickers keep their selection in their
  tree, so a changed modal value doesn't always reach them: Forms' Move to ignores it and keeps Move disabled. The
  tool selects through the tree's own selection, checks the picker's filter (such as folders only) and returns the
  selection and buttons. Items inside a collapsed folder can still be picked by their unique. A picker that keeps the
  choice itself and clears the tree's selection gives an empty `selection` and a `note`; its buttons show whether the
  pick took.
  When the document picker browses into a node that has a collection (such as a blog), it shows the collection instead
  of a tree, and the tool picks from the collection's page of items the same way.
- **Sort with `umbraco_sort_modal_items`, not `umbraco_set_modal_value`.** Sort children (documents and media) keeps
  its order in the table you drag rows in, not in the modal's value, so a changed value is ignored and Sort saves the
  old order. The tool reorders the table as a drag does and marks every item as moved, so the modal's own Sort button
  (`umbraco_click_modal_button`) saves the position of each. `umbraco_list_modals` lists the items as
  `sortableItems`. The items you list go first, in that order, and the rest keep their order after them. The modal
  loads 50 items at a time; only loaded items can be sorted, so click its Load more button first for more.
- **Edit blocks with the block tools, not the stored value.** `umbraco_set_document_property_value` can rewrite a
  Block List or Block Grid value, but the agent then has to write the stored format: new keys, an `editorAlias` per
  value and an `expose` entry per block. A block without one saves without an error but stays unexposed, and no other
  tool returns the element type keys or Block Grid area keys a new block needs. The block tools load the property into
  the backoffice's own block manager, so a new block gets the property editors' default values, its settings and its
  `expose` entries, then they write the value back to the document. They work whichever tab the property is on,
  without its editor on screen. Blocks are identified by their `key` from `umbraco_list_blocks`: the block's own layout key. A
  block also reports its `contentKey`. A **Library block** (`isExternalContent: true`) uses an Element from the Library section, and the same Element
  can sit in several blocks. `umbraco_list_blocks` gives its block type and values once the backoffice has loaded the
  Element, waiting up to three seconds for it; if it hasn't (the Element was deleted, or the user can't read it), the
  block says `contentLoaded: false` and has no block type or values. `umbraco_set_block_values` sets only a Library
  block's settings, which are its own; its values are shared, so edit the Element in the Library section. `umbraco_remove_block` and
  `umbraco_move_block` act on that one block only, and removing it leaves the Element and the other blocks that use it
  alone. On 19, every tool that writes a block property gives each block in it a layout key, nested ones included. If one Element was placed twice without layout keys (by
  the API or an import), the two blocks share a key and the tools refuse to pick one. Values go in by property alias, each in its property editor's stored format. For a document that varies by
  culture, pass `culture`. In a Block Grid, `parentKey` and `area` (alias or key) put a block in another block's area;
  the tools refuse block types the root or area doesn't allow, more blocks than its maximum, and moving a block into
  its own areas, and size a block to its container as the grid does. Each change returns the blocks afterwards. Blocks
  nested inside another block's own Block List property aren't reachable yet.
- **Prefer `umbraco_click_modal_button` to `umbraco_submit_modal`.** Many modals do their work in the button handler,
  so submitting through the modal's context skips it.
- **When two registrations share a tool name,** for example a document opened in a modal on top of another, the
  newest one handles calls until it closes. If its description or input schema differs from the one WebMCP holds,
  the name is registered with WebMCP again, and the previous schema comes back when it closes. Schemas that differ
  only in key order count as the same.
- **Cancelling a call stops the wait, not the work.** WebMCP passes an abort signal with each call. A call cancelled
  before it starts never runs the tool. Once an action has started, cancelling makes the tool return straight away with the abort reason, but the
  action carries on: a save that has started still saves.

## Calling tools

The tools are registered with WebMCP: through `window.toolManager` in a browser that has it, as the draft has done
since 14-12-2026, and otherwise through `document.modelContext`, as Chrome 149+ does. No browser had
`window.toolManager` on 15-12-2026, so this needs Chrome 149+ with WebMCP switched on; see the
[README](../README.md#driving-it-from-claude-code) for agents. Listing and running tools stays on
`document.modelContext` either way.

- **WebMCP gets only the first sentence of each description,** with the full input schema. Clients such as Playwright
  MCP repeat every description in each page snapshot as well as in the agent's tool list, so full descriptions cost
  an agent thousands of tokens a turn. `umbraco_get_tool_description` returns the rest.
- **Errors come back as results.** WebMCP reports an `execute` that throws as a generic `UnknownError`, so a failed
  call resolves with `{ "error": "..." }` instead. A call missing a required parameter names the expected ones.
- **Results are JSON, and every tool describes its own.** WebMCP serialises what a tool returns, so `executeTool`
  resolves with a JSON string. Each tool registers an `outputSchema` (Chrome 159+) for a successful call, offered with
  the `{ "error": "..." }` alternative. Where the result depends on the input, keys that only some inputs return are
  optional. `umbraco_get_tool_description` returns the schema too.
- **Agents are asked to wait while tools register** (Chrome 160+, `waitForToolsUntil`). Tools
  arrive after the backoffice starts, and change when the agent moves to another section or opens a workspace. So the
  package holds agents until registrations have settled, and for a workspace until it has registered its tools. Chrome
  stops waiting after 10 seconds. Chrome's guidance on when a page may call it is written for multi-page sites. In
  Chrome Canary 161 the calls are accepted, but whether agents honour them can't be seen from outside: the page's own
  `getTools()` doesn't wait, even for a call made in `<head>`, and the DevTools protocol has no event for it. So treat
  it as best effort; tools that open a workspace still wait for it themselves.
- **From a script,** `document.modelContext.getTools()` lists the tools and `executeTool(tool, input)` runs one:

  ```js
  const modelContext = document.modelContext;
  const tool = (await modelContext.getTools()).find((x) => x.name === 'umbraco_get_tree_items');
  const result = JSON.parse(await modelContext.executeTool(tool, { treeAlias: 'Forms.Tree.Forms' }));
  ```

  Chrome 155 and later accept the input as an object; Chrome 154 needs a JSON string;
  `benchmarks/tests/webmcp-tools.ts` handles both. From Chrome 160, `getTools()` returns `Tool` objects: read their
  properties by name, because spreading, `JSON.stringify` and `structuredClone` don't copy them. The helper also checks
  each result against the tool's `outputSchema` when the browser exposes one. In a browser without WebMCP, such as Playwright's bundled
  Chromium, load [Google's WebMCP polyfill](https://github.com/GoogleChromeLabs/webmcp-tools) first
  (`benchmarks/tests/webmcp/webmcp-polyfill.js`, with `page.addInitScript`).
