# Ledger contract

Status: part of the spec. Read it with `docs/spec.md`. Where the two disagree, this file wins.

Two parties read this file: the author of the golden files and the author of the adapter and the ledger. Neither reads the other's work. When a case is not settled here, stop and ask. Do not guess.

Checked against pi 1.12.0: its documentation (`session-format.md`, `message-types.md`, `compaction.md`) and the code that builds a request. "As pi" means that pi does the same.

## 1. Inputs

- One session file, JSON Lines, UTF-8. "Offset" is the byte offset of the first byte of a line.
- Text after the last newline is not a line until its newline arrives. It makes nothing and is not malformed.
- A blank line is ignored. A line that is not a JSON object, or that is nested too deep to read, is counted in `diagnostics.malformedLines` and otherwise ignored.
- The first valid line must have `type: "session"` and a string `id`. If not, the file is not a session and is not listed.
- `version` 2 and 3 are supported. Any other version, or none, gives an empty ledger with `cost` `null`. `diagnostics.unsupportedVersion` is the version, or 1 when it is missing.
- A missing `type` or `role` has the name `undefined` in `diagnostics`, for example `message.undefined`.
- A later line with `type: "session"` is ignored and counted in `diagnostics.extraHeaders`.
- Every other line is an **entry** `{type, id, parentId, timestamp, ...}`. An entry without a string `id` is counted in `diagnostics.missingFields["<type>.id"]` and ignored.
- When two entries have the same `id`, the later line replaces the earlier one everywhere except in cost (section 11). The entry has the position, the `parentId` and the content of the later line. Entries that name the id as their parent are its children, also those between the two lines. Count each replaced line in `diagnostics.duplicateIds`.
- `diagnostics` counts the whole file, all branches, after this replacement.
- `message.role: "hookMessage"` (version 2) and `"custom"` are read as a `custom_message` entry with the same `customType` and `content`.
- The ledger also takes the manifest (block types, `windowSizes`, `lastCopyOnly`). It never reads another file.

## 2. The tree and the active path

- **Leaf:** the last entry in the file, of any type (as pi on load). A `/tree` move that appends nothing leaves no trace, so pcv cannot show it.
- **Path of an entry n:** follow `parentId` from `n` until it is null, until it names no known entry, or until an id repeats. Reverse the result. A missing parent makes a root, and counts in `diagnostics.missingParents`, once for each entry that names a parent that is not there.
- **Active path:** the path of the leaf. Everything the page shows comes from the active path, except the numbers that say "all branches".
- `branches.other`: the number of entries that are not on the active path, have no child, and have a `message` entry on their own path that is not on the active path.
- An append can move the leaf to another branch. The result must equal a fresh load of the same bytes.

## 3. Characters

- `len(x)` is the JavaScript `String.length` of `x`.
- `json(v)` is `JSON.stringify(v)` with no spacing.
- `items(content)`: a string is `[{type: "text", text: content}]`. An array is itself. `null` or missing is `[]`.
- An image has 0 characters. Its raw token estimate is 1200 (4800 characters at 4 per token, as pi).
- Never counted, because pi does not send it as text or it is opaque: `details`, `usage`, `nestedCalls`, `thinkingSignature`, `textSignature`, `thoughtSignature`, `display`, and the image `data`.
- Joiners that pi puts between prompt sections are not counted.

## 4. Blocks

### 4.1 Ids

An id names the entry and the item, so it survives a rewrite of the file.

| Source | Id |
|---|---|
| Item `k` of a content array (0-based). A string content, a summary and a bash execution have `k` = 0 | `<entryId>:<k>` |
| Skill part of user item `k` | `<entryId>:<k>:skill` |
| File `i` (0-based) of user item `k` | `<entryId>:<k>:file:<i>` |
| Prompt section | `<entryId>:s:<section>` |
| Context file `i` (0-based) in the section `project_context` | `<entryId>:s:project_context:<i>` |
| `content` of a system message | `<entryId>:c` |
| Tool declaration | `<entryId>:t:<toolName>` |
| Replacement content of a `context_edit` | `<editEntryId>:<k>` |
| The gap (section 8) | `unattributed` |

`k` is the index in the original array, so an item that makes no block still uses up its index. A block refers to its line by offset and length, plus `k`.

### 4.2 Blocks from entries

