# Third-party code

## @earendil-works/pi-ai

`src/core/manifest/window-sizes.ts` holds the context windows from the model catalog of `@earendil-works/pi-ai` 1.12.0 (https://github.com/earendil-works/pi, author Mario Zechner, MIT License). `scripts/window-sizes.mjs` writes it. The MIT text is at the end of this file.

## kirocli-context-viewer

These files come from kirocli-context-viewer, commit a79a45d. JSON files and fonts cannot hold a header comment, so only this table names them.

| pcv file | Source file | Change |
|---|---|---|
| `.npmrc` | `.npmrc` | copied |
| `eslint.config.js` | `eslint.config.js` | adapted: rules for pcv; adapter rule added |
| `package-lock.json` | `package-lock.json` | adapted: the same entries removed |
| `package.json` | `package.json` | adapted: name, commands, no Playwright, axe or react-virtual |
| `scripts/criteria.json` | `scripts/criteria.json` | adapted: criteria of pcv |
| `scripts/verify.mjs` | `scripts/verify.mjs` | adapted: three parts, build and summary only |
| `playwright.config.ts` | `playwright.config.ts` | adapted: one project; installed Chromium only |
| `src/web/components/BlocksTable.tsx` | `src/web/components/BlocksTable.tsx` | adapted: parts above the table; state filter; a scroll container; no groups |
| `src/web/components/ContextChart.tsx` | `src/web/components/ContextChart.tsx` | adapted: tokens stacked by part, window size line, events of pi; no replay |
| `src/web/components/Headline.tsx` | `src/web/components/Figures.tsx` | adapted: figures of the last request, the gap, cost and branches |
| `src/web/components/Turns.tsx` | `src/web/components/Turns.tsx` | adapted: one table with the window, tools, nested calls and cost; no matrix |
| `src/web/lib/chart.ts` | `src/web/lib/chart.ts` | adapted: axis and columns only |
| `src/web/lib/moment.ts` | `src/web/lib/moment.tsx` | adapted: pure functions for the blocks of a request and the events |
| `src/web/lib/parts.ts` | `src/web/lib/parts.ts` | adapted: parts and texts of pcv; new colors |
| `tests/e2e/harness.ts` | `tests/e2e/harness.ts` | adapted: the built CLI over the pi fixtures |
| `src/cli/pcv.ts` | `src/cli/kcv.ts` | adapted: one command; pi home and port 4681 |
| `src/core/manifest/builtin.ts` | `src/core/manifest/builtin.ts` | adapted: neutral types and texts only |
| `src/core/manifest/index.ts` | `src/core/manifest/index.ts` | adapted: no category; `aspect` is required |
| `src/core/manifest/watch.ts` | `src/core/manifest/watch.ts` | adapted: comment only |
| `src/core/redact/index.ts` | `src/core/redact/index.ts` | adapted: two names no longer exported; comments |
| `src/core/store/fsport.ts` | `src/core/store/fsport.ts` | adapted: a factory with a path check, and `open` |
| `src/core/store/ids.ts` | `src/core/store/ids.ts` | adapted: one session id pattern |
| `src/core/tail/framer.ts` | `src/core/tail/framer.ts` | copied |
| `src/core/tail/tailer.ts` | `src/core/tail/tailer.ts` | adapted: one class; opens through the confined store; stops cleanly when a reset stops it at the start |
| `src/core/tokens/index.ts` | `src/core/tokens/index.ts` | adapted: character ratio with one default; registry can remove an estimator |
| `src/core/types.ts` | `src/core/types.ts` | adapted: new block, usage, turn and session shapes; cost in USD; no harness-specific fields |
| `src/core/version.ts` | `src/core/version.ts` | adapted: comment only |
| `src/server/app.ts` | `src/server/app.ts` | adapted: takes an adapter; fewer routes |
| `src/server/content.ts` | `src/server/content.ts` | adapted: reads through the adapter and the confined store |
| `src/server/delta.ts` | `src/server/delta.ts` | adapted: new shapes; moved or removed items ask for a snapshot |
| `src/server/guards.ts` | `src/server/guards.ts` | adapted: header name |
| `src/server/registry.ts` | `src/server/registry.ts` | adapted: works on the adapter interface; confined file access; snapshot when a delta cannot express a change |
| `src/server/serve.ts` | `src/server/serve.ts` | adapted: takes an adapter |
| `src/server/static.ts` | `src/server/static.ts` | adapted: small changes for pcv |
| `src/web/App.tsx` | `src/web/App.tsx` | adapted: views of pcv; no replay or sub-agent view |
| `src/web/components/Footer.tsx` | `src/web/components/Footer.tsx` | adapted: name and text |
| `src/web/components/Icon.tsx` | `src/web/components/Icon.tsx` | adapted: fewer icons |
| `src/web/components/ModelIcon.tsx` | `src/web/components/ModelIcon.tsx` | copied |
| `src/web/components/SessionBrowser.tsx` | `src/web/components/SessionBrowser.tsx` | adapted: provider, thinking level, context and cost columns |
| `src/web/components/Tooltip.tsx` | `src/web/components/Tooltip.tsx` | copied |
| `src/web/components/TopBar.tsx` | `src/web/components/TopBar.tsx` | adapted: new header fields; no ledger controls |
| `src/web/components/common.tsx` | `src/web/components/common.tsx` | adapted: marks, status and numbers of pcv |
| `src/web/components/sessions.css` | `src/web/components/sessions.css` | adapted: rules in use only |
| `src/web/components/Content.tsx` | `src/web/components/Content.tsx` | adapted: pi blocks; reveal in component state; no spill files |
| `src/web/components/Inspector.tsx` | `src/web/components/Inspector.tsx` | adapted: one block; no breadcrumbs, turns or sub-agents |
| `src/web/components/InspectorBlock.tsx` | `src/web/components/InspectorBlock.tsx` | adapted: states, spans, nested calls and pi meta |
| `src/web/components/JsonView.tsx` | `src/web/components/JsonView.tsx` | adapted: long strings are cut |
| `src/web/components/LongText.tsx` | `src/web/components/LongText.tsx` | adapted: cuts by characters; no heaviest part |
| `src/web/components/Markdown.tsx` | `src/web/components/Markdown.tsx` | adapted: comment only |
| `src/web/components/inspector.css` | `src/web/components/inspector.css` | adapted: rules of the inspector from `src/web/styles.css` |
| `src/web/env.d.ts` | `src/web/env.d.ts` | copied |
| `src/web/fonts/Inter-LICENSE.txt` | `src/web/fonts/Inter-LICENSE.txt` | copied |
| `src/web/fonts/InterVariable.woff2` | `src/web/fonts/InterVariable.woff2` | copied |
| `src/web/fonts/JetBrainsMono-LICENSE.txt` | `src/web/fonts/JetBrainsMono-LICENSE.txt` | copied |
| `src/web/fonts/JetBrainsMono.ttf` | `src/web/fonts/JetBrainsMono.ttf` | copied |
| `src/web/index.html` | `src/web/index.html` | adapted: name |
| `src/web/lib/api.ts` | `src/web/lib/api.ts` | adapted: new stream events; fewer requests |
| `src/web/lib/format.ts` | `src/web/lib/format.ts` | adapted: cost in USD; fewer functions |
| `src/web/lib/nav.ts` | `src/web/lib/nav.ts` | adapted: session and block address only |
| `src/web/lib/sessions.ts` | `src/web/lib/sessions.ts` | adapted: new facets and sort keys |
| `src/web/lib/store.ts` | `src/web/lib/store.ts` | adapted: state of pcv |
| `src/web/main.tsx` | `src/web/main.tsx` | copied |
| `src/web/styles.css` | `src/web/styles.css` | adapted: rules in use only |
| `src/web/tsconfig.json` | `src/web/tsconfig.json` | copied |
| `tests/helpers/http.ts` | `tests/helpers/http.ts` | adapted: starts the server with a test adapter |
| `tests/helpers/store.ts` | `tests/helpers/live-writer.ts` | adapted: temporary folders and `sleep`; the rest is new |
| `tests/integration/audit.test.ts` | `tests/integration/audit.test.ts` | adapted: test adapter in its own process; folders checked too |
| `tests/integration/cli.test.ts` | `tests/integration/cli.test.ts` | adapted: options of pcv |
| `tests/integration/exposure.test.ts` | `tests/integration/exposure.test.ts` | adapted: code and root configuration only; no evidence file |
| `tests/integration/server.test.ts` | `tests/integration/{server,heartbeat,reset,block-reads}.test.ts` | adapted: one file on a test adapter; new cases |
| `tests/property/tailer.property.test.ts` | `tests/property/tailer.property.test.ts` | adapted: AC ids |
| `tests/static/boundaries.test.ts` | `tests/static/boundaries.test.ts` | adapted: AC ids; adapter boundary added |
| `tests/static/criteria.test.ts` | `tests/static/repo-config.test.ts` | adapted: the criteria check only |
| `tests/static/single-definitions.test.ts` | `tests/static/single-definitions.test.ts` | adapted: definitions of pcv |
| `tests/static/unused-css.test.ts` | `tests/static/unused-css.test.ts` | adapted: AC ids |
| `tests/static/unused-exports.test.ts` | `tests/static/unused-exports.test.ts` | adapted: AC ids; entry files |
| `tests/unit/estimator.test.ts` | `tests/unit/manifest.test.ts` | adapted: the estimator cases, on a test adapter |
| `tests/unit/format.test.ts` | `tests/unit/format.test.ts` | adapted: functions of pcv |
| `tests/unit/manifest.test.ts` | `tests/unit/manifest.test.ts` | adapted: new manifest shape |
| `tests/unit/redact.test.ts` | `tests/unit/redact.test.ts` | adapted: invented secrets from a helper |
| `tests/unit/sessions.test.ts` | `tests/unit/sessions.test.ts` | adapted: new header fields |
| `tests/unit/stream-queue.test.ts` | `tests/unit/stream-queue.test.ts` | adapted: new event data |
| `tests/unit/tailer.test.ts` | `tests/unit/tailer.test.ts` | adapted: AC ids; start and stop case added |
| `tsconfig.build.json` | `tsconfig.build.json` | copied |
| `tsconfig.json` | `tsconfig.json` | adapted: included folders |
| `vite.config.ts` | `vite.config.ts` | copied |
| `vitest.config.ts` | `vitest.config.ts` | adapted: test projects of pcv |

### Licence

```text
MIT License

Copyright (c) 2026 Praveen Chamarthi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Fonts

Inter and JetBrains Mono keep their own licences: `src/web/fonts/Inter-LICENSE.txt` and `src/web/fonts/JetBrainsMono-LICENSE.txt`.
