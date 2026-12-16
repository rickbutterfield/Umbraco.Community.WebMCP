# Results, 15-12-2026

One machine (Windows 11), the test site (Umbraco CMS 19.0.0, Umbraco Forms 19.0.0, SQLite without `Cache=Shared`),
Chrome Canary 161.0.8219.0 (`BENCH_CHANNEL=chrome-canary`). Agent runs used Claude Sonnet 5.5 (`claude-sonnet-5-5`)
through Claude Code 2.1.347, with Playwright MCP 0.0.83 and Chrome DevTools MCP 1.10.1. Raw results and agent
transcripts stay in `results/` (git-ignored); `npm run summarise` rebuilds the tables. See [README.md](README.md) for
the method. The previous run, on Umbraco 18.2.1 and Chrome 154, is in [RESULTS-13-10-2026.md](RESULTS-13-10-2026.md).

## Scripted: eight tests, 10 runs each per variant

Every variant runs in Chrome Canary with WebMCP switched on; only the Act step differs. Act time is the median of the
Act step alone, for passing runs. 239 of 240 runs passed.

| Test | Without WebMCP (`ui`) | WebMCP to navigate, clicks for the step (`hybrid`) | WebMCP only (`tools`) |
|---|---|---|---|
| Content: create empty content | 2.37 s | 1.87 s | 1.24 s |
| Content: save and publish empty content | 2.20 s | 1.75 s | 1.36 s |
| Content: create content | 2.40 s | 1.95 s | 1.27 s |
| Content: rename content | 2.17 s | 1.78 s | 1.22 s |
| Content: update content | 2.31 s | 1.78 s (9 of 10 passed) | 1.25 s |
| Forms: create a form with a short answer field | 2.82 s | 3.12 s | 1.58 s |
| Forms: delete a form | 1.18 s | 2.60 s | 2.94 s |
| Forms: create a form with pages and groups | 3.02 s | 3.30 s | 1.76 s |
| **5 content tests** | **11.5 s** | **9.1 s (−20%)** | **6.3 s (−45%)** |
| **3 Forms tests** | **7.0 s** | **9.0 s (+29%)** | **6.3 s (−10%)** |

- **Content:** using WebMCP to get to the step under test now saves about half a second per test (−20%), and doing
  everything through the tools nearly halves the time.
- **Forms: clicking is now fast, so navigating with the tools no longer pays.** Clicking through the Forms designer
  takes 2.8–3.0 s to create a form, against 7.9 s on 13-10-2026, and Forms' hover-to-create menu opened first time in
  every run (no fallbacks). The October times suggest that menu often missed and waited out its 4 s retry, but that
  run's raw data no longer exists to confirm it. With clicking this quick, the tools' waits for the workspace to load
  cost more than they save: `hybrid` is about 0.3 s slower to create a form. Doing the design through the example Forms
  toolset (`tools`) still takes a little over half the time.
- **Deleting a form is slower with WebMCP** (2.6–2.9 s against 1.2 s), as before: clicking is two steps, while the
  tools wait for the confirmation modal to open and close before they return.
- **The one failure** was a `hybrid` content update whose text box hadn't appeared within 5 s; the other nine runs of
  that test passed, as did all ten in the earlier pass of the same session.

## Agent: nine tasks, 3 runs each per variant

Medians of turns and time, mean cost, per task. 78 of 81 runs passed; all three failures were the clicking agent
sorting children.

