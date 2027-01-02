// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { afterEach, describe, expect, it } from "vitest";
import { fmtAgo, fmtCost, fmtPct, fmtTokens, plural, setNumberStyle } from "../../src/web/lib/format.js";

describe("counts", () => {
  afterEach(() => setNumberStyle("short"));

  it("short numbers are the default", () => {
    const want: [number, string][] = [[0, "0"], [0.2, "<1"], [147.4, "147"], [999, "999"], [999.6, "1.0k"], [12_345, "12.3k"], [99_949, "99.9k"], [99_960, "100k"], [196_000, "196k"], [999_600, "1.00M"], [1_250_000, "1.25M"]];
    for (const [n, text] of want) expect(fmtTokens(n), String(n)).toBe(text);
  });

  it("full numbers show every digit", () => {
    setNumberStyle("full");
    expect(fmtTokens(192_871)).toBe("192,871");
    expect(fmtTokens(1_250_000)).toBe("1,250,000");
  });

  it("percentages, costs and plurals", () => {
    const pct: [number, string][] = [[0, "0%"], [0.004, "<0.01%"], [3.214, "3.21%"], [41.6, "41.60%"]];
    for (const [n, text] of pct) expect(fmtPct(n), String(n)).toBe(text);
    const usd: [number, string][] = [[0, "$0.00"], [0.0004, "<$0.001"], [0.0123, "$0.012"], [1.5, "$1.50"], [120, "$120.00"]];
    for (const [n, text] of usd) expect(fmtCost(n), String(n)).toBe(text);
    expect([plural(1, "turn"), plural(2, "turn"), plural(1200, "entry", "entries")]).toEqual(["1 turn", "2 turns", "1,200 entries"]);
  });
});

describe("times", () => {
  it("a value rounds before the unit is chosen", () => {
    const ago: [number, string][] = [[59, "59 s ago"], [60, "1 min ago"], [3569, "59 min ago"], [3590, "1 h ago"], [84_599, "23 h ago"], [86_390, "1 d ago"]];
    for (const [s, text] of ago) expect(fmtAgo(new Date(0).toISOString(), s * 1000)).toBe(text);
  });

  it("a text that is not a date gives a dash, and not NaN", () => {
    for (const bad of [undefined, "", "not a date"]) expect(fmtAgo(bad), String(bad)).toBe("—");
  });
});
