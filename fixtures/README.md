# Fixtures

The synthetic sessions that the golden tests need. This is the list.

- Each session is `fixtures/store/<fixture>/sessions/--work-demo--/<timestamp>_<id>.jsonl`. Its golden file is `fixtures/golden/<fixture>.json` (contract section 14).
- Every value is invented: `model-a` and `model-b`, provider `provider-x`, folder `/work/demo`, ids such as `a0000001`.
- "Catches" names the mistake that the fixture must expose. If a wrong ledger can still pass, the fixture is not finished.
- `f21-children` also has `expected-list.json`, because a golden file describes one session and cannot show the session list.
- Section numbers are those of `docs/ledger-contract.md`.

| Fixture | Content | Sections | Catches |
|---|---|---|---|
| f01-plain | System message, one user text, two requests with real counts and cache, a tool call and its result | 4.2, 6, 7, 8, 9, 10 | `input` alone used as the prompt size; a reply counted in its own request |
| f02-items | One reply with text, thinking and three tool calls. An image in the reply. An empty text item. Signed thinking with no text. String and array contents. An unknown item type | 3, 4.1, 4.2 | Items that overwrite each other; signatures counted as text; an index that shifts after an item with no block; an assistant image typed `unknown` and counted by its JSON |
| f03-branches | A fork with three children. The last entry is on the middle branch. A `session_info` as the last line. A second golden file for the lines before the leaf moves back | 2, 9, 11 | Blocks of other branches in the window; file order used as path order; only messages accepted as the leaf; a wrong result after the leaf moves |
| f04-compaction | Two compactions. The first has `systemMessage`, and keeps a range with a system message in it. The second keeps a range that holds the first one | 5 steps 1 and 2, 9 | Kept system messages replayed; the older summary still counted |
| f05-compaction-edge | A compaction that names itself in `firstKeptEntryId`, with no `systemMessage`, then a later system message. No request after a second compaction | 5, 8, 9 | A gap in the wrong group; blocks that are `leaving` shown as `out` |
| f06-compaction-lost | `firstKeptEntryId` names an entry that is not on the path | 5 step 1 | All earlier entries kept |
| f07-edits | Edits with `null`, a string and an array. Two edits of one target, with a request between them. An edit of a reply. An edit with a target before a later compaction. A string for a bash run that has an earlier `null` edit. An edit with a target that is not in the file | 4.1, 5 step 3, 9 | The first edit wins; the blocks of the first edit not listed, or without their span; a string on a reply not read as text; an edit with no target that still makes blocks; the bash run removed or replaced |
| f08-failed | `error` and `aborted` replies, one with usage and cost, one with a tool call. An edit with text of the `error` reply. Then a retry. A `length` reply | 4.2, 5 steps 3 and 4, 6, 10, 11 | Failed replies in the window or numbered; their cost lost; blocks from the edit of a failed reply |
| f09-prompt | Later system messages: one section changed, one `null`, one new and unknown. A tool in both lists. A tool removed. `content` in two messages. Two context files. A skills index | 4.6 | `toolsAdded` applied before `toolsRemoved`; appended content replaced; files not split |
| f10-old-session | No system message at the start, then one after some requests | 4.6, 8 | A gap in the wrong group; blocks stretched to the total |
| f11-percent | Requests with `contextPercent` that fit a round size, one of them with a part in `cacheRead` and `cacheEstimated`. One where the numbers do not fit. One below 0.1 percent. A model change to another size. A model with no size | 7 | Provenance by provider name; cache left out of the test; one size for the session; a default size |
| f12-scale | A request with a gap, one that must shrink, one with a gap below 1, one with no usage | 8 | Stretched blocks; blocks that do not add up; 0 for an unknown total |
| f13-models | Thinking of model A, then a request by B, then by A | 5 step 6, 9 | Thinking kept for B; one span instead of two |
| f14-last-copy | Three copies of `kiro-steering`, the last one edited out. Two of `brazil-workspace`. Two of an unknown type | 5 step 5 | All copies counted; steps 3 and 5 in the wrong order; the rule used for every extension |
| f15-status | Calls with ok, error and no result, and a last call with no result. A result with no call. An `mcp__` name. A bash execution that failed, one cut and one excluded | 4.5, 10 | `missing` and `pending` mixed; excluded output counted |
| f16-codemode | A `codemode` result with nested calls in all three states, one with `argumentsBytes`, and `complete: false`. One result with no text | 10 | Nested calls counted as tokens or as calls of the turn |
| f17-skills-files | A skill that the user started, with and without text after it. A `read` of a `SKILL.md`, one that failed, one through `bash`. Two attached files, an image, and a `<file>` tag inside a prompt | 4.3, 4.4 | Prompt text counted as skill; a tag in the middle taken as a file |
| f18-cost | Costs on replies, a tool result, a `usage` entry, a compaction and another branch. A cost of 0 with tokens. `totalFromProvider` | 11 | Extra usage lost; 0 shown as free |
| f19-turns | A user message in the middle of a tool loop. A request before the first user message. A last turn that did not end | 10 | A turn that never ends; startup in turn 1; no row for turn 0, so its cost is in no turn |
| f20-drift | A broken line, a blank line, an unknown entry type and role, an entry with no id, a second header, a missing parent, a cut last line | 1, 2, 11 | A crash; a line dropped with no count; a cut line read |
| f21-children | A session with a folder of nested runs, two levels deep, and a nested file with no parent | 13 | Children in the main list; the cost of a child added to its parent |
| f22-summaries | A `branch_summary` with text and one that is empty | 4.2 | The fixed text around a summary left out |
| f23-duplicate-id | A reply written twice with one id. The later line has another `parentId`, text and cost. An entry between the two lines names the id as its parent. The later line is the last line | 1, 2, 11 | The first position or `parentId` kept; the wrong leaf; the cost of the replaced line lost or put in `activePath` |
| f24-last-unknown | A request with real counts, a compaction, then a last request by `model-a` whose `usage` is all 0. A user text after it | 6, 7, 8, 9 | `usedTokens` 0 or taken from the earlier request; `usageKnown` true; a percentage or `contextTokens` made from the estimate |
| f25-no-size | A request, a compaction, then a last request with real counts. The model has no size. A user text after it | 7, 9 | `null` in place of 0 for `pctOfWindow` of an `out` block; 0 in place of `null` for an `in` or `waiting` block |
| f26-cost-unknown | Two replies with tokens and a cost of 0, one reply with no tokens, and one reply without `usage`. No other branch and no extra usage | 11 | `activePath` or `total` shown as 0; `otherBranches` or `extra` shown as `null`; `partial` false |
| f27-reused-call-id | Four calls with one `toolCallId`: a failed one, two with a good result, and the last with no result | 10 | The first result decides for every call; the last call `ok` and not `pending` |
| f28-next-call | Eight turns, each with a failed call. The next call is the same with its keys in another order, has one changed argument, is another tool, or has an array in another order. Two failed calls in one reply, then a reply with text and two calls. A failed attempt with a call before the good reply. No later call in the turn. An edit that repeats the failed call | 5 step 3, 6, 10 | Arguments compared as text or with arrays sorted; the tool name not compared; a sibling call, a call in a failed attempt, a call of the next turn or a replacement block taken as the next call; `next` on a replacement block |

Unit tests, and not golden files, cover liveness and titles (section 12), equal header ids (section 13) and format version 1 (section 1).
