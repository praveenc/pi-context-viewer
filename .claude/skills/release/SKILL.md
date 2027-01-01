---
name: release
description: Cut a pcv release - the release pull request, the tag and the GitHub release with notes. Use when the owner asks for a release or a version.
metadata:
  version: "1.0.0"
---

# Cut a release

Use the `ship-pr` skill for the branch, the commit and the pull request. It defines `dx`.

1. Choose the version: a fix gives a patch version, a new feature gives a minor version.
2. On a new branch from `main`, change these in one commit, `chore: release X.Y.Z`:
   - `CHANGELOG.md`: a `## [X.Y.Z] - <date>` section below an empty `[Unreleased]`, and both links at the end.
   - `package.json`, and the two root versions in `package-lock.json`.
   - `docs/checkpoint.md`, when its next step names this release.

   `tests/static/release.test.ts` checks that they agree.
3. Open the pull request and wait for CI. The owner merges.
4. Ask the owner before you tag or publish. One question can cover both.
5. Update `main`. Make sure that CI passed on its last commit and that the date is still correct.
6. Write the notes in `context/release-X.Y.Z.md`: what changes for the user, start steps with `--branch vX.Y.Z`, known limits, and a link to all changes. Write no local numbers or paths.
7. Tag and publish:

   ```sh
   dx git tag -a vX.Y.Z <commit> -m "pcv X.Y.Z"
   dx git push origin vX.Y.Z
   dx /home/praveenc/.local/bin/gh release create vX.Y.Z --verify-tag --latest --title vX.Y.Z --notes-file context/release-X.Y.Z.md
   ```

Do not move a published tag. Correct a mistake with a new patch version.
