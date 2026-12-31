---
paths:
  - "src/web/**/*"
---

# Web UI

- Show session content as React text. Never use `dangerouslySetInnerHTML`.
- No remote fonts, scripts or images.
- `src/web` may import types and pure helpers from `src/core`. It never imports `src/server`, `src/cli` or `node:` modules.
- Do not fetch block content until the user opens the item.
- A status, a mark or a block type needs a shape, an icon or a label. Color alone is not enough.
- Every control works from the keyboard and has a visible focus ring. The page never scrolls sideways.
- Say "not recorded" for missing data. Never show 0 for it.
- Wrap `localStorage` in try/catch. Store display preferences only.
