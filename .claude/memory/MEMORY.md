# Memory index

One line per file in this folder, newest relevant first. See `README.md` for the format.
- [block-layout-keys](block-layout-keys.md) — a keyless block layout entry gets its content key, nested ones too; the empty GUID counts as no key
- [release-line-test-sites](release-line-test-sites.md) — each line's test site runs its own major and SQLite file; v17/dev runs 17.7.0, so check 17.0.0 locally
- [benchmark-verdict](benchmark-verdict.md) — with vs without WebMCP: small on content flows; big on the Forms designer with a product toolset; the client decides much of the cost
- [production-gating](production-gating.md) — Copilot bridge may load in production (own opt-in); WebMCP stays dev-only