| Entry | Item | Type | Group | Harness part | chars |
|---|---|---|---|---|---|
| `message` user | text | `user.prompt` | conversation | Conversation | `len(text)`, after 4.3 |
| | image | `media` | on-demand | Files | 0 |
| `message` assistant | text | `assistant.response` | conversation | Conversation | `len(text)` |
| | thinking | `assistant.reasoning` | conversation | Conversation | `len(thinking)` |
| | toolCall | `tool.call` | tool-io | Tool calls | `len(name) + len(json(arguments ?? {}))` |
| | image | `media` | on-demand | Files | 0 |
| `message` toolResult | text | `tool.result`, or `skill.body` (4.4) | tool-io, or on-demand | Tool output, or Skills | `len(text)` |
| | image | `media` | on-demand | Files | 0 |
| `message` bashExecution | whole | `user.bash` | tool-io | Tool output | 4.5 |
| `custom_message` | text | `extension.message` | on-demand | Extensions | `len(text)` |
| | image | `media` | on-demand | Files | 0 |
| `compaction` | summary | `compaction.summary` | conversation | Conversation | `len(summary) + 107` |
| `branch_summary` | summary | `branch.summary` | conversation | Conversation | `len(summary) + 99` |
| any of the above | another `type` | `unknown` | other | Other | `len(json(item))` |

107 and 99 are the fixed texts that pi puts around a summary (96 + 11 and 89 + 10).

No block for:

- an assistant reply with `stopReason` `error` or `aborted`: pi leaves it out of every request. Its tool results, if any, do make blocks;
- a text item with 0 characters;
- a thinking item with blank text, unless it has `redacted: true` or a non-empty `thinkingSignature`. With one of these it makes a block with 0 characters and `meta.opaque: true`;
- a bash execution with `excludeFromContext: true`;
- a `branch_summary` with an empty summary;
- `custom`, `model_change`, `thinking_level_change`, `session_info`, `label`, `usage`, `context_edit` with `replacement: null`;
- an entry type or a message role that is not in this file. pi sends nothing for it. Count it in `diagnostics.unknownTypes["<type>"]` or `["message.<role>"]`.

`meta` has these keys and no others. A block with none has `{}`.

| Key | On |
|---|---|
| `tool`, and `server` when the name gives one | `tool.call`, and every block of a toolResult entry, also `skill.body`, `media` and `unknown` |
| `customType` | every block of a `custom_message` |
| `skill` | `skill.body` |
| `path` | `context.attached`, `context.file` |
| `section` | every block made from a section, `context.file` and `context.wrapper` included. Not on `system.content` and `tools.spec` |
| `count` | `index.skills` |
| `opaque` | thinking with no text (above) |
| `promptRecorded` | the gap |
| `nestedComplete` | the block that has `nested` (section 10) |

### 4.3 User text with a skill or files

Take a text item of a user entry with text `t`:

1. If `t` matches `/^<skill name="([^"]+)" location="([^"]+)">\n([\s\S]*?)\n<\/skill>(?:\n\n([\s\S]+))?$/` (as pi), it is a skill that the user started. Let `r` be group 4, or `""`. The block `<id>:<k>:skill` has type `skill.body` (group on-demand, part Skills), chars `len(t) - len(r)` and `meta.skill` = group 1. Continue with `t = r`.
2. Else, while `t` starts with a match of `/^<file name="([^"]*)">[\s\S]*?<\/file>\n?/`, that match makes the block `<id>:<k>:file:<i>`, type `context.attached` (group on-demand, part Files), chars = the length of the match, `meta.path` = group 1. Remove it from `t`. pi puts attached files first, so a `<file>` tag later in the text is part of the prompt.
3. The rest is the `user.prompt` block, when it has at least 1 character.

Step 2 does not run on the rest of step 1.

### 4.4 Skill read by the model

A tool result is a `skill.body` when its call is on the path and not in a failed reply, the call is named `read`, `isError` is not true, and the string argument `path` (or `file_path`, when `path` is missing) ends with `/SKILL.md`. `meta.skill` is the name of the folder that holds the file. All text items of that result get this type. A `bash` command that names a `SKILL.md` is a normal tool result.

### 4.5 Bash execution

chars is the length of the text that pi sends, built in this order:

1. "Ran `", the command, "`" and a newline.
2. With a non-empty `output`: three backticks, newline, output, newline, three backticks. Else `(no output)`.
3. `cancelled`: `\n\n(command cancelled)`. Else, with an `exitCode` that is a number other than 0: `\n\nCommand exited with code <exitCode>`.
4. `truncated`: `\n\n[` + note + `]`. The note is `Output truncated. Full output: <fullOutputPath>` with a path, else `Output truncated. Could not save the full output: <fullOutputError>` with an error, else `Output truncated`.

### 4.6 Prompt sections and tools

