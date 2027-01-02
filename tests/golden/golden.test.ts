// The ledger against the golden files (contract section 14). Another author writes the fixtures and
// the golden files, so a failure here says that one of the two sides reads the contract wrongly.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { piAdapter } from "../../src/core/adapter/pi.js";
import { headerFigures } from "../../src/core/header.js";
import { tryManifest } from "../../src/core/manifest/index.js";
import { confinedFs } from "../../src/core/store/confined.js";
import { LineFramer } from "../../src/core/tail/framer.js";
import type { SessionView } from "../../src/core/types.js";
import { REPO } from "../helpers/store.js";

const STORE = join(REPO, "fixtures", "store");
const GOLDEN = join(REPO, "fixtures", "golden");
const names = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).filter((n) => !n.startsWith(".")).sort() : []);
const goldens = names(GOLDEN).filter((n) => n.endsWith(".json")).map((n) => basename(n, ".json"));
const fixtures = names(STORE);
const fixtureOf = (golden: string): string => golden.replace(/@\d+$/, "");

type Json = Record<string, unknown>;

const compiled = tryManifest({ schema: 1, types: [], windowSizes: { "model-a": 200_000, "model-b": 1_000_000 } });
if (!compiled.ok) throw new Error(compiled.error);
const manifest = compiled.compiled;

function viewOf(name: string): SessionView {
  const store = confinedFs(join(STORE, fixtureOf(name), "sessions"));
  // The session of a fixture is directly in a folder of the store. Its children are deeper.
  const main = piAdapter.list(store, manifest).filter((e) => dirname(dirname(e.path)) === store.root);
  expect(main.map((e) => basename(e.path)), "one session per fixture").toHaveLength(1);
  const lines = new LineFramer().push(readFileSync(main[0]!.path));
  const n = /@(\d+)$/.exec(name)?.[1];
  const reader = piAdapter.open(main[0]!, manifest);
  reader.apply(n === undefined ? lines : lines.slice(0, Number(n)));
  return reader.view();
}

const pick = <T extends object>(o: T, keys: (keyof T)[]): Json => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

interface Golden {
  session: Json;
  branches: Json;
  window: Json;
  blocks: Json[];
  requests: Json[];
  turns: Json[];
  cost: Json | null;
  wasted: Json;
  diagnostics: Json;
}

/** The view in the form of a golden file. */
function golden(v: SessionView): Golden {
  const { lines: _, ...diagnostics } = v.diagnostics;
  const { contextTokens, contextPct } = headerFigures(v);
  return {
    session: { ...pick(v.session, ["title", "model", "provider", "thinkingLevel"]), contextTokens, contextPct },
    branches: { ...v.branches },
    window: pick(v.window, ["usedTokens", "usageKnown", "usedProvenance", "sizeTokens", "sizeProvenance", "usagePercentage", "waitingTokens", "epoch"]),
    blocks: v.blocks.map((b) => ({ ...(b.call?.next ? { next: b.call.next } : {}), ...(b.call ? pick(b.call, ["cause", "raceWith"]) : {}), ...pick(b, ["id", "type", "group", "aspect", "chars", "tokens", "pctOfWindow", "pctOfUsed", "state", "spans", "reason", "status", "turnIndex", "meta", "nested"]) })),
    requests: v.usage.map((u) => ({
      ...pick(u, ["request", "entryId", "turnIndex", "provider", "model", "thinkingLevel", "epoch", "promptTokens", "promptProvenance", "outputTokens", "cacheRead", "cacheWrite", "sizeTokens", "used", "byType", "wasted"]),
      cost: u.cost?.total ?? null,
      costProvenance: u.cost?.provenance ?? null,
    })),
    turns: v.turns.map((t) => ({ ...pick(t, ["index", "requests", "failedAttempts", "nestedCalls", "model", "stopReason", "ended", "contextPct", "tools"]), cost: t.cost?.total ?? null, costProvenance: t.cost?.provenance ?? null })),
    cost: v.cost && { ...v.cost },
    wasted: { ...v.wasted },
    diagnostics,
  };
}

const TOKENS = 0.01;
const TOLERANCE: Record<string, number> = {
  ...Object.fromEntries(["tokens", "usedTokens", "waitingTokens", "contextTokens", "promptTokens", "used"].map((k) => [k, TOKENS])),
  ...Object.fromEntries(["pctOfWindow", "pctOfUsed", "usagePercentage", "contextPct"].map((k) => [k, 0.0001])),
  ...Object.fromEntries(["cost", "activePath", "otherBranches", "extra"].map((k) => [k, 0.000001])),
  "cost/total": 0.000001,
  "wasted/tokens": TOKENS,
  "wasted/share": 0.0001,
};

