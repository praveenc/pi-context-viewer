import * as fc from "fast-check";
import { expect, it } from "vitest";
import { assertWithCoverage } from "../helpers/property.js";

it("the coverage counts of a property are the same in each run", async () => {
  const counts: number[] = [];
  for (let i = 0; i < 5; i++) {
    let rare = 0;
    await assertWithCoverage(fc.property(fc.nat(99), (n) => void (rare += Number(n === 7))), 500, () => counts.push(rare));
  }
  expect(counts[0]).toBeGreaterThan(0);
  expect(new Set(counts).size).toBe(1);
});

it("new random cases follow the fixed ones, and a fault in either fails the test", async () => {
  const values: number[] = [];
  let fixed = 0;
  await assertWithCoverage(fc.property(fc.integer(), (n) => void values.push(n)), 50, () => (fixed = values.length));
  expect(fixed).toBe(50);
  expect(values.slice(50)).toHaveLength(50);
  expect(values.slice(50)).not.toEqual(values.slice(0, 50));

  let random = false;
  await expect(assertWithCoverage(fc.property(fc.nat(), () => false), 5, () => undefined)).rejects.toThrow(/Property failed/);
  await expect(assertWithCoverage(fc.property(fc.nat(), () => !random), 5, () => (random = true))).rejects.toThrow(/Property failed/);
});