A system message (role `system`, or `systemMessage` of a compaction) makes one block for each thing that it declares:

| Declared | Type | Group | Harness part |
|---|---|---|---|
| `content`, when it has text (text items joined with `"\n"`) | `system.content` | always-on | System prompt |
| section `preamble`, `rules`, `docs`, `addendum`, `cwd`, `model` | `system.section` | always-on | System prompt |
| section `tools`, `codemode`, `mcp_servers` | `tools.guide` | always-on | Tool schemas |
| section `skills` | `index.skills` | always-on | Skills |
| section `project_context` | `context.file` for each file, and `context.wrapper` for the rest | always-on | Context files |
| any other section: an extension added it | `extension.section` | always-on | Extensions |
| each tool in `toolsAdded` | `tools.spec` | always-on | Tool schemas |

- Section chars: `len(text)`, with its tags. Tool chars: `len(json(tool))` of the object as stored.
- `index.skills` has `meta.count`: the number of lines that are `<skill>` after trimming.
- `project_context`: each match of `/<project_instructions path="([^"]*)">\n[\s\S]*?\n<\/project_instructions>/g` is a `context.file` with chars = the length of the match and `meta.path` = group 1. The `context.wrapper` block has the id `<entryId>:s:project_context` and the remaining characters.

**Replay.** The prompt state is an ordered list of `content` blocks, a map of sections and a map of tools. For each system message in order:

1. `content` with text is appended. It never replaces an earlier one.
2. For each key of `sections`: `null` removes the section. A string sets it. The earlier blocks of that section leave.
3. Each name in `toolsRemoved` is removed.
4. Each tool in `toolsAdded` is set. An earlier block of that name leaves.

Step 3 comes before step 4: a tool that is in both lists is redefined.

pcv always treats a later system message as a replacement. pi does this for Bedrock and Google. For some Anthropic and OpenAI models pi keeps the old text and adds the new text later in the conversation. The file does not say which one happened, so the gap or the scaling of section 8 takes the difference.

## 5. The context at a point

`context(n)` is the set of blocks that pi would send in a request made right after entry `n`. It uses only the path of `n`. Apply these steps in this order.

1. **Range.** Let `C` be the last `compaction` entry on the path.
   - No `C`: the range is the whole path.
   - With `C`: the range is `C`, then the entries from `firstKeptEntryId` up to `C` (not including it), then the entries after `C`. When `firstKeptEntryId` is `C` itself or is not on the path before `C`, no earlier entry is kept.
   - From the kept entries before `C`, drop every system message and every older `compaction`.
2. **Prompt state.** With `C`, start from `C.systemMessage`, or from an empty state when it is absent. Without `C`, start empty. Replay the system messages that are left in the range.
3. **Edits.** For each target, only the last `context_edit` in the range applies. The blocks of an earlier edit of the same target are not in the context. The ledger still lists them (section 9).
   - `replacement: null`: the target's blocks are left out, prompt blocks included. The prompt still counts as recorded (section 8).
   - Another replacement: only for user, assistant, toolResult and `custom_message` targets. The target's blocks are left out and the items of `replacement.content` make new blocks, with the target's role and the edit's ids (4.1). Sections 4.3 and 4.4 apply to them. They have the turn, the status and the `meta` of the target.
   - An edit whose target is not in the range does nothing in the context. When its target is not on the active path at all, it makes no blocks.
   - A replacement other than `null` for any other target, such as a `system` message, a bash run or a summary, does nothing, as in pi: the target keeps its blocks and the edit makes none. It still counts as the last edit, so an earlier edit of the same target does not apply either.
   - An edit of a failed reply (step 4) makes no blocks, so the ledger lists none for it.
4. **Failed replies.** Leave out assistant replies with `stopReason` `error` or `aborted`.
5. **Last copy only.** For each `customType` in the manifest list `lastCopyOnly`, keep only the last entry of that type that is still there. The built-in list is `kiro-steering`, `brazil-workspace` and `kiro-agent-context`. Edits come first: when the last copy is edited out, the copy before it counts.
6. **Thinking of another model.** `context(n)` for a request by model `M` leaves out the thinking items of replies whose `provider`, `api` or `model` differs from `M`'s. Section 6 says which `M` to use.

Not modelled, because the file has no trace of it: extensions that change a request in other ways, images replaced by a placeholder, and the text "No result provided" that pi sends for a call without a result.

## 6. Requests