/** The differences, as "path: got, want". A field that is on one side only is a difference. */
function differences(got: unknown, want: unknown, path = "", tolerance = 0): string[] {
  if (typeof got === "number" && typeof want === "number") return Math.abs(got - want) <= tolerance ? [] : [`${path}: got ${got}, want ${want}`];
  if (typeof got === "object" && typeof want === "object" && got && want && Array.isArray(got) === Array.isArray(want)) {
    const keys = [...new Set([...Object.keys(got), ...Object.keys(want)])];
    return keys.flatMap((k) => {
      const at = path ? `${path}/${k}` : k;
      return differences((got as Json)[k], (want as Json)[k], at, TOLERANCE[at] ?? TOLERANCE[k] ?? (path.endsWith("/byType") ? TOKENS : 0));
    });
  }
  return Object.is(got, want) ? [] : [`${path}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`];
}

const byKey = (list: Json[], key: string): Json => Object.fromEntries(list.map((x) => [String(x[key]), x]));

const PARTS = {
  path: ["state", "spans", "reason"],
  items: ["type", "group", "aspect", "chars", "meta"],
  sizes: ["tokens", "pctOfWindow", "pctOfUsed"],
  tools: ["status", "turnIndex", "nested", "next"],
  causes: ["cause", "raceWith"],
};

describe("golden files", () => {
  it("AC-17 the session list of f21-children: parents, tokens and costs", () => {
    const root = join(STORE, "f21-children");
    const want = JSON.parse(readFileSync(join(root, "expected-list.json"), "utf8")) as { path: string; parent: string | null; inMainList: boolean; usedTokens: number; costTotal: number }[];
    const base = join(root, "sessions");
    const list = piAdapter.list(confinedFs(base), manifest);
    const id = new Map(list.map((e) => [relative(base, e.path), e.header.id]));
    const by = (a: { path: string }, b: { path: string }): number => (a.path < b.path ? -1 : 1);
    expect(want.every((w) => w.inMainList === (w.parent === null))).toBe(true);
    expect(list.map((e) => ({ path: relative(base, e.path), parent: e.header.childOf ?? null, usedTokens: e.header.contextTokens, costTotal: e.header.cost?.total })).sort(by))
      .toEqual(want.map((w) => ({ path: w.path, parent: w.parent === null ? null : id.get(w.parent), usedTokens: w.usedTokens, costTotal: w.costTotal })).sort(by));
  });
  it("AC-11 every fixture has a golden file, and every golden file has a fixture", () => {
    expect(fixtures.length).toBeGreaterThan(0);
    expect(goldens.filter((g) => !g.includes("@"))).toEqual(fixtures);
    expect(goldens.filter((g) => !fixtures.includes(fixtureOf(g)))).toEqual([]);
  });

  for (const name of goldens.filter((g) => fixtures.includes(fixtureOf(g)))) {
    describe(name, () => {
      const want = JSON.parse(readFileSync(join(GOLDEN, `${name}.json`), "utf8")) as Golden & { fixture: string };
      const got = (): Golden => golden(viewOf(name));
      const blocks = (g: Golden, part: keyof typeof PARTS): string[] => {
        const only = (list: Json[]): Json => byKey(list.map((b) => pick(b, ["id", ...PARTS[part]])), "id");
        return differences(only(g.blocks), only(want.blocks), "blocks");
      };

      it("AC-11 the list of blocks, their states and spans, and the branches", () => {
        const g = got();
        const ids = (l: Json[]): string[] => l.map((b) => String(b.id)).sort();
        expect(want.fixture).toBe(fixtureOf(name));
        expect(ids(g.blocks)).toEqual(ids(want.blocks));
        // A field that no part compares would pass unseen.
        const known = ["id", ...Object.values(PARTS).flat()];
        expect(want.blocks.flatMap((b) => Object.keys(b)).filter((k) => !known.includes(k))).toEqual([]);
        expect(blocks(g, "path")).toEqual([]);
        expect(differences(g.branches, want.branches, "branches")).toEqual([]);
      });
      it("AC-12 the type, size in characters and meta of each block", () => expect(blocks(got(), "items")).toEqual([]));
      it("AC-13 the header, the window, the requests and the tokens of each block", () => {
        const g = got();
        expect(blocks(g, "sizes")).toEqual([]);
        for (const k of ["session", "window", "requests"] as const) expect(differences(g[k], want[k], k)).toEqual([]);
      });
      it("AC-16 turns, tool status, nested calls and cost", () => {
        const g = got();
        expect(blocks(g, "tools")).toEqual([]);
        expect(differences(byKey(g.turns, "index"), byKey(want.turns, "index"), "turns")).toEqual([]);
        expect(differences(g.cost, want.cost, "cost")).toEqual([]);
      });
      it("AC-21 the cause of each failed call and the writer of each race", () => expect(blocks(got(), "causes")).toEqual([]));
      it("AC-23 wasted requests, their tokens, share and cost", () => expect(differences(got().wasted, want.wasted, "wasted")).toEqual([]));
      it("AC-19 the diagnostics", () => expect(differences(got().diagnostics, want.diagnostics, "diagnostics")).toEqual([]));
    });
  }
});
