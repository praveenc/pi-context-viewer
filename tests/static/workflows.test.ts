// A workflow can only read the repo, and each action is fixed to a commit.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/store.js";

const dir = join(REPO, ".github", "workflows");
const workflows = readdirSync(dir).map((f) => ({ f, text: readFileSync(join(dir, f), "utf8") }));

it("each workflow has read permission only and uses no secret", () => {
  expect(workflows).not.toEqual([]);
  for (const { f, text } of workflows) {
    expect(text, f).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(text.match(/permissions:/g), f).toHaveLength(1);
    expect(text, f).not.toMatch(/pull_request_target|\bsecrets\b/);
  }
});

it("each action is fixed to a full commit hash, with its version in a comment", () => {
  for (const { f, text } of workflows) {
    const uses = text.split("\n").filter((l) => /\buses:/.test(l));
    expect(uses.length, f).toBeGreaterThan(0);
    for (const l of uses) expect(l, f).toMatch(/uses: [\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  }
});

it("a test.only that was left in fails in CI, and does not skip the other browser tests", () => {
  expect(readFileSync(join(REPO, "playwright.config.ts"), "utf8")).toContain("forbidOnly: Boolean(process.env.CI)");
});

it("an install does not build, so each build is a step that one can see", () => {
  const { scripts } = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { scripts: Record<string, string> };
  for (const hook of ["prepare", "preinstall", "install", "postinstall"]) expect(scripts).not.toHaveProperty(hook);
  expect(scripts.prepack).toBe("npm run build");
});

it("the workflow runs each gate, on the lowest Node version that package.json allows", () => {
  const ci = workflows.find((w) => w.f === "ci.yml")!.text;
  for (const gate of ["npm ci", "npm run build", "--part static", "--part unit", "--part e2e"]) expect(ci).toContain(gate);
  expect(ci.match(/npm run build/g), "verify.mjs builds for the browser tests").toHaveLength(1);
  const { engines } = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { engines: { node: string } };
  expect(ci).toContain(`node: ["${/\d+\.\d+\.\d+/.exec(engines.node)![0]}", `);
});