- A **request** is an assistant entry on the active path with a `stopReason` other than `error` and `aborted`. Requests count from 1 in path order.
- An `error` or `aborted` reply is a **failed attempt**. It has no request number. It counts in `failedAttempts` of its turn and in the cost.
- The blocks of request `r`, whose entry is `a`, are `context(parent of a)` with `M` = the `provider`, `api` and `model` of `a`. The reply itself is not in its own request.
- The **next** request is `context(leaf)` with `M` = that of the last request. When there is no request, step 6 of section 5 is skipped.

**Wasted requests.** D-53. A request `r` is **wasted** when all of these hold:

- Request `r - 1` exists and is in the same turn as `r`.
- The original reply of `r - 1` has at least one `tool.call` block with the status `failed`.
- The original reply of `r` has at least one `tool.call` block, and each of them has the same tool and equal arguments as a failed call of the reply of `r - 1` (as `same` of `call.next`). Text and thinking in the reply do not count.

The prompt of `r` is the cost of the recovery: the model spent a request to make a call again, and a call that had passed would have made that request unnecessary.

- The usage point of a wasted request has `wasted: true`. Other points do not have the field.
- `wasted` of the view sums the wasted requests: `requests` (their number), `tokens` (the sum of their `used`), `provenance` (that of the sum, section 8), `share` (`tokens` divided by the sum of `used` over all requests, times 100, `null` when that sum is 0) and `cost` with `costProvenance` (their request costs, by the rules of section 11).
- With no wasted request, `requests`, `tokens` and `cost` are 0, and `provenance` and `share` are `null`.
- A replacement block of an edit does not count as a call. A reply that an edit replaced still counts by its original calls.

Each request makes one usage point:

| Field | Value |
|---|---|
| `promptTokens` (P) | `input + cacheRead + cacheWrite`. `null` when the sum is 0 or `usage` is missing |
| `outputTokens` | `usage.output`, or `null` when the reply has no `usage` |
| `cacheRead`, `cacheWrite` | as stored, or `null` when the reply has no `usage` |
| `provider`, `model` | as stored on the reply. `responseModel` is not used |
| `thinkingLevel` | `message.thinkingLevel`, else the last `thinking_level_change` before it on the path, else `off` |
| `epoch` | the number of `compaction` entries on the path before `a` |
| `promptRecorded` | `false` when the prompt state of `a` is empty (section 8), else `true` |

## 7. Window size and provenance of a request

Let `pct` be `usage.contextPercent`, when it is a number above 0. Take the first rule that applies.

1. `pct >= 0.1` and `P` is known: let `S = round(P / (pct / 100) / 1000) * 1000`. When `S > 0` and `|P - round(pct / 100 * S)| <= 1`, the provider computed `P` from the percentage:
   - size `S`, `derived`;
   - `promptTokens` is `derived`.
2. Otherwise `promptTokens` is `reported`, or `estimated` when `P` is `null`. The size comes from `windowSizes` in the manifest: the first of the keys `<provider>/<model>`, `<model>`, and `<model>` without a leading `us.`, `eu.`, `apac.`, `global.`, `jp.` or `au.`. The size is `derived`.
3. No key: the size is `null`. The page shows tokens and no percentage. There is no default size.

`P` in rule 1 is the sum with the cache, because the Kiro provider can move a part of `input` to `cacheRead`.

- The rule looks at the numbers and not at the name of the provider. For Bedrock there is no `contextPercent`, so `P` is `reported`. For the pi Kiro provider `P` is `derived`, unless Kiro sent real counts.
- `outputTokens` is `estimated` when rule 1 applied, else `reported`.
- `cacheRead` is `estimated` when `usage.cacheEstimated` is true, else `reported`.
- `usagePercentage = P / size * 100`, or `null` when one of them is `null`.
- Each request has its own size. A model change can change it.

## 8. Tokens of the blocks

`raw(b)` is `estimate(chars(b), model)`: `chars / 2.6` unless an estimator is registered for the model. For an image it is 1200.

For a request with blocks `B`, let `R` be the sum of `raw(b)` over `B`.

| Case | Tokens of a block | Gap |
|---|---|---|
| `P` is `null` | `raw(b)` | none |
| `R <= P` | `raw(b)` | `P - R`, when it is 1 or more |
| `R > P` | `raw(b) * P / R` | none |

- The gap is the block `unattributed`: chars 0, type `unattributed`, part Other. Its group is always-on when the prompt state of that request is empty (the prompt and the tools are then not in the file), else other. `meta.promptRecorded` says which one it is.
- The blocks and the gap add up to `P`, with an error below 1.
- `used` of a request is `P`, or `R` when `P` is `null`. In the second case it is `estimated`.

Provenance:

| Number | Provenance |
|---|---|
| chars of a block | `derived` |
| tokens of a block | `estimated` |
| tokens of the gap | `estimated` |
| `used` | that of `promptTokens`, or `estimated` when `P` is `null` |
| a sum or a percentage | the weakest of its inputs: estimated, then derived, then reported |

## 9. The window now

The headline is the last request. `usedTokens` is its `used` (section 8). The size and `epoch` are those of its usage point.

| Case | `usedTokens` | `usedProvenance` | `usageKnown` | `usagePercentage` | size | session `contextTokens`, `contextPct` |
|---|---|---|---|---|---|---|
| `P` is known | `P` | that of `P` | true | section 7 | section 7 | `P`, `usagePercentage` |
| `P` is `null` | `R` | `estimated` | false | `null` | section 7, rule 2 or 3 | `null`, `null` |
| No request | 0 | `estimated` | false | `null` | `null` | `null`, `null` |

`sizeProvenance` is `null` when the size is `null`. `epoch` is 0 with no request.

Let `L` be the blocks of the last request and `N` the blocks of the next request (section 6).

| `state` | In L | In N | Shown as | tokens |
|---|---|---|---|---|
| `in` | yes | yes | in the window | section 8 for the last request |
| `leaving` | yes | no | in the window, leaves at the next request | the same |
| `waiting` | no | yes | waits for the next request | `raw(b)`, outside `usedTokens` |
| `out` | no | no | left the window, or never entered it | 0 |

- With no request, `L` is empty, so every block of `N` is `waiting`.
- `waitingTokens` is the sum of the `waiting` blocks, `estimated`.
- `in` and `leaving`: `pctOfUsed = tokens / usedTokens * 100` and `pctOfWindow = tokens / sizeTokens * 100`. Each is `null` when its divisor is 0 or `null`.
- `waiting`: both percentages are `null`.
- `out`: both percentages are 0, also when the size is not known.
- The gap has `state` `in`, `spans` `[]` and no `reason`. Its percentages follow the rule for `in`.
- The ledger lists each block that an entry of the active path makes, in all four states. It lists the gap only when the last request has one. Blocks on other branches are not listed.
- The headline is lower than the number in pi's footer. The footer adds the last reply and the newer results.

**Spans.** `spans` lists the requests that held the block, as closed ranges `[first, last]` in ascending order. A block can have several ranges: thinking leaves when another model answers and returns when the first model is back.

**Reason.** A `leaving` or `out` block has `reason`, the first of these that explains why it is not in `N`:

1. `compaction`: its entry is outside the range, or it is a prompt block that came before the last compaction.
2. `edit`: a `context_edit` left it out.
3. `replaced`: a later section, tool or copy took its place, or a `null` section or `toolsRemoved` removed it.
4. `model`: thinking of another model.

- The order decides. A section that was replaced before the last compaction has `compaction`, not `replaced`.
- An older `compaction` in the kept range has `compaction`.
- Replacement blocks of an edit: when the target is outside the range, `compaction`. Else, when a later edit of the same target applies, `edit`.

**Edited out.** `editedOutAt` is the first request without the block after a `context_edit` took it out. A later compaction changes the `reason` to `compaction`, but not `editedOutAt`.

- Only a block that the request before `editedOutAt` held has the field. When an edit took a block out more than one time, the last time counts.
- The number can be one more than the last request: the edit then shows in the next one.
- A block that came back later keeps the field.

## 10. Turns, tools and code mode

**Turns.**

- Each `user` entry on the active path opens turn `n + 1`. This is the "user-message span" of pi. A message that the user sends while the agent works also opens a turn, because the file does not mark it.
- An entry before the first user entry has turn 0. `turns` has a row for turn 0 only when it holds an assistant entry, failed attempts included. Its `startedAt` is the timestamp of its first assistant entry. A block has the turn of its entry. Prompt blocks and the gap have no `turnIndex`.
- `requests` and `failedAttempts` count the entries of section 6 in the turn.
- pi writes no end of a turn. A turn is **ended** when a later turn exists, or when its last `message` entry is an assistant reply with a `stopReason` other than `toolUse` and `deferred`. System messages do not count here. `endedAt` is the timestamp of its last assistant entry, only when it has ended.
- `stopReason` is that of the last assistant entry, failed attempts included, or absent.
- `startedAt` is the timestamp of the user entry. `model` and `thinkingLevel` are those of its last request, or absent.
- `contextPct` is the `usagePercentage` of its last request, or `null`.

