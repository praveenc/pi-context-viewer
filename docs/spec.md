# pi-context-viewer: specification

`docs/ledger-contract.md` is part of this spec and wins where the two disagree. `docs/decisions.md` has the reasons.

## 1. Purpose

Show, request by request, what fills the context window of a pi coding agent session and what each part costs. The first user is an engineer who asks why a session starts with a full window, what makes it grow, and which part to remove.

## 2. Scope

In scope for version 1:

- pi session files (format version 2 and 3) on the same host, live and finished. Checked with pi 1.12.0.
- The active branch of a session: prompt sections, tools, skills, context files, extension messages, conversation, tool calls and results, compactions and context edits.
- Tokens, window size and cost per request, with the provenance of each number.
- Tools that a code mode script called.
- Child sessions: session files in the folder of another session.
- The cause of each failed call, and the requests that only recover from one (wasted requests).
- `pcv report`: the same findings as JSON, for an agent that reviews a run.
- A pi skill in the pcv package that runs `pcv report` on the current session and proposes changes.

Out of scope for version 1:

- A live feed from a pi extension (D-02). A branch picker (D-05). Known sub-agent extensions, and links from a tool call to its run (D-08).
- Changing a session or any file of pi. Network calls. Metrics over many hosts. Search in block content.

## 3. Constraints

- C-1: pcv reads only `.jsonl` files below `<pi-home>/sessions`. It never opens another file of pi: `auth.json`, `mcp-auth.json`, settings and model caches can hold credentials.
- C-2: It never writes below `~/.pi` or `~/.kiro`.
- C-3: It contacts no network host. The server binds to 127.0.0.1, with no option to change that. For remote use, forward the port over SSH.
- C-4: Session content stays in memory. No cache, export or log line holds content. Content leaves the server or `pcv report` only after redaction. See D-54.
- C-5: TypeScript strict, the Node versions of `package.json`, React 19, Vite. No runtime dependency. `src/core` and `src/server` use the Node standard library only.
- C-6: Only `src/core/adapter` knows the field names of a pi session file. Something unknown is counted and shown, and never stops the view.

## 4. Terms

| Term | Meaning |
|---|---|
| Entry | One line of a session file. Entries form a tree through `id` and `parentId` |
| Active path | The entries from the root to the last entry in the file |
| Request | One reply of the model on the active path that did not fail. It carries the token totals of its prompt |
| Turn | A user message and all that follows until the next one. pi's docs call this a "user-message span", and use "turn" for one reply |
| Window | The context window of the model that answered a request |
| Block | One unit in the window: a prompt section, a tool declaration, a message item, a tool result |
| Gap | Tokens that the provider reported and pcv cannot assign to a block. Shown as "Not explained by the session file" |
| Waiting | A block that the last request did not carry and the next request will carry |
| Harness part | One of ten groups that the page colors and filters by |
| Child session | A session file in the folder of another session |
| Provenance | `reported`: the provider returned it. `derived`: exact arithmetic on recorded values. `estimated`: the rest |
| Cause | The kind of a failed call: `race`, `schema`, `dependency`, `exit-output` or `other` (contract section 10) |
| Sibling race | A read of a path that another call of the same reply writes. pi runs those calls at the same time, so the read can fail |
| Wasted request | A request whose calls only repeat calls that failed in the request before it (contract section 6) |
| Finding | One fact of `pcv report`: a wasted request, a failed call with its cause, a large block, a file read more than once |

Harness parts: System prompt, Tool schemas, Skills, Context files, Files, Conversation, Tool calls, Tool output, Extensions, Other.

## 5. Manifest

Block types are data. A built-in manifest ships with pcv. A user manifest at `~/.config/pi-context-viewer/block-types.json` merges over it by `id`. An invalid one is rejected with a reason, and the built-in one stays active.

| Key | Meaning |
|---|---|
| `schema` | 1 |
| `types` | `id`, `group`, `aspect` (harness part), `label`, `icon`, `color`, `match`, `description` |
| `windowSizes` | Tokens per `<provider>/<model>` or `<model>`. Merged by key. The built-in sizes come from the model catalog of pi. A `<provider>/<model>` key wins over a `<model>` key |
| `lastCopyOnly` | Extension message types of which only the last copy counts. A user list replaces the built-in one |

## 6. Requirements

