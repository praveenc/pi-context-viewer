// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { describe, expect, it } from "vitest";
import type { SessionHeader } from "../../src/core/types.js";
import { EMPTY_BROWSE, browse, shortPath } from "../../src/web/lib/sessions.js";

const NOW = Date.parse("2026-11-10T12:00:00.000Z");
const provenance = { activePath: "estimated", otherBranches: "reported", extra: "reported", total: "estimated" } as const;
const usd = (total: number) => ({ activePath: total, otherBranches: 0, extra: 0, total, provenance, partial: false });
const h = (id: string, p: Partial<SessionHeader>): SessionHeader => ({
  id,
  title: `Title ${id}`,
  model: "demo-model",
  provider: "demo-provider",
  thinkingLevel: "high",
  workspace: "/work/demo",
  live: "idle",
  lastActivity: new Date(NOW - 60_000).toISOString(),
  contextTokens: 100,
  contextPct: 1,
  cost: usd(1),
  ...p,
});
const ago = (ms: number) => new Date(NOW - ms).toISOString();
// createdAt is the launch time. "c" was launched last but written before "b"; "e" has no createdAt.
const ALL = [
  h("a", { provider: "other-provider", createdAt: ago(6 * 86_400_000), lastActivity: ago(5 * 86_400_000), cost: usd(3) }),
  h("b", { live: "live", createdAt: ago(3 * 86_400_000), lastActivity: ago(10_000) }),
  h("c", { title: "Write meeting notes", workspace: "/home/u/notes/2026", createdAt: ago(3 * 3_600_000), lastActivity: ago(2 * 3_600_000) }),
  h("d", { contextTokens: null, contextPct: null, cost: null, createdAt: ago(2000), lastActivity: ago(1000) }),
  h("e", { live: "recent", lastActivity: ago(40 * 86_400_000) }),
];
const ids = (f = {}) => browse(ALL, { ...EMPTY_BROWSE, ...f }, NOW).rows.map((s) => s.id);

describe("session list", () => {
  it("hides a session whose cost is a sum over no entries, and shows one whose cost is not recorded", () => {
    const none = { contextTokens: null, contextPct: null };
    const all = [h("x", { ...none, cost: usd(0) }), h("y", { ...none, cost: { activePath: null, otherBranches: 0, extra: 0, total: null, provenance: { ...provenance, activePath: null, total: null }, partial: true } })];
    expect(browse(all, EMPTY_BROWSE, NOW).rows.map((s) => s.id)).toEqual(["y"]);
  });

  it("lists the session launched last first, and hides sessions with no model request", () => {
    // A session with no createdAt sorts by its last activity.
    expect(ids()).toEqual(["c", "b", "a", "e"]);
    const b = browse(ALL, EMPTY_BROWSE, NOW);
    expect(b.total).toBe(4);
    expect(b.hiddenEmpty).toBe(1);
    expect(ids({ showEmpty: true })).toEqual(["d", "c", "b", "a", "e"]);
    expect(ids({ sort: "started", desc: false })).toEqual(["e", "a", "b", "c"]);
  });

  it("filters by search words, folder, state and last activity", () => {
    expect(ids({ q: "meeting NOTES" })).toEqual(["c"]);
    expect(ids({ q: "no-such-session" })).toEqual([]);
    expect(ids({ q: "other-provider" })).toEqual(["a"]);
    expect(ids({ folder: "/home/u/notes/2026" })).toEqual(["c"]);
    expect(ids({ state: "live" })).toEqual(["b"]);
    expect(ids({ since: "24h" })).toEqual(["c", "b"]);
    expect(ids({ since: "7d" })).toEqual(["c", "b", "a"]);
  });

  it("counts each facet against the other filters", () => {
    const b = browse(ALL, { ...EMPTY_BROWSE, folder: "/work/demo" }, NOW);
    expect(b.states).toEqual({ all: 3, live: 1, recent: 1, idle: 1 });
    expect(b.folders).toEqual([["/work/demo", 3], ["/home/u/notes/2026", 1]]);
  });

  it("sorts by a column in both directions", () => {
    expect(ids({ sort: "cost", desc: true })[0]).toBe("a");
    expect(ids({ sort: "updated", desc: false })).toEqual(["e", "a", "c", "b"]);
    expect(ids({ sort: "title", desc: false })).toEqual(["a", "b", "e", "c"]);
  });

  it("shortens a folder to its last two names", () => {
    expect(shortPath("/srv/u/notes/demo/sessions")).toBe("…/demo/sessions");
    expect(shortPath("/work/demo")).toBe("/work/demo");
  });
});
