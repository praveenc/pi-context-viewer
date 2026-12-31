// A limit on a count from random cases fails now and then. `assertWithCoverage` counts on fixed cases.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/store.js";

it("a property test that sets a limit on a count uses assertWithCoverage", () => {
  const dir = join(REPO, "tests", "property");
  const files = readdirSync(dir).filter((f) => f.endsWith(".test.ts"));
  expect(files).not.toEqual([]);
  const bad = files.filter((f) => {
    const code = readFileSync(join(dir, f), "utf8");
    return /\bfc\.assert\(/.test(code) && /\.toBeGreaterThan(OrEqual)?\([1-9]/.test(code);
  });
  expect(bad).toEqual([]);
});
