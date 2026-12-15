# Umbraco.Community.WebMCP

Development-only [WebMCP](https://developer.chrome.com/docs/ai/webmcp) tools for the Umbraco backoffice. Once you're logged
in, the backoffice registers tools that an agent can call directly to navigate and arrange backoffice
state: sections, trees, workspaces, entity actions, create options and modals. No snapshot-and-click is needed. The
tools are registered with WebMCP (`document.modelContext`), for agents and for scripted tests.

The tools are for **arranging and inspecting** backoffice state. They don't replace UI testing, because a tool call
skips the buttons, modals and routing a user would go through.

## Versions

The package's major version matches the Umbraco major it supports, and each major has its own branch:

| Umbraco | Package | Branch |
|---|---|---|
| 19 | 19.x | `main` |
| 18 | 18.x | `v18/dev` |
| 17 | 17.x | `v17/dev` |

Releases before this split, `1.0.0-alpha.1` and `1.0.0-alpha.2`, support Umbraco 17 and 18.

## Benchmarks

With and without WebMCP, measured on 15-12-2026 on one machine (Umbraco CMS and Forms 19.0.0, Chrome Canary 161). See
[benchmarks/RESULTS.md](benchmarks/RESULTS.md) for per-test numbers and caveats, and
[benchmarks/README.md](benchmarks/README.md) for the method.

**An agent doing a task** (Claude Sonnet 5.5 in Chrome): 3 runs of each task; medians of turns and time, mean cost,
totalled over the tasks. The Forms tasks use the example Forms toolset.

| Tasks | Without WebMCP (Playwright MCP, clicking) | With WebMCP, Playwright MCP | With WebMCP, Chrome DevTools MCP |
|---|---|---|---|
| 5 content tasks | 59 turns, 113 s, $0.254 (sorting failed 3 of 3) | 45 turns, 104 s, $0.482 | 45 turns, 83 s, $0.256 |
| 4 Forms tasks | 107 turns, 167 s, $0.552 | 43 turns, 101 s, $0.492 | 55 turns, 100 s, $0.318 |

**Scripted Playwright tests**: total of the median times of the step under test, 10 runs of each test.

| Tests | Without WebMCP (clicking) | WebMCP to navigate, clicks for the step under test | WebMCP only (no longer tests the UI) |
|---|---|---|---|
| 5 CMS content tests | 11.5 s | 9.1 s (−20%) | 6.3 s (−45%) |
| 3 Forms tests | 7.0 s | 9.0 s (+29%) | 6.3 s (−10%) |

For agents, WebMCP now helps on all but the shortest content paths. Sorting children by dragging defeated the clicking
agent in every run, while every WebMCP run sorted them first time; pickers no longer need clicks. On the Forms designer,
with a small product toolset, WebMCP cuts an agent's turns by half or more and its cost by 11–42%. On short content
tasks it saves little and costs more. The client matters: Chrome DevTools MCP, which lists the page's tools when the
agent asks, was the cheapest and fastest overall; Playwright MCP, which gives the agent every page tool as its own,
rewrites its cached prompt whenever the tools change. For scripted tests, navigating with the tools saves a fifth on
content tests but no longer helps on Forms, where clicking has become quick. The October run, on Umbraco 18, is in
[benchmarks/RESULTS-13-10-2026.md](benchmarks/RESULTS-13-10-2026.md).

## Documentation

- [Tools](docs/tools.md): what each tool does, and how to call it.
- [Adding tools from a package](docs/extending.md): toolset extensions for package and product authors.
- [Umbraco MCP, WebMCP and Playwright](docs/testing-layers.md): where each fits, especially in testing.
- [Why WebMCP, beyond testing](docs/why-webmcp.md): uses in Umbraco, including the Umbraco.AI Copilot.
- [Umbraco.AI Copilot frontend tools](docs/umbraco-ai-copilot.md): how the Copilot runs browser tools, and how this
  package's tools map onto them.
- [Vocabulary](docs/vocabulary.md): the terms used across these docs.
- [Changelog](CHANGELOG.md): what changed in each release.

## Further reading

- [GoogleChromeLabs/webmcp-tools](https://github.com/GoogleChromeLabs/webmcp-tools): Google's WebMCP demos and tool
  design guidance, and the polyfill vendored in `benchmarks/tests/webmcp`.
- [Why WebMCP matters](https://blog.yoav.ws/posts/why_webmcp_matters/) (Yoav Weiss, 12-10-2026): the case for
  co-browsing agents, published speed and cost results from nekuda.ai and Shopify, and the open questions, such as
  testing against real agents rather than bare models.

## Enabling

The tools reach agents through WebMCP, a separate backoffice entry point with its own setting. By default it's only
served in the `Development` environment:

```json
{ "Umbraco": { "Community": { "WebMCP": { "Enabled": true, "ModelContext": true } } } }
```

- `Enabled` is the default for every surface.
- `ModelContext` registers the tools with WebMCP (`document.modelContext`, or the draft's `window.toolManager` in a
  browser that has it).
- `DebuggingAnnotation` (default `true`) marks the tools with WebMCP's `debugging` annotation. General-purpose agents,
  such as Gemini in Chrome, may leave debugging tools out; set it to `false` to offer the tools to them.

When no surface is enabled, nothing is loaded. `benchmarks/tests/surfaces` checks which entry points a running site
serves.

Chrome needs WebMCP switched on: Chrome 149+ with `chrome://flags/#enable-webmcp-testing`, or launched with
`--enable-features=WebMCP,WebMCPTesting,DevToolsWebMCPSupport`. For scripted tests in a browser without it, load
[Google's WebMCP polyfill](https://github.com/GoogleChromeLabs/webmcp-tools) first, as `benchmarks/tests/webmcp` does.

## Driving it from Claude Code

```bash
claude mcp add chrome-devtools -- npx -y chrome-devtools-mcp@latest \
  --categoryExperimentalWebmcp --acceptInsecureCerts --isolated \
  --chromeArg=--enable-features=WebMCP,WebMCPTesting,DevToolsWebMCPSupport
```

Log in to the backoffice, then use `list_webmcp_tools` and `execute_webmcp_tool`.

Playwright MCP also picks up the tools a page registers, giving the agent each one as its own `webmcp_<tool name>`
tool, when it launches Chrome with WebMCP switched on:

```bash
echo '{ "browser": { "launchOptions": { "args": ["--enable-features=WebMCP,WebMCPTesting"] } } }' > playwright-mcp.json
claude mcp add playwright -- npx -y @playwright/mcp@latest --browser chrome --config playwright-mcp.json
```

## Adding your own tools

A package can add tools for its own editors by registering a toolset in its `umbraco-package.json`. It doesn't need
a dependency on this package: if this package isn't installed, nothing reads the manifest, and the toolset's code is
never loaded.

- `webMcpToolset`: tools available anywhere in the backoffice while its conditions are met (sections, permissions).
- `webMcpWorkspaceToolset`: tools available while a matching workspace is open; the class is given the workspace.

```json
{
	"type": "webMcpWorkspaceToolset",
	"alias": "MyShop.WebMcpToolset.Order",
	"name": "My shop: order tools",
	"api": "/App_Plugins/MyShop/order.webmcp-toolset.js",
	"conditions": [{ "alias": "Umb.Condition.WorkspaceAlias", "match": "MyShop.Workspace.Order" }]
}
```

The module exports `api`, a class whose `getTools()` returns the tools: each has a `name`, a `description` written for
an agent, an optional JSON Schema `inputSchema`, an optional JSON Schema `outputSchema` for its result, optional
`annotations`, and an `execute(input, call)` that returns a
JSON-serialisable result.

```js
import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';

export class MyShopOrderToolset extends UmbControllerBase {
	constructor(host, workspace) {
		super(host);
		this.workspace = workspace;
	}

	getTools() {
		return [
			{
				name: 'myshop_get_order_status',
				description: 'Returns the status of the open order.',
				annotations: { readOnlyHint: true },
				execute: async () => ({ status: '…' }),
			},
		];
	}
}

export { MyShopOrderToolset as api };
```

Prefix tool names with your package (`myshop_…`), and mark any tool that can publish, unpublish, trash or delete
`consequentialHint`. [Adding tools from a package](docs/extending.md) has the full contract and guidelines. The test
site's [Forms example](examples/Umbraco.Community.WebMCP.TestSite/wwwroot/App_Plugins/WebMcpFormsExample) is a
complete toolset for the Forms designer in plain JavaScript: questions and their settings, conditions and workflows.
The benchmarks use it, and [Adding tools from a package](docs/extending.md#example-the-forms-designer) lists its tools.

## Running locally

```bash
npm run install-client
npm run build-client
dotnet run --project examples/Umbraco.Community.WebMCP.TestSite --launch-profile Umbraco.Web.UI
```

Open https://localhost:44311/umbraco. Use HTTPS, because the backoffice refuses login over HTTP. The test site installs
unattended, with the dev-only admin set in `appsettings.Development.json`. It also includes Umbraco Forms, to try the
tools against a package.

The test site runs Umbraco 19, Umbraco Forms 19 and the starter kit, and needs the .NET 11 SDK. On the other
branches it runs that branch's Umbraco major.

- **Separate database.** The test site's database is `umbraco/Data/Umbraco19.sqlite.db`; `v18/dev` uses
  `Umbraco.sqlite.db` and `v17/dev` uses `Umbraco17.sqlite.db`. Umbraco upgrades a database irreversibly and can't open
  it on an older major afterwards, so switching branches never touches another line's database.
- **First start.** On a fresh install, the Forms migration can time out waiting for a lock while the starter kit
  publishes its content ("Unattended upgrade failed"). Stop the site and start it again; the second start finishes
  the install.
- **Views.** On a fresh install, the starter kit rewrites the files in the test site's `Views/` folder. Don't commit
  those changes.

The compiled client in `src/Umbraco.Community.WebMCP.StaticAssets/wwwroot` is not committed, so build it before running or
packing. Use `npm run watch-client` while working on the client, and `npm run test-client` to run the front-end tests.
