---
paths:
  - "src/core/**/*.ts"
  - "src/server/**/*.ts"
  - "src/cli/**/*.ts"
---

# Core, server and CLI

- Only `src/core/adapter` knows the field names of a pi session file. The server takes the adapter as an argument and never imports one.
- `src/core` never imports `src/server`, `src/web` or `src/cli`. `src/server` never imports `src/web` or `src/cli`.
- Open files only through the confined port. It allows `.jsonl` files below `sessions/` and nothing else.
- Something unknown or malformed is counted and never stops the view.
- Every number has a provenance: `reported`, `derived` or `estimated`. A sum has the weakest provenance of its parts.
- No request value becomes a file path. Match ids against the listing or the ledger.
- Redact the whole text first, then cut it. A cut secret can escape the patterns.
- `?reveal=1` needs the `X-PCV-Reveal: 1` header on a same-origin request.
- A new route goes in the table of `docs/spec.md` section 7.2.
- A new field on a snapshot also needs its delta in `src/server/delta.ts` and its merge in `src/web/lib/store.ts`.
- Name no extension in code. `lastCopyOnly` in the manifest is the one exception (D-07).
