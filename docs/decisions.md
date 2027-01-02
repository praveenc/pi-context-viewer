# Decisions

One line per decision, append-only. To replace one, add a new line that names the old one.

## Owner decisions (2026-12-31)

- D-01: pcv is its own project, not a second adapter in KCV. KCV shares out a percentage that Kiro reports. pi records token totals per request, so the ledgers differ at the core.
- D-02: Version 1 reads session files only. A pi extension that reports the live context is out of scope. "Reported" means a number that the model provider returned, so the system prompt is counted from the file and its tokens are estimated.
- D-03: Block tokens are estimates from characters. When they are below the reported total, a visible `unattributed` block has the gap. When they are above it, all shrink in proportion. Blocks are never stretched to fill a gap.
- D-04: The headline is the prompt size of the last request. Newer blocks are "waiting for the next request" and are outside the headline. It is lower than the number in pi's footer.
- D-05: The page shows the branch of the last entry in the file, as pi does on load. No branch picker in version 1. The page says how many other branches there are and what they cost.
- D-06: The window size comes from `P / contextPercent` when the provider derived the prompt size from a percentage, else from `windowSizes` in the manifest, else it is unknown. pcv never reads `models-store.json` or any other file outside `sessions/`.
- D-07: The manifest list `lastCopyOnly` names the extension messages of which only the last copy reaches the model. Built in: `kiro-steering`, `brazil-workspace`, `kiro-agent-context`. No other code names an extension.
- D-08: Generic rules only: pi has no sub-agents, and pcv knows no sub-agent extension. It uses what pi documents (`nestedCalls` of code mode, `usage` on tool results, `usage` entries). A session file in the folder of another session is its child session, with its own ledger, whichever extension wrote it.
- D-09: Ten harness parts. "Steering" of KCV becomes "Context files" (`AGENTS.md` and `CLAUDE.md`, pi's own term). "Sub-agents" becomes "Extensions" (all that an extension injects, Kiro steering included). The owner left the choice of names to the agent.
- D-10: Fresh git history. `THIRD_PARTY.md` lists each file from KCV at commit a79a45d, and each such file has the copyright notice.

## Contract decisions

- D-11: Block ids use the entry id and the item index, not a byte offset. pi can rewrite a whole file, and one line can hold several items.
- D-12: A later system message always replaces the earlier section or tool. pi does this for Bedrock and Google. For some Anthropic and OpenAI models pi keeps the old text as well, and the file does not say so.
- D-13: Provenance follows the numbers, not the provider name: a prompt size that equals `contextPercent` times a round window size is `derived`. The pi Kiro provider can also return real counts.
- D-14: Each user entry opens a turn, also one that the user sends while the agent works. The file does not mark the difference.
- D-15: A cost of 0 for a reply that used tokens is "not recorded", never $0.00. Session cost covers all branches, as pi counts it.
- D-16: Liveness is a guess from the last message and the file age (10 minutes), because pi writes no lock.
- D-17: An image counts as 1200 tokens, pi's own estimate. The default ratio is 2.6 characters per token, from KCV.

## Build decisions

- D-18: File access goes through a port that opens only `.jsonl` files whose real path is below `<pi-home>/sessions`. The same folder tree holds credentials.
- D-19: The default port is 4681, so pcv and KCV can run together.
- D-20: There is no `doctor` command, no browser test and no CI workflow yet. They come with the features that need them.

## Contract clarifications

- D-21: When an entry id repeats, the later line wins: its position, its `parentId` and its content. The cost of the replaced line still counts, outside the active path.
- D-22: Only the last edit of a target applies. The blocks of an earlier edit stay in the list, with the requests that held them. An edit of a failed reply makes no blocks, because pi never sends that reply.
- D-23: When the last request has no recorded prompt size, `usedTokens` is the estimate, `usageKnown` is false, and the percentage and `contextTokens` are `null`. A block that is `out` has 0 percent, also when the window size is not known.
- D-24: An image in an assistant reply is a `media` block of 1200 tokens (D-17), not an `unknown` block counted by its JSON.
- D-25: A cost sum is `null` when a cost is not recorded (D-15) and no other entry in the sum has tokens. A sum with no entries is 0.
- D-26: An assistant reply without `usage` has a cost that is not recorded: `null`, and the session total is partial. Zero would hide the missing data.
- D-27: Turn 0 is a row in the turn list when it holds an assistant entry, so the cost of requests before the first user message is in a turn.
- D-28: An edit that pi ignores does nothing here too: text for a bash run, a summary or a system message, or a target that is not on the path.
- D-29: A result belongs to the last call with its id before it, because providers use a call id again. This replaces "the first result wins" for every call with that id.
- D-30: Token and cache counts of a reply without `usage` are `null`, as its cost is (D-26).
- D-31: Rare shapes take the literal reading. A reply without `stopReason` is a request and ends its turn. A `null` edit of a system message removes its prompt blocks. An empty section text makes a block of 0 tokens. A missing version is not supported.
- D-32: A result of a call in a failed reply is a plain `tool.result`, also for a `SKILL.md`. Replacement blocks of an edited result have no nested calls. `totalTokens` counts when we decide if a cost is recorded (D-15).
- D-33: A session whose header id cannot be in a URL is listed as `session-<8 hex>`, with the hash of contract section 13. A title is at most 120 characters, the last one `…` when it is cut.
- D-34: Browser tests run in the full verify, with Playwright and axe as development packages. This replaces the part of D-20 about browser tests.
- D-35: The block table uses `@tanstack/react-virtual`, built into the page, because a session can have thousands of blocks. It is a development package, so pcv still has no runtime dependency.
- D-36: The built-in `windowSizes` come from the model catalog that the `@earendil-works/pi-ai` package ships, written by `scripts/window-sizes.mjs`. The app does not read the package. A model id with different sizes per provider has only `<provider>/<model>` keys, so an unlisted provider of such a model stays unknown.
- D-37: A cost has a provenance. A sum of costs is `estimated` when one part above 0 is, else `reported`. The page puts "~" before an estimated cost only.
- D-38: GitHub Actions runs the gates on each pull request and on `main`, on the lowest Node version of `package.json` and on a current one. It can only read the repo, and each action is fixed to a commit. This replaces the part of D-20 about CI.
- D-39: The reason of a failed `bash` call is the status line that pi adds at the end of the text, and not the first line, which is ordinary output. Other tools keep the first line, because they begin with the error.
- D-40: The next call after a failure is the first tool call after the failed result in the same turn, whatever its tool. It is "same call again" only when the tool and all arguments are equal, so a retry with a small change is a "different call".
- D-41: A failed `bash` call that printed something has the label "exit N, has output", because often only the last command of a chain returned a code other than 0. It is a hint and not a status: the file cannot say if the call did its work. The line `(no output)` of pi is not output.
- D-42: A block records the request where an edit took it out, apart from its `reason`. The reason says why the block is not in the next request, and the first rule that fits wins, so a later compaction hid the edit from the chart.
- D-43: The address names the gap of an earlier request `unattributed@<request>`, and the page shows that request when the link opens. `unattributed` stays the gap of the last request, so it moves on when a new request arrives. The page makes the block from the usage point, and the ledger says there if the prompt is recorded.
- D-44: The listing reads a changed file again in full. On generated sessions that takes about 5 ms per MB: 62 ms for 10 MB, 255 ms for 50 MB. The server does nothing else in that time. A read of only the new lines takes 7 ms and 30 ms, but it must keep the parsed entries of the file in memory, and they hold session text. Look at this again when sessions of 50 MB are usual. The first step is then to use the view of a session that is open.
- D-45: A session name with more than one line shows all its lines, joined by one space. The contract says "the trimmed name", and the cut to the first line lost text. The title of a prompt stays its first line.
- D-46: An open session gets its live state from its own file time and from the entries that are in memory. Before, each open session read the list of all sessions again every 5 s, and read its own changed file in full. The list still does that when the page asks for it (D-44). The parent of a session is set when the session opens.
- D-47: `npm ci` does not build. The build is a step of its own in the README and in CI, and `prepack` builds before a package is made.
- D-48: A line that is nested too deep to read counts as malformed. It can be valid JSON, so the page says "could not read" and not "not valid JSON". One line must not hide a session.
- D-49: An empty `usage` (`{}`) is the same as no `usage`: the cost is not recorded. A cost of 0 would say that the request was free. A `usage` with zeros that pi wrote still costs 0.

## Failure causes and the report (2027-01-02)

- D-50: A failed call has one cause, from rules on its result text and the arguments in the session file: `schema`, `race`, `dependency`, `exit-output`, then `other`. The first rule that fits wins. The rules live in `src/core/ledger` and use the Node standard library only. A cause is a hint and changes no status and no number, as D-41.
- D-51: A race matches the last part of the path, not the whole path. The writer is mostly a `bash` command with a relative path, a `cd` or a heredoc, so the whole path found less than half of the races in the real store. A retry that passes and the duration (D-52) keep out a file of the same name in another folder.
- D-52: `durationMs` can only rule out a race: when both results have it and the failed read took as long as the writer or longer. Older pi versions write no `durationMs`, so the rule cannot require it. A race also needs a retry: the reply of the next request in the turn has an equal call, and it passes.
- D-53: A request is wasted when each call of its reply repeats a call that failed in the request before it. A reply that repeats a call and also does new work is not wasted. The waste is the `used` of the wasted request: the model spent a whole prompt to repeat a call.
- D-54: `pcv report` is a one-shot command with JSON output and no state. Its strings go through the same redaction as the page, because an agent sends them to a model provider. It prints no block content. A report of a period counts an entry that a fork repeats once, by its id and timestamp. This extends C-4 to the report.
- D-55: The growth of a request is a filter of the page: the blocks with a span that starts at that request. The ledger already has the spans, so the contract does not change.
- D-56: The self-review skill has `disable-model-invocation: true`. It runs `pcv report` on `PI_SESSION_ID` and proposes changes to AGENTS.md or to skills. It never edits a file. It ships in the pcv package, in `skills/pcv-self-review/`, listed in `pi.skills` of `package.json` and in `files`, so `pi install` of pcv brings it. The skills in `.claude/skills` stay for work on pcv only.
- D-57: The lint extension is designed and not built (`docs/lint-extension.md`). To build it, the owner must replace the part of D-02 that keeps pcv out of the pi process.
