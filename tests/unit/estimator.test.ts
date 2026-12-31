// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { charRatio, DEFAULT_RATIO, estimatorFor, registerEstimator, unregisterEstimator, type TokenEstimator } from "../../src/core/tokens/index.js";
import { viewOf } from "../helpers/fake-adapter.js";
import { REPO, toText } from "../helpers/store.js";

const stub: TokenEstimator = { id: "stub", estimate: (chars) => chars };
const text = toText([{ k: "user", text: "x".repeat(260) }]);

describe("token estimator", () => {
  it("AC-08 a stub estimator for a model changes the token values of its sessions", () => {
    expect(estimatorFor("demo-model")).toBe(charRatio);
    expect(viewOf(text).blocks[0]!.tokens).toBeCloseTo(100, 6);
    registerEstimator("demo-model", stub);
    try {
      expect(viewOf(text).blocks[0]!.tokens).toBe(260);
      expect(estimatorFor("another-model")).toBe(charRatio);
    } finally {
      unregisterEstimator("demo-model");
    }
    expect(viewOf(text).blocks[0]!.tokens).toBeCloseTo(100, 6);
  });

  it("AC-08 a ratio that is not a positive number falls back to the default", () => {
    for (const ratio of [0, -1, NaN, Infinity]) expect(charRatio.estimate(26, { ratio, model: "m" })).toBeCloseTo(26 / DEFAULT_RATIO, 9);
    expect(charRatio.estimate(26, { ratio: 2, model: "m" })).toBe(13);
  });

  it("AC-08 no UI code refers to the estimator", () => {
    const files = readdirSync(join(REPO, "src", "web"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) expect(readFileSync(join(REPO, "src", "web", f), "utf8"), f).not.toMatch(/core\/tokens|TokenEstimator|estimatorFor/);
  });
});
