# Lint extension: design

Status: design only (D-57).
Do not build it until the owner replaces the part of D-02 that it conflicts with.

## Goal

Tell the user after a run when the run wasted requests, with no model call.
The notice does not enter the context, so it costs no tokens.

## How it works

1. pi loads the extension from the pcv package (`pi.extensions` in `package.json`).
2. The extension listens to `agent_settled`, not to `agent_end`.
   The pi docs say that pi can still retry, compact or take queued messages after `agent_end`.
   `agent_settled` fires once, when pi will not continue, and it can only notify.
3. It takes the header and the entries from `ctx.sessionManager.getHeader()` and `getEntries()`.
   They have the same shape as the lines of the session file.
   A new entry point of the adapter reads objects in place of bytes, so only `src/core/adapter` knows the field names (C-6).
4. It runs the ledger and reads the causes (contract section 10) and the wasted requests (contract section 6).
   It counts only the requests and calls after the last `agent_settled`.
5. It shows a notice only above a threshold:
   at least one `race`, or wasted requests with at least 10% of the `used` tokens of the run.
6. The notice holds only counts and the command to run, for example:
   `pcv: 2 reads failed because a call of the same reply wrote the file. 3 requests (~12k tokens) only repeated failed calls. Run: pcv report <id> --json`.
7. It calls `ctx.ui.notify(text, "warning")` only when `ctx.hasUI` is true.
   In the TUI this is a status line.
   pi writes no session entry for it, so no later request holds it.
   In print and JSON mode there is no UI, so nothing is shown.

## What it never does

- Call a model, append an entry, send a message or change a request.
- Open a file, write a file or contact a network host.
- Throw into pi. Each handler catches its own errors and stays silent.

## Cost

The ledger reads a session again in full: about 5 ms per MB (D-44).
It runs once per prompt, after the run, so the user does not wait for it.

## Conflicts

- D-02: "Version 1 reads session files only. A pi extension that reports the live context is out of scope."
  The extension runs pcv code in the pi process.
  It is not a live feed to the page, but it is pcv in pi.
- C-1: it reads no file, so it does not break the letter of C-1.
  It reads the entries that pi holds in memory, which C-1 does not cover.
  C-1 needs a second sentence for that.
- C-2: pcv writes nothing below `~/.pi`.
  The user installs the package with `pi install`, and pi writes the files.
- C-5: no runtime dependency is added.
  The extension gets the pi API as an argument, and imports only its types.

## Decision it needs

A line that replaces the part of D-02 about extensions:
"pcv ships an optional pi extension that runs the rules of the ledger in the pi process at `agent_settled`.
It reads the entries that pi holds in memory, writes nothing and shows only counts."
With it, C-1 gets: "The lint extension reads the entries that pi gives it, and no file."
