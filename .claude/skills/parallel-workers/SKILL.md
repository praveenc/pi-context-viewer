---
name: parallel-workers
description: Split pcv work over headless Claude workers in Rex panes and keep the main context small. Use when two or more parts do not depend on each other, or when a task needs long reading.
metadata:
  version: "1.0.0"
---

# Parallel workers

Load the `rex` skill first. It has the current commands.

1. Split the work so that no two workers edit the same file. Do small edits yourself.
2. Write a brief per worker in a `mktemp -d` folder. State the goal, the files to read, the files it may edit, the limits below, the checks to run, and a final message of at most 250 words.
   - No git, no network, no agents. Nothing below `~/.pi` or `~/.kiro`.
   - Do not work around a denied command. Report it.
   - When two readings of the contract give different numbers, record both. Do not choose silently.
3. Choose the model: Haiku for structured work, Sonnet for normal work, Opus for work that needs judgment.
4. Start each worker with a small script, so that the output goes to a file and the end is visible:

   ```sh
   cat $W/brief.txt | claude -p --model sonnet --permission-mode auto \
     --disallowedTools Agent Workflow "Bash(git *)" "Bash(docker *)" > $W/out 2>&1
   echo "exit $?" > $W/done
   ```

   ```sh
   a=$(rex window new pcv-workers -c "$PWD" --focus=false --keep-open --json -- $W/run.sh | jq -r '.block_ids[0]')
   b=$(rex split -b "$a" --split=right --ratio 50 -c "$PWD" --focus=false --keep-open --json -- $W2/run.sh | jq -r '.block_ids[0]')
   ```

5. Wait with one background command that ends when every `done` file exists. Then read only the start of each `out`.
6. Check the claims yourself: run the `check` skill and look at the diff.
7. Close your panes with `rex block close <id>`. Remove only the temp folders that you made.

## Golden files and the ledger

Their authors must not see each other's work. Give the author of the golden files a temp folder with only the contract, the decisions and `fixtures/README.md`. The author of the ledger works in the repo and does not get the path of that folder. Copy the golden files in only after both have finished.
