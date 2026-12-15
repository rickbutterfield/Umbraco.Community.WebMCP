# Umbraco.AI Copilot frontend tools

*Last checked: 15-12-2026, against Umbraco.AI 19.0.1 (released packages: Umbraco.AI.Agent.Copilot 19.0.1, Umbraco.AI.Agent.UI 19.0.1). Check against the current Umbraco.AI release before building on it.*

How the Umbraco.AI Copilot runs tools in the browser, and how this package's tools map onto them. For why this
matters, see [Why WebMCP, beyond testing](why-webmcp.md#with-the-umbracoai-copilot).

## The design

Frontend tools are split: **the model decides on the server, the tool runs in the browser**, and the
[AG-UI](https://docs.ag-ui.com/) protocol carries the call between them.

A frontend tool is a `uaiAgentFrontendTool` extension. Its `meta` holds:

- `toolName`, the name the model calls;
- `description`;
- `parameters`, a JSON Schema;
- optional `scope`, `isDestructive` and `approval`.

Its `api` is a class with `execute(args)`. An optional `uaiAgentToolRenderer` extension with the same `toolName`
controls how the call looks in the chat (label, icon or a custom element). The Copilot's own content-editing tools
(`set_value`, `add_item`, `remove_item`, `move_item`, `clear_value`, `save`, `save_and_publish`) are registered this
way.

## One call, end to end

1. **Register.** A package adds `uaiAgentFrontendTool` manifests to the extension registry.
2. **Collect.** The chat's frontend tool manager watches the registry for that type and keeps a list of tool
   definitions.
3. **Send with every request.** Each send, resume and regenerate passes the tool list to the server alongside the
   messages. The server doesn't remember frontend tools; they arrive fresh every time.
4. **Filter by permission on the server.** Each tool becomes a server-side function that the model can see. The
   server keeps a tool only if the agent's allowed tools include its name, or its allowed scopes include the tool's
   `scope`, and none of the user's groups denies that name or scope. So the model never sees tools the agent hasn't
   been granted. When the chat has an entity in context, a tool whose scope is limited to certain entity types is
   offered only for those. The same manifests are listed in the agent permissions screen, grouped by scope (a tool
   without one goes under "general").
5. **The model calls it, and the server stops.** The server-side function runs nothing. When it's invoked, it ends
   the server's tool loop. If the model calls server tools and frontend tools in the same turn, the server should run
   its own tools first, then stop; that follows from how the loop ends, but no test in Umbraco.AI covers it.
6. **The run ends with an interrupt.** The server finishes the run with an interrupt whose reason is `tool_call`,
   with one entry per pending frontend call.
7. **The browser picks it up.** A handler registered for the `tool_call` reason finds the frontend tool calls in the
   last assistant message and runs them. The reason string has to match exactly; otherwise the call falls through to
   the default handler and never runs.
8. **Approve, then run.** Calls run one at a time, and stopping the turn stops the ones still waiting:
   - The tool's API is loaded (and cached) and the arguments are parsed.
   - If the manifest has `approval` (`true` or a configuration object), the chat shows an Approve/Deny prompt and
     waits. If the user denies, the result is `{ error: "User cancelled the operation" }`.
   - Then `execute(args)` is awaited. A thrown error becomes an `{ error }` result instead of failing the run.
9. **Resume.** Each result becomes a `tool` message linked by its call ID. When all calls have finished, the chat
   sends a new request with the history, results included, and the tool list again. The model carries on from
   there.

## Design points that matter

- **Approval of frontend tools happens only in the browser.** The server knows about a frontend tool's
  `isDestructive` only for permissions. The Approve/Deny prompt belongs to the chat, so anything that calls a tool's
  `execute` directly, as exposing it on WebMCP would, skips it. Server-side tools are different: destructive ones
  have their own approval step on the server, and the Copilot doesn't offer them at all.
- **Conditions aren't applied yet.** The Copilot's frontend tool manifests don't support conditions in this first
  version, so every registered tool is offered everywhere. A tool that should only exist while a workspace is open
  has to be added to and removed from the registry by hand.
- **Calls run one after another, hosted by the Copilot, not a workspace.** The tool API's host is the Copilot's own
  host element, at the level of the backoffice app. The Copilot's entity tools reach the workspace through its entity
  adapter context.

## Mapping this package's tools

| Umbraco.Community.WebMCP tool | `uaiAgentFrontendTool` |
|---|---|
| `name` (for example `umbraco_open_entity`) | `meta.toolName`, which must match the name the model calls |
| `description` | `meta.description` |
| `inputSchema` | `meta.parameters` (required there; default to `{ type: "object" }`) |
| `annotations.readOnlyHint` | A read `scope` that administrators grant per agent: the built-in `navigation` scope, or a new one such as `backoffice-navigation`, which needs a scope class on the server to be grantable |
| `annotations.consequentialHint` | `isDestructive: true` plus `approval: true`, so the chat asks first |
| `execute(input)`, which returns a value | `api.execute(args)`, which returns a value that becomes the tool result |
| Workspace tools appearing and disappearing through the tool hub | Registering and unregistering manifests as the hub changes, because conditions aren't applied yet |
| Actions returning `completed: false` while a modal is open | Works as is: the result goes back to the model, which can call the modal tools on its next turn |

So the Copilot bridge needs:

1. **One generic tool API** that forwards `execute(args)` to the tool hub's `call(name, args)`.
2. **A sync** that keeps one `uaiAgentFrontendTool` manifest per tool in step with the hub.
3. **No document tools.** The Copilot's own entity tools already cover document editing, with block-aware paths.

Going the other way, putting the Copilot's tools on WebMCP, must not expose tools marked `approval` without an
equivalent confirmation.
