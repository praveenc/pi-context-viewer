// The self-review skill ships in the package, runs only when the user starts it, and only reads the report (D-56).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/store.js";

const DIR = join(REPO, "skills", "pcv-self-review");
const text = readFileSync(join(DIR, "SKILL.md"), "utf8");
const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";

it("AC-28 the self-review skill has disable-model-invocation: true, and the package ships it", () => {
  expect(frontmatter).toMatch(/^name: pcv-self-review$/m);
  expect(frontmatter).toMatch(/^disable-model-invocation: true$/m);
  expect(frontmatter).toMatch(/^description: .{20,1024}$/m);
  const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { files: string[]; pi?: { skills?: string[] } };
  expect(pkg.pi?.skills).toEqual(["./skills"]);
  expect(pkg.files).toContain("skills/");
});

it("AC-28 the self-review skill calls only pcv report, and edits no file", () => {
  const blocks = [...text.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1]!);
  const commands = blocks.flatMap((b) => b.split("\n").map((l) => l.trim()).filter(Boolean));
  expect(commands.length).toBeGreaterThan(0);
  for (const c of commands) expect(c).toMatch(/^(pcv|node "<this skill folder>\/\.\.\/\.\.\/dist\/cli\/pcv\.js") report "\$PI_SESSION_ID" --json$/);
  expect(text).toMatch(/Do not edit, create or delete a file/);
  expect(text).not.toMatch(/docker exec|\/(home|Users|workspace)\/\w/);
});