| Task | Without WebMCP (Playwright MCP, clicking) | With WebMCP, Playwright MCP | With WebMCP, Chrome DevTools MCP |
|---|---|---|---|
| Create a page | 10 turns, 18 s, $0.035 | 12 turns, 20 s, $0.118 | 10 turns, 16 s, $0.053 |
| Publish a page | 7 turns, 17 s, $0.022 | 7 turns, 17 s, $0.097 | 7 turns, 12 s, $0.043 |
| Rename a page | 8 turns, 13 s, $0.029 | 8 turns, 16 s, $0.094 | 9 turns, 14 s, $0.051 |
| Trash a page | 12 turns, 24 s, $0.048 | 9 turns, 22 s, $0.084 | 9 turns, 19 s, $0.050 |
| Sort a page's children | 22 turns, 42 s, $0.120 (0 of 3 passed) | 9 turns, 29 s, $0.089 | 10 turns, 22 s, $0.059 |
| **5 content tasks** | **59 turns, 113 s, $0.254** | **45 turns, 104 s, $0.482** | **45 turns, 83 s, $0.256** |
| Build a form with three questions | 57 turns, 70 s, $0.287 | 14 turns, 27 s, $0.167 | 15 turns, 26 s, $0.099 |
| Add a page to a form | 20 turns, 31 s, $0.113 | 11 turns, 27 s, $0.181 | 16 turns, 24 s, $0.086 |
| Delete a form | 17 turns, 37 s, $0.086 | 9 turns, 20 s, $0.071 | 11 turns, 22 s, $0.065 |
| Move a form into a folder | 13 turns, 29 s, $0.066 | 9 turns, 26 s, $0.073 | 13 turns, 28 s, $0.068 |
| **4 Forms tasks** | **107 turns, 167 s, $0.552** | **43 turns, 101 s, $0.492** | **55 turns, 100 s, $0.318** |
| **All nine** | **166 turns, 281 s, $0.806** | **88 turns, 204 s, $0.975** | **100 turns, 183 s, $0.574** |

The four content tasks the 13-10-2026 run also had (without sorting) total 37 turns, 71 s, $0.134 clicking; 36 turns,
75 s, $0.393 with WebMCP through Playwright MCP; and 35 turns, 60 s, $0.197 through Chrome DevTools MCP.

Mean tokens per run:

| | Without WebMCP | With WebMCP, Playwright MCP | With WebMCP, Chrome DevTools MCP |
|---|---|---|---|
| Cache writes | 12.6k | 21.0k | 8.1k |
| Cache reads | 256k | 166k | 184k |
| Output | 1.3k | 0.8k | 1.3k |

- **Sorting needs the tools.** The clicking agent failed to sort children in all three runs: it opened Sort children,
  tried five or six drags each time, and reported that the order hadn't changed. Every WebMCP run sorted them first
  time with `umbraco_sort_modal_items`, in 9–10 turns.
- **Pickers are no longer the gap.** Moving a form into a folder took no clicks in any WebMCP run: each called
  `umbraco_select_picker_item` once. Through Playwright MCP it took 9 turns against 13 clicking; through Chrome DevTools
  MCP, 13 turns, against 20–22 on 13-10-2026.
- **Forms tasks:** with the example Forms toolset, WebMCP cuts the turns by 60% through Playwright MCP and 49% through
  Chrome DevTools MCP, and the time by 40% through either. Cost falls by 11% and 42%. Building a form takes a quarter of
  the turns and well under half the time.
- **Content tasks:** on the four original tasks, WebMCP saves little: Chrome DevTools MCP is 15% quicker and Playwright
  MCP slightly slower, and both cost more than clicking (47% and nearly three times as much). Counting sorting, which
  the clicking agent can't do, both WebMCP variants take 45 turns against 59.
- **The client still decides the cost.** Playwright MCP gives the agent each page tool as its own, so every change to
  the list rewrites the cached prompt (21.0k cache-write tokens a run). Chrome DevTools MCP keeps a fixed pair of tools
  and lists the page's tools when asked (8.1k), and was the cheapest and fastest variant overall.
- **Agents ask for tools too early far less often.** In 5 of 27 Chrome DevTools MCP runs a `list_webmcp_tools` call
  came back empty because the backoffice hadn't registered its tools yet, against 21 of 24 on 13-10-2026; agents called
  it once in most runs. That fits Chrome 160's `waitForToolsUntil`, which the package now calls, but the model and
  Chrome changed too, so this run can't credit it alone.

## Verdict

