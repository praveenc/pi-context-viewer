# Checkpoint

Read this first. Then read `docs/decisions.md`, and the parts of `docs/ledger-contract.md` and `docs/spec.md` that your task needs.

## State

- The foundations are in place: store, tailer, manifest, estimator, redaction, server, CLI and a page shell.
- The pi adapter is a stub (`src/core/adapter/stub.ts`), so the app lists no sessions.
- The ledger (`src/core/ledger`) does not exist yet.
- `fixtures/README.md` lists the fixtures. No fixture or golden file is written.
- AC-01 to AC-10 have checks. AC-11 to AC-20 come next (`docs/spec.md` section 8).
- Do not take a pass on trust. Run the gate:

```text
node scripts/verify.mjs --part static
node scripts/verify.mjs --part unit
npm run build
```

## Next step

Do these in order.

1. Write the fixtures and golden files from `fixtures/README.md` and the contract. One author writes them.
2. Write the pi adapter and the ledger reducer from the contract. Another author does this and does not read the golden files.
3. Write the views.

## Known gaps

- The built-in manifest has no `windowSizes`. A window size is known only from `contextPercent` or from a user manifest.
- The server calls `adapter.find` when it opens a session and again while it follows it. The `Adapter` interface has no cache, so the pi adapter must keep these calls cheap.
- There are no browser tests, no CI workflow and no `doctor` command (D-20).
- The estimate ratio is one default for all models. Nothing calibrates it per model.
- It is not confirmed whether `contextPercent` of the pi Kiro provider includes the output tokens. Rule 1 of contract section 7 depends on it.

## Lessons

- Two agents each implemented the contract from its text alone, and comparing their numbers found ambiguities that review missed. Do this again after a contract change: it has not been repeated since D-21 to D-28.
- Keep command output short.
- Delegate long reading, and keep only the conclusions.
