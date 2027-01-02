// Claude Code reads .claude/skills and pi reads .pi/skills. The second is a link, so there is one copy.
import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/store.js";

it("each skill has its folder name and a version in its frontmatter", () => {
  const dir = join(REPO, ".claude", "skills");
  const names = readdirSync(dir);
  expect(names).not.toEqual([]);
  for (const n of names) {
    const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(dir, n, "SKILL.md"), "utf8"))?.[1];
    expect(frontmatter, n).toContain(`name: ${n}\n`);
    expect(frontmatter, `${n}: metadata.version`).toMatch(/^metadata:\n {2}version: "\d+\.\d+\.\d+"$/m);
  }
});

it(".pi/skills is a link to .claude/skills and not a copy", () => {
  const link = join(REPO, ".pi", "skills");
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  expect(readlinkSync(link)).toBe("../.claude/skills");
});

it("the instructions for agents hold no path or container of one machine", () => {
  const shared = (dir: string): string[] =>
    readdirSync(join(REPO, dir), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".md") && !f.endsWith(".local.md")).map((f) => join(dir, f));
  const files = ["AGENTS.md", ...shared(join(".claude", "skills")), ...shared(join(".claude", "rules"))];
  const bad = files.filter((f) => /docker exec|\/(home|Users|workspace)\/\w/.test(readFileSync(join(REPO, f), "utf8")));
  expect(bad).toEqual([]);
});

it("a script in a skill that uses ss has lsof too, because macOS has no ss", () => {
  const dir = join(REPO, ".claude", "skills");
  const scripts = readdirSync(dir).flatMap((n) => [...readFileSync(join(dir, n, "SKILL.md"), "utf8").matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => ({ n, script: m[1]! })));
  expect(scripts.filter(({ script }) => /\bss -/.test(script) && !/\blsof\b/.test(script)).map(({ n }) => n)).toEqual([]);
});

it("a script in a skill stops when it gets no temporary folder, and removes each one that it makes", () => {
  const dir = join(REPO, ".claude", "skills");
  const left: string[] = [];
  for (const n of readdirSync(dir)) {
    for (const [, script] of readFileSync(join(dir, n, "SKILL.md"), "utf8").matchAll(/```sh\n([\s\S]*?)```/g)) {
      for (const [, name] of script!.matchAll(/(\w+)=\$\(mktemp/g)) if (!new RegExp(`\\b${name}=\\$\\(mktemp[^)]*\\) \\|\\| exit 1`).test(script!) || !new RegExp(`\\brm -r .*\\$${name}\\b`).test(script!)) left.push(`${n}: $${name}`);
    }
  }
  expect(left).toEqual([]);
});
