---
name: release-line-test-sites
description: Each release line's test site runs its own Umbraco major on its own SQLite file; v17/dev deliberately runs the 17.0.0 floor
type: decision
---

`main` runs Umbraco and Forms 19.0.0 on `Umbraco19.sqlite.db`, `v18/dev` runs 18.2.1 on `Umbraco.sqlite.db`, and
`v17/dev` runs 17.0.0 (the line's floor) on `Umbraco17.sqlite.db`. Each line's benchmarks pin the test helpers for
its major (19.0.0, 18.2.1, and 17.3.5, the oldest 17 release of `@umbraco-cms/acceptance-test-helpers`).

**Why:** Umbraco upgrades a database irreversibly, so one file per line keeps branch switches safe. The 17.0.0 floor
caught bugs a recent 17 hides: the block tools missing on 17.0 to 17.4, `umbraco_open_entity` opening no workspace on
17.0 and 17.1, and a picker that clears its tree's selection on Forms 17.0. Decided by Rick on 10-12-2026, with the
move to one release line per CMS major.
**How to apply:** don't bump `v17/dev`'s test site to a newer 17 without asking. On 17.0.0 with SQLite, run the
benchmark one browser project at a time: the host stops when a background job's lock times out under load.
