// THIRD_PARTY.md lists each file from kirocli-context-viewer, and each such file has the notice (D-10).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/store.js";

const NOTICE = /^(?:\/\/|#|\/\*|<!--) (?:Adapted|Copied) from kirocli-context-viewer, commit [0-9a-f]+\. Copyright /m;
const read = (f: string): string => readFileSync(join(REPO, f), "utf8");
const listed = [...read("THIRD_PARTY.md").matchAll(/^\| `([^`]+)` \| `[^`]+` \|/gm)].map((m) => m[1]!);
/** These cannot hold a comment. */
const noComment = (f: string): boolean => [".json", ".ttf", ".woff2", ".txt"].includes(extname(f));

it("AC-01 each file in the table exists and has the notice, and each file with the notice is in the table", () => {
  const git = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: REPO, encoding: "utf8" });
  expect(git.status, git.stderr).toBe(0);
  const files = git.stdout.split("\n").filter((f) => f && f !== join(".pi", "skills"));
  expect(listed.filter((f) => !files.includes(f))).toEqual([]);
  const marked = files.filter((f) => !noComment(f) && NOTICE.test(read(f)));
  expect(marked.sort()).toEqual(listed.filter((f) => !noComment(f)).sort());
});

it("AC-01 the table does not say that a package is absent when package.json has it", () => {
  const { devDependencies } = JSON.parse(read("package.json")) as { devDependencies: Record<string, string> };
  const row = /^\| `package\.json` \|.*$/m.exec(read("THIRD_PARTY.md"))![0].toLowerCase();
  const absent = /\bno ([^|]*)/.exec(row)?.[1] ?? "";
  for (const name of Object.keys(devDependencies)) {
    for (const word of name.split(/[@/]/).filter((w) => w.length > 3)) expect(absent, name).not.toContain(word);
  }
});
