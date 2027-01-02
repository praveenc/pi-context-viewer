// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The test names and scripts/criteria.json name the same criteria.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/store.js";

it("AC-01 every AC id in a test name is a criterion, and every criterion has a test", () => {
  const ids = (JSON.parse(readFileSync(join(REPO, "scripts", "criteria.json"), "utf8")) as { id: string }[]).map((c) => c.id);
  const used = new Set<string>();
  for (const f of readdirSync(join(REPO, "tests"), { recursive: true, encoding: "utf8" })) {
    if (!/\.(test|spec)\.tsx?$/.test(f)) continue;
    // Test names: the first string literal of it(), test() and describe().
    for (const m of readFileSync(join(REPO, "tests", f), "utf8").matchAll(/\b(?:it|test|describe)(?:\.\w+)?\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g)) {
      for (const id of m[2]!.match(/\bAC-\d+\b/g) ?? []) used.add(id);
    }
  }
  expect([...used].sort()).toEqual(ids);
});

it("AC-01 the table in the spec and scripts/criteria.json name the same criteria", () => {
  const ids = (JSON.parse(readFileSync(join(REPO, "scripts", "criteria.json"), "utf8")) as { id: string }[]).map((c) => c.id);
  const spec = readFileSync(join(REPO, "docs", "spec.md"), "utf8");
  expect([...spec.matchAll(/^\| (AC-\d+) \|/gm)].map((m) => m[1])).toEqual(ids);
});

it("AC-01 git ignores evidence/ and context/", () => {
  expect(readFileSync(join(REPO, ".gitignore"), "utf8").split("\n")).toEqual(expect.arrayContaining(["evidence/", "context/"]));
});
