# Checkpoint

Read this first. Then read `docs/decisions.md`, and the parts of `docs/ledger-contract.md` and `docs/spec.md` that your task needs.

## State

- The foundations are in place: store, tailer, manifest, estimator, redaction, server, CLI and a page shell.
- The pi adapter lists and opens sessions. `src/core/adapter/pi-entries.ts` is the only file that knows the field names of pi.
- The ledger (`src/core/ledger`) makes the whole view again on each change. `window.ts` walks the active path once and keeps the running context.
- The page shows the headline, the chart over requests, the turns, the blocks and the inspector. Child sessions are below their parent.
- `fixtures/README.md` lists the fixtures. `tests/golden/golden.test.ts` compares the ledger with the golden files.
- AC-01 to AC-20 have checks. `tests/e2e` starts the built app on the fixture sessions in Chromium.
- Do not take a pass on trust. Run the gate:

```text
node scripts/verify.mjs --part static
node scripts/verify.mjs --part unit
npm run build
```

## Next step

1. Fill the built-in `windowSizes`. The owner must give the sizes or a source.
2. Give a cost its provenance, so that a cost from the provider has no "~".
3. Prepare the first release, `0.1.0`.

## Known gaps

- The built-in manifest has no `windowSizes`. A window size is known only from `contextPercent` or from a user manifest.
- The pi adapter reads a file again in full for the listing each time the file changes. For a large live session that is one full read at each refresh.
- `adapter.list` gets no manifest, so the listing shows no percentage for a size that only a user manifest gives. An open session shows it.
- There is no CI workflow and no `doctor` command (D-20).
- The chart loses the mark of an edit when a later compaction drops the block.
- The gap of an earlier request does not open in the inspector.
- `cacheRead` has no provenance, so an estimated count shows without "~".
- The estimate ratio is one default for all models. Nothing calibrates it per model.
- It is not confirmed whether `contextPercent` of the pi Kiro provider includes the output tokens. Rule 1 of contract section 7 depends on it.

- A cost has no provenance field, so `totalFromProvider` (contract section 11) shows nowhere.

## Lessons

- Two agents each implemented the contract from its text alone, and comparing their numbers found ambiguities that review missed. Do this again after a contract change: the golden files and the ledger have separate authors for this reason.
- Run the ledger over real sessions and print only counts. This found call ids that are used again (D-29), which the fixtures did not have.
- Keep command output short.
- Delegate long reading, and keep only the conclusions.
