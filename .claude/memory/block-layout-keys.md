---
name: block-layout-keys
description: A Block Grid/List layout entry without a key gets its content key as its key, nested entries included; the empty GUID counts as no key
type: decision
---

The block tools identify a block by its layout entry's `key` (Umbraco 19). An entry without one, or with the empty
GUID `00000000-0000-0000-0000-000000000000`, gets its content key as its key, at every depth, never a new GUID
(`withLayoutKeys` and `hasLayoutKey` in `block-layout.ts`). Two entries left sharing a key (one Element placed twice
without layout keys) are refused as ambiguous, not guessed.

**Why:** Umbraco 19.0.0 does the same for new and top-level entries (server `EnsureLayoutItemKeys`, backoffice
`setLayouts`), so the key stays stable between reads; a new GUID would change every time the value is read before
it's saved. 19.0.0 stores keyless entries as the empty GUID and only fills in top-level ones on read, so nested area
entries keep it (a CMS bug, reproduced 10-12-2026, reported as umbraco/Umbraco-CMS#25058 on 11-12-2026). Confirmed by Rick
on 10-12-2026.
**How to apply:** keep this fallback when changing the block tools; drop the empty-GUID handling only once the CMS
fills in nested keys (watch umbraco/Umbraco-CMS#25058) and the line's floor includes that fix.