| Id | Requirement |
|---|---|
| FR-1 | List the sessions, the last started first, with title, model, folder, state, context and cost. Children are under their parent |
| FR-2 | Follow a session live, with no reload |
| FR-3 | Show the headline of the last request, what waits for the next one, and the gap |
| FR-4 | Show each block with its part, type, status, tokens, share of the window and state |
| FR-5 | Show the window over the requests, with marks for compactions, edits, model changes and failed calls |
| FR-6 | Show each turn with its requests, tools, nested calls and cost |
| FR-7 | Open a block and read its content, redacted. Reveal is one action for one block and is not stored |
| FR-8 | Show the provenance of each number. An estimate starts with "~" |
| FR-9 | Say "not recorded" for data that the file does not have. Never show 0 for it |
| FR-10 | Show the number of other branches and their cost |
| FR-11 | Show the cause of each failed call. For a race, name the call that wrote the file |
| FR-12 | Show the number, the tokens and the share of the wasted requests in the headline, and mark them on the chart |
| FR-13 | Print the findings of one session, or of the sessions of a period, as JSON, redacted as the page is |

## 7. Interfaces

### 7.1 Command line

```text
pcv [serve] [--port 4681] [--pi-home ~/.pi/agent] [--session <id>] [--open]
pcv report <session-id> --json [--pi-home ~/.pi/agent] [--top 10]
pcv report --since <duration> --json [--pi-home ~/.pi/agent] [--top 10]
pcv --help | --version
```

**`pcv report`**. It reads the store, prints one JSON document to stdout and exits. It starts no server, keeps no state and writes no file.

- `--json` is required, so a later text format does not change the meaning of the command. Without it, the exit code is 2.
- `<session-id>` is matched against the listing, as on the HTTP route. An unknown id gives exit code 3 and a reason on stderr.
- `--since <duration>` takes `<n>m`, `<n>h`, `<n>d` or `<n>w`. It takes the sessions whose `lastActivity` is in that period. Children count as sessions of their own.
- `--top` sets the length of each list. The default is 10. The maximum is 100.
- Every string that comes from a session goes through `src/core/redact`, as the page gets it. The report never has the content of a block: only titles, targets, reasons, causes, numbers and block ids.
- The report has `schema: 1`. A field that is added does not change it. A field that is renamed or removed raises it.

One session:

```json
{
  "schema": 1, "pcv": "0.3.0", "session": { "id": "", "title": "", "workspace": "", "model": "", "requests": 0, "usedTokens": 0, "cost": 0, "costProvenance": "estimated" },
  "wasted": { "requests": 0, "tokens": 0, "share": null, "cost": 0, "list": [{ "request": 0, "turn": 0, "tokens": 0, "repeats": ["<block id>"] }] },
  "failedCalls": { "total": 0, "byCause": { "race": 0 }, "list": [{ "block": "", "request": 0, "turn": 0, "tool": "", "target": "", "reason": "", "cause": "race", "raceWith": { "block": "", "tool": "" }, "next": { "same": true } }] },
  "largestBlocks": [{ "block": "", "type": "", "part": "", "title": "", "tokens": 0, "state": "in", "firstRequest": 0 }],
  "repeatedReads": [{ "path": "", "reads": 0, "tokens": 0, "blocks": [""] }],
  "diagnostics": { "malformedLines": 0 }
}
```

- Each list has at most `--top` items. `wasted.list` and `largestBlocks` are sorted by tokens, largest first. `failedCalls.list` is in the order of the session, and `total` and `byCause` count all failed calls.
- Tokens and shares are rounded to 2 decimals, costs to 6.
- `largestBlocks`: the blocks of the last request with the most tokens, the gap included.
- `repeatedReads`: successful `read` calls on the active path, grouped by the `path` argument as it was written. Only groups with two or more calls. `tokens` is the sum of the raw estimate of their results. Sorted by `tokens`, largest first.

A period:

```json
{
  "schema": 1, "pcv": "0.3.0", "since": "7d", "sessions": 0, "requests": 0,
  "wasted": { "requests": 0, "tokens": 0, "share": null, "sessions": 0 },
  "failedCalls": { "total": 0, "byCause": {}, "byTool": {}, "raceWriters": {} },
  "topSessions": [{ "id": "", "title": "", "wastedTokens": 0, "failedCalls": 0 }],
  "repeatedReads": [{ "path": "", "sessions": 0, "reads": 0 }]
}
```

- A forked session repeats the entries of its parent with the same ids and timestamps. A period counts each entry once: an entry counts in the first session in path order that has an entry with its id and timestamp. This holds for requests, failed calls and tokens. Cost is not summed over sessions (contract section 11).
- `topSessions` is sorted by `wastedTokens`, then by `failedCalls`.

