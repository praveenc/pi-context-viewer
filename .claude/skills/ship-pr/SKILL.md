---
name: ship-pr
description: Commit, push and open a pull request for pcv the way the owner wants. Use for any commit, branch, push or PR in this repo.
metadata:
  version: "1.2.1"
---

# Ship a pull request

The commands below are plain `git` and `gh`. When a local rule file (`.claude/rules/*.local.md`) says how to run them on this machine, do that for each command.

1. Run the `check` skill. Stop when a gate fails.
2. Check the identity: `git config user.name` and `git config user.email`.
3. Start from the current `main`: `git fetch --prune origin`, `git switch main`, `git merge --ff-only origin/main`. Then `git switch -c feat/<name>`, or `fix/<name>`, or `refactor/<name>`. Never commit to `main`.
4. Add a line to `[Unreleased]` in `CHANGELOG.md` when a user can see the change.
5. Stage files by name, one concern per commit. Never use `git add -f`. Then look for files that must not go in:

   ```sh
   git diff --cached --name-only | grep -iE 'context/|evidence/|secret|credential|\.env|\.swp$'
   ```

   `tests/helpers/secrets.ts` is a known match with invented values.
6. Commit: `<type>(scope): <description>`, imperative, at most 50 characters, no final period. Wrap the body at 72 and say why. No AI signature and no co-author line. Check the lengths:

   ```sh
   git log --format=%s main..HEAD | awk 'length>50'
   git log --format=%b main..HEAD | awk 'length>72'
   # do this before the push: a rewrite after it needs a force push
   ```

7. Ask the owner before each commit and each push. One question can cover the commit, the push and the PR.
8. Write the PR text in `context/pr-<name>.md` (ignored by git), in ASD-STE100 style: short active sentences, simple tenses, one instruction in each step. Sections: Summary, Changes, How to do a review, Test results, Known limits. Say what was not tested.
9. Open it:

   ```sh
   gh pr create --base main --head <branch> --title "<commit style title>" --body-file context/pr-<name>.md
   ```

   Before the first push of a branch, make sure that it is on the current `main` and has only its own commits:

   ```sh
   git fetch origin && git merge-base --is-ancestor origin/main HEAD && git log --oneline origin/main..HEAD
   ```

   A branch that started from another open branch needs `git rebase --onto origin/main <last commit of the other branch>` after that one is merged. Do not pipe the output of a rebase or chain a push after it: a pipe hides a failure. A force push needs the approval of the owner.

10. Wait for CI with `gh pr checks <branch> --watch`. When a check fails, find the cause and correct it before you report.

The owner merges, with "Create a merge commit". A rebase merge or a squash merge makes new commits, so the signatures of the owner are lost. Start the next branch from the new `main`.

Delete the branch only after the merge: GitHub closes an open pull request when its branch is deleted.