**Tool status.** Match a result to a call by `toolCallId` on the active path. A provider can use an id again, so a result belongs to the last call with its id before it. The first such result decides the status of the call. A later result of the same call has the status of the call, not that of its own `isError`.

| Case | Status of the call and of its result blocks |
|---|---|
| A result with `isError: true` | `failed` |
| Another result | `ok` |
| No result, and a user or assistant entry follows the call on the path | `missing` |
| No result, and none follows | `pending` |

- pi has no field for a denied or cancelled call. Both are `failed`.
- `call.reason` of a failed call and of its result blocks says why it failed. It comes from the first text item with text of the result that decides the status. For `bash`, it is the last line that is not blank, when that line is one that pi adds: `Command exited with code N`, `Command timed out after …`, `Command aborted` or `Command terminated without an exit code`. In all other cases it is the first line that is not blank. The text is redacted and then cut, like a title. It changes no status and no number.
- `call.exitWithOutput` of a failed `bash` call and of its result blocks is `N`, when `call.reason` is `Command exited with code N` and the same text has another line that is not blank. pi writes the line `(no output)` when the command printed nothing, so a text with only that line and the exit line does not have it. There is no limit on the length. The status stays `failed`.
- `call.next` of a failed call says what the agent did next: `{id, same}`. Only the `tool.call` block of the original reply has it, and only when its status is `failed`.
  - `id` is the first `tool.call` block of an original reply that comes on the active path after the result that decides the status, in the turn of that result. Another call of the same reply comes before the result, so it is not the next call. A replacement block of an edit and a call in a failed attempt do not count.
  - `same` is true when the tool names are equal and the arguments are equal as JSON values. The order of the keys of an object does not count, and the order of an array does. Arguments are compared before redaction.
  - Without such a call, `next` is absent. It changes no status and no number.

**Failure cause.** D-50 to D-52. `call.cause` of a failed call and of its result blocks says what kind of failure it is. Only a block with `call` and the status `failed` has it. A result of a call in a failed attempt has no `call` (section 10, tool status), so it has no cause. The **text** is the first text item with text of the result that decides the status, as for `call.reason`, before redaction. An item whose text is only white space counts as an item with text. A **line** of it is a line without its white space at the start and the end. "The first line" is the first line that is not empty. Take the first rule that applies.

