---
name: ship-pr
description: Commit, push and open a pull request for pcv the way the owner wants. Use for any commit, branch, push or PR in this repo.
metadata:
  version: "1.0.0"
---

# Ship a pull request

All git and `gh` commands run in the container. Define this first in each shell call:

```sh
dx() { docker exec -w /workspace/repos/pi-context-viewer my-git-workspace "$@"; }
```

1. Run the `check` skill. Stop when a gate fails.
2. Check the identity: `dx git-test`.
3. Start from the current `main`: `dx git fetch --prune origin`, `dx git switch main`, `dx git merge --ff-only origin/main`. Then `dx git switch -c feat/<name>`, or `fix/<name>`, or `refactor/<name>`. Never commit to `main`.
4. Add a line to `[Unreleased]` in `CHANGELOG.md` when a user can see the change.
5. Stage files by name, one concern per commit. Never use `git add -f`. Then look for files that must not go in:

   ```sh
   dx git diff --cached --name-only | grep -iE 'context/|evidence/|secret|credential|\.env|\.swp$'
   ```

   `tests/helpers/secrets.ts` is a known match with invented values.
6. Commit: `<type>(scope): <description>`, imperative, at most 50 characters, no final period. Wrap the body at 72 and say why. No AI signature and no co-author line. Check the lengths:

   ```sh
   dx git log --format=%s main..HEAD | awk 'length>50'
   dx git log --format=%b main..HEAD | awk 'length>72'
   # do this before the push: a rewrite after it needs a force push
   ```

7. Ask the owner before each commit and each push. One question can cover the commit, the push and the PR. Never push from the host.
8. Write the PR text in `context/pr-<name>.md` (ignored by git), in ASD-STE100 style: short active sentences, simple tenses, one instruction in each step. Sections: Summary, Changes, How to do a review, Test results, Known limits. Say what was not tested.
9. Open it:

   ```sh
   dx /home/praveenc/.local/bin/gh pr create --base main --head <branch> --title "<commit style title>" --body-file context/pr-<name>.md
   ```

10. Wait for CI with `dx /home/praveenc/.local/bin/gh pr checks <branch> --watch`. When a check fails, find the cause and correct it before you report.

The owner merges. After a rebase merge the hashes change, so start the next branch from the new `main`.
