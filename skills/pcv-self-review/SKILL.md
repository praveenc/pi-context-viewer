---
name: pcv-self-review
description: Review the current pi session with pcv report and propose changes to AGENTS.md or to skills that would have saved tokens or failed calls. Run only when the user asks for it with /skill:pcv-self-review.
disable-model-invocation: true
metadata:
  version: "1.0.0"
---

# Review this session

You propose changes. You never make them.

## Rules

- Do not edit, create or delete a file. This includes AGENTS.md, CLAUDE.md and every skill.
- Do not run a command other than the two in step 1.
- Use only the report. Do not open the session file, and do not quote text from the session.
- Propose a change only when a finding of the report supports it. Name that finding.

## Steps

1. Get the report of the current session. Run the first command that works:

   ```sh
   pcv report "$PI_SESSION_ID" --json
   node "<this skill folder>/../../dist/cli/pcv.js" report "$PI_SESSION_ID" --json
   ```

   Replace `<this skill folder>` with the folder that holds this file.
   When `PI_SESSION_ID` is empty, stop and say that the session has no id.
   When neither command works, stop and say that pcv is not built. Tell the user to run `npm run build` in the folder of the pcv package.
   When the command exits with code 3, stop and say that pcv cannot find the session. A new session can need its first reply first.
2. Read these parts of the report:
   - `wasted`: the requests that only repeated calls that had failed, and their tokens.
   - `failedCalls.byCause` and `failedCalls.list`: each failed call with its cause.
   - `largestBlocks`: what fills the context now.
   - `repeatedReads`: files that were read more than once.
3. Find the causes that a change of instructions can prevent:

   | Finding | Possible change |
   |---|---|
   | `race`, with `raceWith` | Tell the agent to read a file in the reply after the call that writes it, not in the same reply. |
   | `schema` | Show the correct arguments of that tool in AGENTS.md or in the skill that uses it. |
   | `dependency` | Name the tools and packages that the project needs, and how to install them. |
   | `exit-output` | Tell the agent to check the output before it runs the command again. |
   | A large block in `largestBlocks` | Shorten a context file, a skill or a tool result of that kind. |
   | A path in `repeatedReads` | Tell the agent to keep the facts of that file in a note, or to read only the lines that it needs. |

   Ignore a cause that occurs only one time and wasted no request.
4. Write the proposals. For each one, give:
   - the file to change (for example `AGENTS.md` of the project);
   - the text to add or replace, as a short diff;
   - the finding that supports it, with its numbers (requests, tokens, count);
   - what it saves, as a number from the report.
5. Put the proposals in order: most wasted tokens first.
   Give at most five.
   When the report has no finding that a change can prevent, say so in one sentence and propose nothing.
6. Ask the user which proposals to apply. Stop there.