### 7.2 HTTP

| Route | Response |
|---|---|
| `GET /healthz` | `{ok: true}` |
| `GET /api/sessions` | The session headers |
| `GET /api/sessions/:id/stream` | Server-sent events: `progress`, one `snapshot`, then `delta`, and `heartbeat` every 500 ms. `failed` gives the reason when the file cannot be read; the server tries again every 5 s. Resumes with `Last-Event-ID` |
| `GET /api/sessions/:id/blocks/:blockId` | The content of a block, redacted. `?reveal=1` gives the original and needs the header `X-PCV-Reveal: 1` on a same-origin request |
| `GET /api/manifest` | The merged manifest, its version, and the reason when the user manifest is rejected |

Session ids are matched against the listing and block ids against the ledger. No value of a request becomes a path.

### 7.3 Modules

```text
src/core/store      the confined file port
src/core/tail       byte-offset tailer and line framing
src/core/adapter    pi lines to neutral entries, session listing, block content
src/core/ledger     entries to blocks, requests, turns, cost, causes, wasted requests
src/core/report     a session view to the findings of a report, and the sum of a period
src/core/manifest   load, validate, merge, match
src/core/tokens     the TokenEstimator interface and the default estimator
src/core/redact     detection and masking of secrets
src/server          HTTP, stream, delta, guards, static files
src/web             the page
src/cli             arguments
```

`src/core` imports neither `src/server` nor `src/web`.

## 8. Acceptance criteria

Each has one machine check, with the id in the name of the test.

| Id | Criterion | Check |
|---|---|---|
| AC-01 | Type check, lint and the module boundaries pass | Static |
| AC-02 | The tailer gives the same lines for every chunking of the same bytes | Property |
| AC-03 | A truncated or replaced file resets the tailer, with no crash and no duplicate | Unit |
| AC-04 | Secrets are masked by default, and reveal gives the original | Unit |
| AC-05 | The server refuses a foreign `Host`, a cross-site request and a traversal, and binds only 127.0.0.1 | Integration |
| AC-06 | A run changes no byte and no mtime in the store, and writes no file with session content | Integration |
| AC-07 | A user manifest adds a block type, and a bad one is rejected with a reason | Unit |
| AC-08 | A stub estimator changes token values and no UI code | Unit |
| AC-09 | A snapshot plus its deltas equals a fresh snapshot, with heartbeat and resume | Integration |
| AC-10 | Only `.jsonl` files below `sessions/` can be opened, also through a link | Unit |
| AC-11 | The active path, compactions, edits, failed replies and last copies match the golden files | Golden |
| AC-12 | Items, skills, files, prompt sections and tools match the golden files | Golden |
| AC-13 | Totals, window sizes, provenance, scaling and the gap match the golden files | Golden |
| AC-14 | For generated sessions, the blocks of each request add up to its total within 1 token, and no size is negative | Property |
| AC-15 | For generated sessions, appending line by line equals a fresh load, also when the leaf moves to another branch | Property |
| AC-16 | Turns, tool status, nested calls and cost match the golden files | Golden |
| AC-17 | A child session is listed under its parent and changes no number of the parent | Unit |
| AC-18 | Liveness follows the last message and the age of the file | Unit |
| AC-19 | A malformed line, an unknown type and a missing field are counted and shown | Golden |
| AC-20 | The page shows the headline, waiting blocks, the gap and "not recorded" for the fixture sessions | End-to-end |
| AC-21 | The cause of each failed call and the writer of each race match the golden files | Golden |
| AC-22 | The list of failed calls shows the cause of each call, and names the writer of a race | End-to-end |
| AC-23 | Wasted requests, their tokens, share and cost match the golden files | Golden |
| AC-24 | The headline shows the wasted requests and their tokens, and the chart marks them | End-to-end |
| AC-25 | When a request is on show, the table can list only the blocks that it added, largest first | End-to-end |
| AC-26 | `pcv report` prints the findings of a fixture session and of a period as JSON, with no secret of the fixture, and exits 0 | Integration |
| AC-27 | A report of a period counts an entry that a fork repeats once | Integration |

### 8.1 Planned

Each criterion moves to the table above with the pull request that adds its check.

| Id | Criterion | Check |
|---|---|---|
| `AC-28` | The self-review skill has `disable-model-invocation: true` and calls only `pcv report` | Static |
