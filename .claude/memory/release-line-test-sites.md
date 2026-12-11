---
name: release-line-test-sites
description: Each release line's test site runs its own Umbraco major on its own SQLite file; v17/dev runs 17.7.0, above its 17.0.0 floor, so CI passes
type: decision
---

`main` runs Umbraco and Forms 19.0.0 on `Umbraco19.sqlite.db`, `v18/dev` runs 18.2.1 on `Umbraco.sqlite.db`, and
`v17/dev` runs Umbraco 17.7.0 with Forms 17.7.2 on `Umbraco17.sqlite.db`, above the package's 17.0.0 floor. Each
line's benchmarks pin the test helpers for its major (19.0.0, 18.2.1, and 17.3.5 on `v17/dev`).

**Why:** Umbraco upgrades a database irreversibly, so one file per line keeps branch switches safe. `v17/dev` ran the
17.0.0 floor at first (decided 10-12-2026), and it caught bugs a recent 17 hides: the block tools missing on 17.0 to
17.4, `umbraco_open_entity` opening no workspace on 17.0 and 17.1, and a picker that clears its tree's selection on
Forms 17.0. But on 17.0.0 with SQLite, the CI e2e job failed two runs in three: a background job's lock timed out
("database table is locked") and the site stopped answering. Rick moved the test site to 17.7.0 on 11-12-2026 (#39),
and Forms 17.7.2 also fixes Move to.
**How to apply:** CI no longer covers 17.0.0. When a change touches something that differed on early 17 releases
(the areas above), also run it locally on 17.0.0: set the test site's versions in `Directory.Packages.props` back to
17.0.0 and run one browser project at a time.
