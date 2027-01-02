# Changelog

This file lists the changes that a user of pcv can see. The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before 1.0.0, a minor version can break things.

## [Unreleased]

## [0.3.0] - 2027-01-02

### Added

- The list of failed calls has a Cause column: race, bad arguments, missing dependency, exit code or other. A race is a read of a file that another call of the same reply writes. The column names that call.
- The headline shows the wasted requests: the requests that only repeated calls that had failed, with their tokens and share. The chart marks each one.
- With a request on show, "Added in request N" lists only the blocks that the request added, largest first.
- `pcv report <session-id> --json` and `pcv report --since <duration> --json` print the findings as JSON: wasted requests, failed calls with their cause, the largest blocks and files read more than once. An agent can use them to review a run.
- The pcv package has a pi skill, `/skill:pcv-self-review`. It runs `pcv report` on the current session and proposes changes to AGENTS.md or to skills for you to approve. It changes no file. pi loads it only when you start it.

### Changed

- `npm ci` no longer builds pcv. Run `npm run build` after it, as the README says.
- An open session uses less processor time, above all with many sessions or a long one.

### Fixed

- The row "Not explained by the session file" of an earlier request opens its details, with the tokens, shares and explanation of that request. A link to it shows the request too.
- A session whose last entry has a time that is not a date opens. The page was blank before.
- The content of a block shows a JSON key with the name `__proto__`. It was left out before.
- One line with data that is nested too deep no longer stops the session list. The line counts as a problem in the session file.
- A second session header with no id counts as an extra header, and not as an entry without an id.
- The session list says "1 session", and not "1 sessions".
- The page says why it cannot read a session file, and tries again every 5 seconds. Before, it stayed on "Loading the session…" with no reason.
- A link to a block that is no longer in the session says so. Before, nothing opened.
- A session name with more than one line shows in full, on one line.
- A reply with an empty usage record shows its cost as not recorded, and not as $0.
- A session with no date that can be read shows "Start time unknown", and not a date in 1970.
- "Problems in the session file" says "could not read" for a line that is broken or nested too deep. Such a line can be valid JSON.
- The chart keeps the mark of an edit at its request when a later edit put the block back and a compaction followed.

### Security

- The page masks GitHub tokens, Slack tokens and API keys that start with `sk-` or `sk_`, also in plain text.
- `npm install` reports no vulnerabilities. Two moderate ones were in `minimatch`, which only the lint tools use. pcv itself has no runtime dependency, so it was not affected.

## [0.2.0] - 2027-01-01

### Added

- A click on a failed-call mark in the chart shows its request and opens the call. The failed count of a turn opens the first failed call of that turn. From the keyboard, choose the request in the chart and open the call from the facts below it.
- A "Failed calls" panel lists each failed call of the session with its turn, request, tool, target and reason. A row opens the call. A session with no failed call has no panel.
- The details of a failed call show its arguments, its result and the next tool call of the agent together. A label says if the agent made the same call again or a different call.
- A failed bash call that printed something has the label "exit N, has output", because its output can still be useful. Its status stays "failed".

### Fixed

- A cache read count that the provider estimated shows with "~".
- The session list shows a context percentage for a window size that only your own manifest gives. It follows a change of that file without a restart.
- "Why it failed" of a bash call shows how the command ended, for example its exit code, and not the first line of its output.
- The chart keeps the mark of an edit when a later compaction drops the edited block. An edit of only a failed call has a mark too.

## [0.1.1] - 2027-01-01

### Fixed

- The README and `package.json` name the Node versions that `npm ci` accepts: 22.22.2 or later in the 22 line, 24.15 or later in the 24 line, and 26 or later. They said 22.12, which fails.

## [0.1.0] - 2026-12-31

### Added

- The `pcv` command starts a local, read-only web app on `127.0.0.1`, port 4681. Options: `--port`, `--pi-home`, `--session` and `--open`.
- A session browser that lists your pi sessions with title, model, folder, state, context and cost. Child sessions are under their parent.
- A session page: the context used, what waits for the next request, the tokens that the file does not explain, the cost, and other branches.
- A chart of the context over the requests, with marks for compactions, edits, model changes and failed calls.
- A list of turns with their requests, tool results, nested calls and cost.
- A table of every block in the context, and a panel that shows the content of one block. Secrets are masked until you reveal them.
- The size of the context window for the models that pi knows, so that a session shows the share of the window in use.
- A live data stream that keeps the page current while a session file grows.
- Redaction of secrets in the text that the page shows.
- A manifest for extension data, such as window sizes and messages where only the last copy counts.
- A cost that the provider reported shows without "~". Only a cost that pi estimates from list prices has it.

### Security

- The server listens on `127.0.0.1` only and rejects requests with an unknown host name.
- The app reads only `.jsonl` files in the pi sessions folder, and never writes there.

[Unreleased]: https://github.com/praveenc/pi-context-viewer/compare/v0.3.0...main
[0.3.0]: https://github.com/praveenc/pi-context-viewer/releases/tag/v0.3.0
[0.2.0]: https://github.com/praveenc/pi-context-viewer/releases/tag/v0.2.0
[0.1.1]: https://github.com/praveenc/pi-context-viewer/releases/tag/v0.1.1
[0.1.0]: https://github.com/praveenc/pi-context-viewer/releases/tag/v0.1.0