**For agents,** WebMCP now helps on everything but the shortest content paths. It makes possible what clicking can't
do (sorting by drag), closes the picker gap, and with a product toolset cuts an agent's turns on the Forms designer by
half or more and its cost by up to 42%. On short content tasks it saves little and costs more, especially through
Playwright MCP. **For scripted tests,** using the tools to navigate saves a fifth on content tests but no longer helps
on Forms, where clicking has become quick and reliable; doing the whole step through the tools is faster still, but
no longer tests the UI.

## Caveats

- Three runs per task per variant, one model, one machine: read the agent numbers as a direction.
- Not comparable with 13-10-2026 line by line: the CMS (18.2.1 to 19.0.0), the browser (Chrome 154 to Canary 161), the
  model and Claude Code all changed. Compare variants within one run.
- Variants alternate order between rounds, so drift during the session doesn't favour one.
- One login before an agent run failed with "database is locked" from SQLite; the runner's retry succeeded.
- The scripted numbers come from a second scripted pass in the same session, run after the agent stage, because the
  first pass (241 of 241 passed) was run without the JSON reporter and recorded no times.

## After trimming tool results (15-12-2026)

The same day, after the change that keeps tool results under 8,000 characters, the five content tasks ran again for
the two WebMCP variants (runs 4–6, same machine, model and Chrome). All 30 runs passed. The totals moved within run-to-run
noise, so the tables above stand:

| 5 content tasks | Before | After |
|---|---|---|
| With WebMCP, Playwright MCP | 45 turns, 104 s, $0.482 | 49 turns, 114 s, $0.465 |
| With WebMCP, Chrome DevTools MCP | 45 turns, 83 s, $0.256 | 44 turns, 95 s, $0.267 |

The trims matter for agents that cut long results, such as Google's WebMCP extension at 8,000 characters, rather than
for Claude Code, which saw the results whole before and after.

## Flakiness: six CMS tests, 25 runs each per variant (16-12-2026)

Does getting to the step under test with WebMCP make a flaky scripted test steadier? Six tests from the CMS acceptance
suite (Umbraco-CMS at `5750f535db4`), each one the CMS team has had to fix for flakiness since mid-2025, adapted in
`tests/flaky/flaky.spec.ts`. Each runs two ways, differing only before the step under test: `ui` clicks there as the
CMS test does, `hybrid` opens the screen or modal with a tool (`umbraco_run_entity_action`,
`umbraco_select_picker_item`, `umbraco_open_new_document`), and the step itself is clicked in both. Every test ran 25
times per variant at normal speed, then 25 times with the page's CPU slowed 6× through the DevTools protocol
(`FLAKY_CPU_THROTTLE=6`) to stand in for a busy CI agent. No retries. Same machine and test site, Google Chrome
159.0.8154.59; `node flaky-summary.mjs results/flaky-normal.json results/flaky-throttle6.json` rebuilds the table.

| Test | Normal: `ui` | Normal: `hybrid` | 6× CPU: `ui` | 6× CPU: `hybrid` |
|---|---|---|---|---|
| Rename a data type folder | 0 of 25 failed | 0 of 25 | **25 of 25** | 0 of 25 |
| Move a data type to a folder | 0 of 25 | 0 of 25 | **25 of 25** | 0 of 25 |
| Trash content that has a reference | 0 of 25 | 0 of 25 | 3 of 25 | 7 of 25 |
| Sort children by dragging | 1 of 25 | 0 of 25 | 6 of 25 | 8 of 25 |
| Sort children by name | 0 of 25 | 0 of 25 | 9 of 25 | 7 of 25 |
| Create content with a media picker (control) | 0 of 25 | 0 of 25 | 6 of 25 | 1 of 25 |
| **All six** | **1 of 150** | **0 of 150** | **74 of 150** | **23 of 150** |

Median test time at normal speed was 4.1–5.3 s clicking and 4.0–5.2 s with the tools; the tools saved about a second
on the two data type tests and nothing on the rest.

- **At normal speed none of these tests is flaky any more.** One failure in 300 runs: a clicked drag in "sort children
  by dragging" that left the order unchanged. The CMS team's fixes have held on this machine.
