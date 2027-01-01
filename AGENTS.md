# Pi context viewer: agent instructions

pcv is a local, read-only web app that shows what fills the context window of a pi coding agent session, request by request, and what each part costs. TypeScript, Node 22, React 19, Vite. No runtime dependencies. It started from the neutral parts of KCV (`THIRD_PARTY.md`).

## Start

- Read `docs/checkpoint.md`: the current state and the next step. If `context/implementation-notes.md` exists, read it too.
- Do not read long docs whole. Find the heading with `grep -n`, then read that part:
  - `docs/ledger-contract.md`: how entries become blocks, tokens and cost. It wins over the spec.
  - `docs/spec.md`: scope, constraints, routes, acceptance criteria (AC-nn).
  - `docs/decisions.md`: why things are as they are, one line per decision (D-nn).

## Hard limits

- Never write below `~/.pi` or `~/.kiro`. Never contact a network host. The server binds to 127.0.0.1 only.
- Read pi session files only: the `.jsonl` files below `~/.pi/agent/sessions`. Never open `auth.json`, `mcp-auth.json`, settings or model caches: they can hold credentials. `.claude/settings.json` denies them.
- Never put session content in the repo, a fixture, a doc or a log. Fixtures are invented. When you look at the real store, print only types, field names, counts and sizes.
- Never commit local store counts or anything from `context/` or `evidence/`.
- Add no runtime dependency. `src/core` and `src/server` use the Node standard library only.
- Keep the copyright notice on files from KCV, and keep `THIRD_PARTY.md` current.

## Work

- Make the smallest change that does the job.
- Use the project skills in `.claude/skills`: `check`, `real-store-check`, `ship-pr`, `release`, `parallel-workers`. When you repeat a procedure that has no skill, add one there. Correct a skill when a step turns out wrong.
- Clean up before you report: remove each temp folder, log, screenshot and export that you or your workers made, stop each process that you started, and close each Rex session, window, tab, pane and block that you opened. Record the path or the id when you make it, and remove only those. Look first at anything that you are not sure you made, and ask before you remove it.
- `.pi/skills` is a link to `.claude/skills`, so pi and Claude Code use the same files. Edit them in `.claude/skills`, and raise `metadata.version` when you change a skill.
- Ask before you decide something that the docs do not settle, above all when two readings of the contract give different numbers.
- Record a new decision as the next D-nn line.
- The author of a golden file does not read the ledger code, and the author of the ledger does not read the golden files.

## Done

- These must exit 0: `node scripts/verify.mjs --part static`, `node scripts/verify.mjs --part unit`, `npm run build` and, when you change the page, the server or the adapter, `node scripts/verify.mjs --part e2e`.
- CI (`.github/workflows/ci.yml`) runs the same gates on each pull request. A pull request is ready when CI passes.
- For a quick loop: `npm run typecheck`, `npm run lint`, `npx vitest run <file>`.
- The browser tests use the locally installed Chromium and only invented sessions. They cannot judge the look: open the page when you change it.

## Git

- Never commit to `main`. Work on a branch named `feat/<name>`, `fix/<name>` or `refactor/<name>`. Changes reach `main` only through a pull request.
- Ask before you commit. Do not push unless the owner says so.
- Conventional Commits, imperative, subject up to 50 characters. No AI signature and no co-author line.

## Changelog and releases

- A change that a user can see adds a line under `[Unreleased]` in `CHANGELOG.md`, in the same pull request. Tests, refactors and internal docs need no line.
- Use the groups Added, Changed, Deprecated, Removed, Fixed and Security. Write what changes for the user, not how the code changed.
- To release, open a pull request that gives `[Unreleased]` a version and a date, adds a new empty `[Unreleased]`, and sets the same version in `package.json` and `package-lock.json`. After the merge, tag that commit on `main` as `vX.Y.Z`.
- Ask before you tag or publish a release.