1. `schema`: the first line starts with `Validation failed for tool "`. pi writes this when the arguments do not fit the schema, and the tool does not run.
2. `race`: all of these hold.
   - The tool is `read`, `grep`, `find` or `ls`.
   - The first line starts with `ENOENT` or `Path not found: `. pi 1.12.0 writes these when a path names nothing.
   - The argument `path` is a string. Its **name** is the text after the last `/`, once the `/` characters at the end are removed. The name is not empty.
   - A **writer** exists: another `tool.call` block of the same reply, before or after the call, with a string value in its arguments, at any depth of objects and arrays, that holds a **word** whose name is the same. Keys do not count. A word is a part of the string between these characters: space, tab, newline, `'`, `"`, `` ` ``, `;`, `&`, `|`, `<`, `>`, `(`, `)`, `=` and `,`. The name of a word is found as for the path.
   - The writer can be any tool, also another `read`. The file does not say which tools write.
   - `durationMs` is the field of that name on the `toolResult` message.
   - A sibling is not a writer when both results have `durationMs` and the value of the failed call is equal to or above that of the sibling. When one of the two has no `durationMs`, this test does not apply.
   - A **retry** exists: the next request on the active path after the reply of the call is in the same turn, and its reply has a `tool.call` block with the same tool and equal arguments (as `same` of `call.next`), and its status is `ok`. It does not need to be the first call of that reply.
   - `call.raceWith` is the block id of the first writer in the order of the reply.
3. `dependency`: a line of the text holds `ModuleNotFoundError`, `No module named `, `Cannot find module `, `ERR_MODULE_NOT_FOUND`, `Cannot find package ` or `command not found`.
4. `exit-output`: the call has `call.exitWithOutput`.
5. `other`: no rule above applies. This includes a failed result with no text.

- A cause is a hint from the text, as `exitWithOutput` is (D-41). It changes no status and no number.
- `call.raceWith` is only on blocks with the cause `race`.
- Each block whose `call` is that of a failed call has `call.cause`, and `call.raceWith` where it applies, as for `call.reason`. This includes the replacement blocks of an edit. `durationMs` is that of the result that decides the status of each call. A call with no result has none.
- `user.bash` is `failed` when it was cancelled or its `exitCode` is a number other than 0, else `ok`. Other blocks have no status.
- `meta.tool` is the name of the call, or `toolName` of a result with no call. A result with no call on the path has the status from `isError`. This includes a call in a failed attempt.
- A name like `mcp__<server>__<tool>` (`/^mcp__(.+?)__(.+)$/`) gives `meta.server`. Other names give none.
- Tool counts of a turn count the `tool.call` blocks of the original replies by status, in all four states. The replacement blocks of an edit do not count again.

**Code mode.** Any tool result can have `nestedCalls`. pi writes it for `codemode`.

- The first block of the result has `nested`: one item per record, in order: `{name, server?, status, argumentsBytes, durationMs?}`. `status` maps `ok` to `ok`, `error` to `failed`, and `unfinished` to `missing`. `argumentsBytes` is the stored value, else the UTF-8 length of `json(arguments)`, else 0.
- `meta.nestedComplete` is `nestedCalls.complete`. The replacement blocks of an edited result do not have it, and have no `nested`.
- When the result makes no block, the call block has these fields.
- Nested calls take no tokens in this window. Only the script and its output do.
- A nested call counts as a use of that tool in "never used" checks. It does not count in the tool counts of the turn. `nestedCalls` of a turn is their number.

## 11. Cost

Cost is in USD, from `usage.cost`. pi computes it from list prices, so it is `estimated`. It is `reported` when `cost.totalFromProvider` is true.

- A cost with `total` 0, where the same `usage` has a token count above 0 (`totalTokens` included), is **not recorded**: `null`, never 0. A `usage` with no tokens costs 0. An assistant reply without `usage`, or with an empty one (`{}`), is also not recorded: its cost is `null`.
- Request cost: that of its reply.
- Session cost has three parts, over every line of the file, all branches, duplicate ids included (as pi):

| Part | Entries |
|---|---|
| `activePath` | assistant entries on the active path, failed attempts included |
| `otherBranches` | the other assistant entries |
| `extra` | `usage` on tool results, compactions and branch summaries, and `usage` entries of any `kind` |

- `total` is the sum over the entries of all three parts.
- Each part, `total` and each turn cost is a sum over entries, by the same rule:
  - With no entries, the sum is 0.
  - When at least one entry is `null`, and no entry with a cost has tokens, the sum is `null`.
  - Else the sum leaves out the `null` entries.
- `partial` is true when at least one entry of the session cost is `null`.
- Each cost has a provenance, `reported` or `estimated`. It is about the total, not about its input, output and cache parts. The provenance of a sum is `estimated` when at least one entry in it has a cost above 0 that is `estimated`. Else it is `reported`, also for a sum of 0. An entry with a `null` cost does not change it. A `null` sum has the provenance `null`.
- A line that a later line with the same id replaced (section 1) counts in `otherBranches`, or in `extra`.
- Turn cost: its assistant entries, failed attempts included, plus `usage` on its tool results.
- A forked session repeats the entries of its parent. Do not add costs over sessions.

## 12. Session header and liveness

- `title`: the trimmed `name` of the last `session_info` in the file, with its lines joined by one space. When it is empty or there is none, the first line that is not blank of the first `user.prompt` block on the active path (after 4.3), masked by `src/core/redact`, at most 120 characters: a longer title is cut to 119 and `…`. With no such block, the name of the first skill that the user started. Else the id.
- `model`, `provider`: the last of `model_change` and assistant entries on the active path (as pi), else `""`.
- `thinkingLevel`: the last `thinking_level_change` on the active path, else `off`.
- `workspace`: `cwd` of the header. `createdAt`: `timestamp` of the header. `lastActivity`: the timestamp of the last entry.
- `parentSession`: only the file name of the header value. Never open the path: it can be from another machine.
- `contextTokens`, `contextPct`: from the table in section 9.

pi writes no lock, so liveness is a guess from the file. Take the last `message` entry on the active path that is not a system message.

- **busy**: it is a user entry, a tool result, or an assistant reply with `stopReason` `toolUse` or `deferred`.
- Age: the time now minus the modification time of the file.

| Condition | `live` |
|---|---|
| busy and age up to 10 minutes | `live` |
| not busy and age up to 10 minutes | `recent` |
| older | `idle` |

A tool that runs longer than 10 minutes shows as `idle`. Liveness changes no other number.

## 13. Child sessions and extensions

pi has no sub-agents. Extensions add them, each with its own format. pcv knows no extension by name.

- **Child session:** a session file below the folder that has the name of another session file without `.jsonl`. For `<dir>/<name>.jsonl`, that is `<dir>/<name>/**/*.jsonl`. When several session files qualify, the parent is the nearest one.
- A child has a full ledger by this contract. It is listed under its parent, not in the main list. A nested file with no parent file is in the main list.
- A child is linked to its session, not to a tool call: that link exists only in the data of the extension.
- The parent's window and cost do not include the child's. The parent has only the call and the result as normal tool blocks.
- `parentSession` in a header can mean a fork, a clone or a new session. It is shown and never makes a child.
- Two session files with the same header id: the first in path order keeps the id. The others get `<id>-<8 hex>`, the start of the SHA-256 of the path relative to `sessions/`. A header id that cannot be in a URL gives `session-<8 hex>` by the same hash.

## 14. Golden files

One file per fixture: `fixtures/golden/<fixture>.json`. The list of fixtures is in `fixtures/README.md`.

```json
{
  "fixture": "f02-items",
  "session": { "title": "", "model": "", "provider": "", "thinkingLevel": "off", "contextTokens": 0, "contextPct": 0 },
  "branches": { "other": 0 },
  "window": { "usedTokens": 0, "usageKnown": true, "usedProvenance": "reported", "sizeTokens": 200000,
              "sizeProvenance": "derived", "usagePercentage": 0, "waitingTokens": 0, "epoch": 0 },
  "blocks": [
    { "id": "b2c3d4e5:1", "type": "tool.call", "group": "tool-io", "aspect": "Tool calls",
      "chars": 0, "tokens": 0, "pctOfWindow": 0, "pctOfUsed": 0,
      "state": "in", "spans": [[2, 2]], "status": "ok", "turnIndex": 1, "meta": { "tool": "bash" } }
  ],
  "requests": [
    { "request": 1, "entryId": "", "turnIndex": 1, "provider": "", "model": "", "thinkingLevel": "off", "epoch": 0,
      "promptTokens": 0, "promptProvenance": "reported", "outputTokens": 0, "cacheRead": 0, "cacheWrite": 0,
      "sizeTokens": 200000, "used": 0, "cost": 0, "costProvenance": "estimated", "byType": {} }
  ],
  "turns": [
    { "index": 1, "requests": 1, "failedAttempts": 0, "nestedCalls": 0, "model": "", "stopReason": "stop", "ended": true,
      "cost": 0, "costProvenance": "estimated", "contextPct": 0, "tools": { "total": 0, "ok": 0, "failed": 0, "missing": 0, "pending": 0 } }
  ],
  "cost": { "activePath": 0, "otherBranches": 0, "extra": 0, "total": 0, "partial": false,
            "provenance": { "activePath": "estimated", "otherBranches": "reported", "extra": "reported", "total": "estimated" } },
  "diagnostics": { "malformedLines": 0, "extraHeaders": 0, "duplicateIds": 0, "missingParents": 0, "unknownTypes": {}, "missingFields": {} }
}
```

- The file is read to its end. A fixture that needs an earlier state has a second golden file, `<fixture>@<n>.json`, for its first `n` lines.
- `blocks` lists every block of section 9. A block that is not in the golden file must not be in the ledger. Order does not matter.
- `meta` is that of section 4.2, `{}` when empty. `nested` and `reason` are fields of the block, listed where they apply.
- `next` is a field of the block: `call.next` of section 10. Each failed call that has one lists it, and no other block has it.
- `cause` and `raceWith` are fields of the block: `call.cause` and `call.raceWith` of section 10. Each failed call block and each of its result blocks lists `cause`. Only blocks with the cause `race` list `raceWith`.
- `requests[].wasted` is `true` for a wasted request (section 6) and absent for the others.
- The top-level `wasted` is the summary of section 6: `{ "requests": 0, "tokens": 0, "provenance": null, "share": null, "cost": 0, "costProvenance": "reported" }`.
- `byType` has the tokens of the request per block type, the gap included. A type with 0 tokens is absent.
- The costs in `requests`, `turns` and `cost` are totals. `costProvenance` is `null` when the cost is `null`. For the cost of one entry it is that of the entry, by the first rule of section 11, also when the cost is 0.
- Omit `status`, `turnIndex`, `reason`, `stopReason` and `model` where this file gives none.
- chars exact. Tokens within 0.01. Percentages within 0.0001. Cost within 0.000001. Write decimals rounded to 6 places.
- `session.title` is compared. Use text in fixtures that the masking leaves alone.
- Titles of blocks, `editedOutAt`, timestamps, the provenance of `cacheRead`, `thinkingLevel` of a turn and liveness are not compared. Unit tests cover them.
- The manifest of a golden test is the built-in one plus `"windowSizes": {"model-a": 200000, "model-b": 1000000}`.