- **97 of the 98 failures were in getting to the step, not in the step under test,** in both variants. Load shows up
  in navigation, not where the tests look.
- **Where clicking hits a fixed limit, the tools remove it.** With the CPU slowed, the Data Types tree's root caret
  never appeared within the helper's 5 s (`openCaretButtonForName`), so clicking failed all 50 runs of the two data
  type tests. The tools don't need the tree, and all 50 passed.
- **Elsewhere the tools traded one race for another.** The clicking failures in the content tests were tree items or
  the Create action not appearing within 5–10 s. Across those four tests the tools runs failed as often (23 against 24 in
  100 runs), 22 of them for a reason in this package: `umbraco_run_entity_action` stops collecting a document's actions once they have been
  quiet for 200 ms (`waitForQuiet`, `src/utils.ts:47`). Slowed down, the permission checks take longer than that, so the
  tool reported `"Trash" is not available for this entity. Available: Reload children.` The one `hybrid` failure in the
  control was the tools not yet registered when the test called `umbraco_open_new_document`.
- **The control behaved like the rest:** its failures were also in getting there, so it doesn't separate product
  timing from navigation as intended.

### After fixing `umbraco_run_entity_action` (16-12-2026)

#46 made `umbraco_run_entity_action` and `umbraco_run_create_option` wait for every action's conditions to answer
(the extensions initializer's `asSettledPromise()`, up to 10 s) in place of a 200 ms quiet spell. The throttled phase
ran again with it, both variants, same machine and site (`results/flaky-throttle6-fixed.json`):

| Test, 6× CPU | `ui` | `hybrid` before the fix | `hybrid` after |
|---|---|---|---|
| Rename a data type folder | 25 of 25 failed | 0 of 25 | 0 of 25 |
| Move a data type to a folder | 25 of 25 | 0 of 25 | 0 of 25 |
| Trash content that has a reference | 3 of 25 | 7 of 25 | 1 of 25 |
| Sort children by dragging | 3 of 25 | 8 of 25 | 1 of 25 |
| Sort children by name | 4 of 25 | 7 of 25 | 1 of 25 |
| Create content with a media picker (control) | 4 of 25 | 1 of 25 | 1 of 25 |
| **All six** | **64 of 150** | **23 of 150** | **4 of 150** |

- **The "not available" failures are gone:** none of the 150 `hybrid` runs reported a missing action.
- **What's left is the tools not being there yet.** Three of the four `hybrid` failures were the backoffice not having
  registered its tools within the test's 60 s; the fourth timed out in `beforeEach`, before any tool was called. Two
  came in a stall around 13:22 that slowed both variants.
- **The fix cost 10 s a call on documents, now fixed too.** The `hybrid` document tests took 30–32 s (median) against
  18–20 s before. Two document actions, Delete and Restore, wait for whether their entity is trashed, which a tree item
  provides and the tools' hidden host didn't, so they never answered and every call waited out the 10 s. Listing a
  document's actions took 10.2 s even at normal speed. #47 provides that context: the same listing takes
  77–168 ms, and 9 throttled runs of the three document tests had medians of 18–23 s. That check is too small to give
  a failure rate; one of the nine failed because the tools hadn't registered.

**Verdict:** using the tools to get to the step makes a scripted test steadier where they skip the slow part of the
UI, as with the Data Types tree, and, once they wait on the backoffice's own signals rather than fixed windows, they
fail far less than clicking under load: 4 of 150 against 64 of 150. Their remaining weak spot is starting up: a test
that calls a tool waits for the backoffice to register it, which under heavy load can take longer than the test allows.
None of this shows at normal speed, where neither variant is flaky.

Caveats: one fast machine with throttled CPU is not a loaded Windows CI agent; the two throttled phases ran hours
apart, so compare variants within a phase; the throttle slows the page, not the
server; 25 runs per cell can't tell 3 failures from 7 with confidence, but can tell 0 from 25. The trash test's
reference check uses the CMS repo's own locators, because the published 19.0.0 test helpers predate Umbraco 19's
references modal, and the media picker test falls back to this site's "Media Picker" data type.
