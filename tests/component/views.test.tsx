// @vitest-environment jsdom
// The page views on the fixture sessions, on invented sessions and on a large one.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { headerFigures } from "../../src/core/header.js";
import type { Block, SessionHeader, SessionView } from "../../src/core/types.js";
import { snapshotOf } from "../../src/server/delta.js";
import { App } from "../../src/web/App.js";
import { goHome } from "../../src/web/lib/api.js";
import { addedAt, eventsOf, failedCallsOf, rowsAt } from "../../src/web/lib/moment.js";
import { EMPTY_BROWSE, browse } from "../../src/web/lib/sessions.js";
import { setState, type StreamEvent } from "../../src/web/lib/store.js";
import { FAILED_ENTRIES, FAILED_REASONS } from "../helpers/failed-calls.js";
import { call, edit, linesOf, open, reply, result, system, usage, user, view } from "../helpers/pi.js";
import { REPO } from "../helpers/store.js";

const STORE = join(REPO, "fixtures", "store");
const FIXTURES = readdirSync(STORE).sort();
const GAP = "Not explained by the session file";

function fixture(name: string): SessionView {
  const dir = join(STORE, name, "sessions");
  const file = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".jsonl")).sort()[0]!;
  const r = open();
  r.apply(linesOf(readFileSync(join(dir, file), "utf8")));
  return r.view();
}

class FakeSource extends EventTarget {
  static readonly CLOSED = 2;
  static last: FakeSource;
  readyState = 1;
  constructor() {
    super();
    FakeSource.last = this;
  }
  close(): void {
    this.readyState = 2;
  }
}
const send = (e: StreamEvent) => act(() => {
  FakeSource.last.dispatchEvent(new MessageEvent(e.kind, { data: JSON.stringify(e.data) }));
});

function show(v: SessionView, hash = "#/s/demo-1"): void {
  location.hash = hash;
  const header: SessionHeader = { id: "demo-1", live: "idle", lastActivity: "2026-03-01T10:00:00.000Z", ...v.session, ...headerFigures(v) };
  render(<App />);
  send({ kind: "snapshot", data: snapshotOf(header, v, 1) });
}
const events = (v: SessionView) => eventsOf(v.usage, v.blocks, failedCallsOf(v.blocks, v.usage.length));
const region = (name: string) => screen.getByRole("region", { name });
const text = (name: string) => region(name).textContent!;
const slider = () => screen.getByRole("slider", { name: "Request on show" });

beforeEach(() => {
  vi.stubGlobal("EventSource", FakeSource);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => (fn(), 0));
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ sessions: [] })));
  // jsdom has no layout. The table needs a height to know which rows to draw.
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(600);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1000);
});
afterEach(() => {
  cleanup();
  goHome();
  location.hash = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const long = (n: number) => "x".repeat(n);

describe("the views", () => {
  it("AC-20 every fixture session renders, and no missing value reads as a dash, NaN or undefined", () => {
    for (const f of FIXTURES) {
      show(fixture(f));
      for (const name of ["Context window", "Requests", "Blocks", "Turns"]) {
        expect(text(name), `${f} ${name}`).not.toMatch(/NaN|undefined|null|—/);
      }
      cleanup();
      act(() => goHome());
    }
  });

  it("AC-20 an unknown window size gives no percentage, and an unknown total is an estimate", () => {
    show(fixture("f25-no-size"));
    expect(text("Context window")).toContain("window size unknown");
    expect(text("Context window")).not.toContain("%");
    expect(text("Requests")).toContain("The window size is unknown");
    expect(within(region("Blocks")).getByText("% of used")).toBeTruthy();
    cleanup();
    act(() => goHome());
    show(fixture("f24-last-unknown"));
    expect(text("Context window")).toMatch(/Context used~/);
    expect(text("Context window")).not.toContain("%");
  });

  it("AC-20 cost and branches: partial, not recorded, and a recorded 0", () => {
    const v = view([user("a"), reply("b")]);
    v.cost = { activePath: 0.2, otherBranches: null, extra: 0, total: 0.2, provenance: { activePath: "estimated", otherBranches: null, extra: "reported", total: "estimated" }, partial: true };
    v.branches = { other: 2 };
    show(v);
    expect(text("Context window")).toMatch(/Session cost~\$0\.200partial/);
    expect(text("Context window")).toMatch(/Other branches2Their cost: not recorded/);
    cleanup();
    act(() => goHome());
    show(fixture("f26-cost-unknown"));
    expect(text("Turns")).toContain("not recorded");
  });

  it("AC-20 only an estimated cache read count starts with \"~\"", () => {
    for (const cacheEstimated of [true, false]) {
      show(view([user("a"), reply("b", { usage: usage(1000, { cacheRead: 777, cacheEstimated }) })]));
      expect(text("Requests")).toContain(`cache read ${cacheEstimated ? "~" : ""}777 `);
      cleanup();
      act(() => goHome());
    }
  });

  it("AC-20 only an estimated cost starts with \"~\"", () => {
    for (const fromProvider of [true, false]) {
      const cost = { total: 0.2, ...(fromProvider ? { totalFromProvider: true } : {}) };
      show(view([user("a"), reply("b", { usage: usage(1000, { cost }) })]));
      const mark = fromProvider ? "" : "~";
      expect(text("Context window")).toContain(`Session cost${mark}$0.200`);
      for (const name of ["Context window", "Requests", "Turns"]) expect(text(name).includes("~$"), name).toBe(!fromProvider);
      expect(screen.getByTestId("top-cost").textContent).toBe(`cost ${mark}$0.200`);
      const tip = within(screen.getByTestId("top-cost")).getByText(`${mark}$0.200`).getAttribute("data-tip");
      expect(tip).toContain(fromProvider ? "Reported by the provider" : "Estimated");
      cleanup();
      act(() => goHome());
    }
  });

  it("AC-20 a session with no request says so, and its blocks wait", () => {
    show(view([user("only a prompt")]));
    expect(text("Context window")).toContain("No request yet");
    expect(text("Context window")).toContain("waiting for the next request");
    expect(text("Requests")).toContain("No request yet");
    fireEvent.click(screen.getByRole("button", { name: "Show 1 waiting block" }));
    expect(within(region("Blocks")).getByRole("button", { name: "only a prompt" })).toBeTruthy();
  });

  it("AC-20 the arrow keys choose a request, the blocks follow, and a new request does not move the choice", () => {
    const entries = [user("first prompt"), reply("one"), user("second prompt"), reply("two", { usage: usage(2000) })];
    show(view(entries));
    expect(slider().getAttribute("aria-valuenow")).toBe("2");
    const blocks = () => within(region("Blocks"));
    expect(blocks().getByRole("button", { name: "second prompt" })).toBeTruthy();
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    expect(slider().getAttribute("aria-valuenow")).toBe("1");
    expect(screen.getByTestId("as-of").textContent).toMatch(/Request 1 of 2 · turn 1.*1\.0k tokens, 0\.50% of 200k/);
    expect(blocks().queryByRole("button", { name: "second prompt" })).toBeNull();
    expect(blocks().getByRole("button", { name: GAP })).toBeTruthy();
    const next = view([...entries, user("third"), reply("three", { usage: usage(3000) })]);
    send({ kind: "delta", data: { seq: 2, added: next.blocks, updated: [], removed: [], usage: next.usage, turns: next.turns, window: next.window } });
    expect(slider().getAttribute("aria-valuenow")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
    expect(slider().getAttribute("aria-valuenow")).toBe("3");
  });

  it("AC-20 a block opens from the row and the address, and Escape gives the focus back to the row", () => {
    show(view([user("first prompt"), reply("one")]));
    const row = () => within(region("Blocks")).getByRole("button", { name: "first prompt" });
    fireEvent.click(row().closest("tr")!);
    expect(screen.getByRole("complementary", { name: "Block details" })).toBeTruthy();
    expect(location.hash).toBe("#/s/demo-1?b=e1%3A0");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(row());
    expect(location.hash).toBe("#/s/demo-1");
    cleanup();
    act(() => goHome());
    show(view([user("first prompt"), reply("one")]), "#/s/demo-1?b=e1%3A0");
    expect(screen.getByRole("complementary", { name: "Block details" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.activeElement).toBe(row());
  });

  it("AC-20 the gap of an earlier request opens with the numbers and the explanation of that request", () => {
    // The file records the prompt from request 2 on.
    const entries = [user("first"), reply("one"), system({ sections: { base: "be brief" } }), user("second"), reply("two", { usage: usage(2000) })];
    const details = () => screen.getByRole("complementary", { name: "Block details" });
    const row = () => within(region("Blocks")).getByRole("button", { name: GAP });
    show(view(entries));
    fireEvent.click(row());
    expect(location.hash).toBe("#/s/demo-1?b=unattributed");
    expect(details().textContent).toContain("a request can carry text that the file does not hold");
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    fireEvent.click(row().closest("tr")!);
    expect(location.hash).toBe("#/s/demo-1?b=unattributed%401");
    const first = () => {
      expect(details().textContent).toContain("does not record the system prompt");
      expect(details().textContent).toMatch(/In requests1Characters.*Tokens~998 \(estimated\)Of window~0\.50%Of used~99\.81%/);
      expect(details().textContent).not.toContain("State");
    };
    first();
    // A new request changes nothing in it.
    const next = view([...entries, user("third"), reply("three", { usage: usage(3000) })]);
    send({ kind: "delta", data: { seq: 2, added: [], updated: next.blocks, removed: [], usage: next.usage, turns: next.turns, window: next.window } });
    first();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.activeElement).toBe(row());
    // A link shows the request too, so the row is there to take the focus.
    cleanup();
    act(() => goHome());
    show(view(entries), "#/s/demo-1?b=unattributed%401");
    expect(slider().getAttribute("aria-valuenow")).toBe("1");
    first();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.activeElement).toBe(row());
  });

  it("AC-20 a link to a gap that is not there opens nothing", () => {
    for (const id of ["unattributed%409", "unattributed%400", "unattributed%40x", "unattributed%402"]) {
      // Request 2 has a total below the estimate, so it has no gap.
      show(view([user("x".repeat(260)), reply("one"), user("y".repeat(260)), reply("two", { usage: usage(50) })]), `#/s/demo-1?b=${id}`);
      expect(screen.queryByRole("complementary"), id).toBeNull();
      cleanup();
      act(() => goHome());
    }
  });

  it("AC-20 a turn shows its tools by status and opens to its requests, and the state filter shows what left", () => {
    show(view([user("go"), reply([call("c1"), call("c2")], { stopReason: "toolUse" }), result("c1", "fine"), result("c2", "bad", { isError: true }), reply("done"), edit("e3", null), user("more"), reply("end")]));
    const turn = screen.getAllByTestId("turn-row")[0]!;
    expect(turn.textContent).toContain("1 ok");
    expect(turn.textContent).toContain("1 failed");
    fireEvent.click(within(turn).getByRole("button", { name: /^Turn 1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show request 2" }));
    expect(slider().getAttribute("aria-valuenow")).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
    fireEvent.click(screen.getByRole("button", { name: "Out 1" }));
    expect(screen.getAllByTestId("table-row")).toHaveLength(1);
    expect(screen.getByTestId("table-row").textContent).toMatch(/out · edit/);
  });

  it("AC-20 a failed-call mark, its line in the facts and the failed count of a turn open the call", () => {
    const fail = (id: string) => [reply([call(id, "bash", { command: `run ${id}` })], { stopReason: "toolUse" }), result(id, "bad", { isError: true })];
    show(view([user("go"), ...fail("c1"), reply("one"), user("more"), ...fail("c2"), ...fail("c3"), reply("end")]));
    const details = () => screen.getByRole("complementary", { name: "Block details" });
    const shut = () => { fireEvent.keyDown(document.body, { key: "Escape" }); };
    fireEvent.click(screen.getAllByTestId("chart-event")[1]!);
    expect(slider().getAttribute("aria-valuenow")).toBe("3");
    expect(details().textContent).toContain("run c2");
    shut();
    fireEvent.keyDown(slider(), { key: "ArrowRight" });
    fireEvent.click(within(screen.getByTestId("as-of")).getByRole("button", { name: "bash: run c3" }));
    expect(details().textContent).toContain("run c3");
    shut();
    fireEvent.click(screen.getByRole("button", { name: "2 failed. Open the first failed call of turn 2" }));
    expect(details().textContent).toContain("run c2");
  });

  it("AC-22 the failed calls panel has one row per call with its cause, and a session with none has no panel", () => {
    show(view(FAILED_ENTRIES));
    const rows = screen.getAllByTestId("failed-row");
    expect(rows.map((r) => r.lastElementChild!.textContent)).toEqual(["exit 1, has output", ...FAILED_REASONS.slice(1)]);
    expect(screen.getAllByTestId("failed-cause").map((c) => c.textContent)).toEqual(["exit code", "other", "other", "other", "other", "other", "bad arguments", "other"]);
    expect([...rows[5]!.children].slice(0, 4).map((c) => c.textContent)).toEqual(["1", "6", "read", "/work/demo/gone.md"]);
    fireEvent.click(rows[5]!);
    expect(screen.getByRole("complementary", { name: "Block details" }).textContent).toContain("read: /work/demo/gone.md");
    cleanup();
    act(() => goHome());
    show(view([user("go"), reply("fine")]));
    expect(screen.queryByRole("region", { name: "Failed calls" })).toBeNull();
  });

  it("AC-16 the failed calls of each turn are as many as the turn counts, also after an edit of the call", () => {
    const edited = view([user("go"), reply([call("c1")], { stopReason: "toolUse" }), result("c1", "bad", { isError: true }), reply("one"), edit("e2", [call("c1")]), user("more"), reply("two")]);
    expect(edited.blocks.filter((b) => b.type === "tool.call" && b.status === "failed").length).toBe(2);
    expect(events(edited).filter((e) => e.kind === "failed").map((e) => e.request)).toEqual([1]);
    for (const v of [edited, view(FAILED_ENTRIES), ...FIXTURES.map(fixture)]) {
      const calls = failedCallsOf(v.blocks, v.usage.length);
      for (const t of v.turns) expect(calls.filter((c) => c.block.turnIndex === t.index)).toHaveLength(t.tools.failed);
    }
  });

  it("AC-25 a block is added at a request when it is in that request and not in the one before", () => {
    for (const name of FIXTURES) {
      const v = fixture(name);
      for (const u of v.usage) {
        const held = (r: number) => new Set(rowsAt(v.blocks, v.usage[r - 1]!).filter((x) => x.block.type !== "unattributed").map((x) => x.block.id));
        const now = held(u.request);
        const before = u.request > 1 ? held(u.request - 1) : new Set<string>();
        const want = [...now].filter((id) => !before.has(id)).sort();
        expect(v.blocks.filter((b) => addedAt(b, u.request)).map((b) => b.id).sort(), `${name} request ${u.request}`).toEqual(want);
      }
    }
  });

  it("AC-25 the table lists only the added blocks of the request on show, largest first", () => {
    const v = view([user("go"), reply([call("c1", "bash", { command: "ls" })], { stopReason: "toolUse" }), result("c1", "x".repeat(500)), reply([call("c2", "read", { path: "a.md" })], { stopReason: "toolUse" }), result("c2", "short"), reply("done")]);
    show(v);
    act(() => setState({ at: 2 }));
    fireEvent.click(screen.getByTestId("added-filter"));
    const titles = within(region("Blocks")).getAllByTestId("table-row").map((r) => r.querySelector("[data-open]")!.getAttribute("data-open"));
    expect(titles).toEqual(["e3:0", "e2:0"]);
    fireEvent.click(screen.getByTestId("added-filter"));
    expect(within(region("Blocks")).getAllByTestId("table-row").length).toBeGreaterThan(2);
  });

  it("AC-19 the page shows the diagnostics when a count is not 0", () => {
    const v = view([user("a"), reply("b")]);
    show(v);
    expect(screen.queryByTestId("diagnostics")).toBeNull();
    cleanup();
    act(() => goHome());
    show({ ...v, diagnostics: { ...v.diagnostics, malformedLines: 2, unknownTypes: { odd: 1 } } });
    expect(screen.getByTestId("diagnostics").textContent).toMatch(/2 lines that pcv could not read.*1 entry of the unknown type odd/);
  });
});

describe("the blocks of an earlier request", () => {
  it("AC-20 the sizes add up to the total of each request, and those of the last one are the sizes of now", () => {
    for (const f of FIXTURES) {
      const v = fixture(f);
      for (const u of v.usage) {
        const rows = rowsAt(v.blocks, u).map((r) => (r.block.type === "unattributed" ? { ...r, block: { ...r.block, id: "unattributed" } } : r));
        expect(Math.abs(rows.reduce((s, r) => s + r.tokens, 0) - u.used), `${f} request ${u.request}`).toBeLessThan(1);
        if (u !== v.usage.at(-1)) continue;
        const now = v.blocks.filter((b) => b.state === "in" || b.state === "leaving");
        expect(rows.map((r) => r.block.id).sort(), f).toEqual(now.map((b) => b.id).sort());
        for (const r of rows) expect(r.tokens, `${f} ${r.block.id}`).toBeCloseTo(now.find((b) => b.id === r.block.id)!.tokens, 3);
      }
    }
  });

  it("AC-20 events: compaction, edit, model change and failed call, each at its request", () => {
    const v = view([
      user("go"), reply([call("c1")], { stopReason: "toolUse" }), result("c1", "bad", { isError: true }), reply("one"), edit("e3", null),
      user("more"), reply("two", { model: "model-b" }), { type: "compaction", summary: "short", firstKeptEntryId: "e6" }, user("again"), reply("three", { model: "model-b" }),
    ]);
    expect(events(v).map((e) => [e.request, e.kind])).toEqual([[1, "failed"], [3, "model"], [3, "edit"], [4, "compact"]]);
    const w = view([user("go"), reply("one"), user("more"), reply("two"), edit("e1", null), user("again"), reply("three")]);
    expect(events(w).map((e) => [e.request, e.kind])).toEqual([[3, "edit"]]);
  });

  it("AC-20 an edit keeps its mark and its count after a later compaction", () => {
    const edits = (v: SessionView) => events(v).filter((e) => e.kind === "edit").map((e) => [e.request, e.text]);
    const before = [user("go"), reply([call("c1")], { stopReason: "toolUse" }), result("c1", "bad", { isError: true }), reply("one"), edit("e3", null), edit("e2", "short"), user("more"), reply("two")];
    expect(edits(view(before))).toEqual([[3, "2 blocks left the context"]]);
    const dropped = [{ type: "compaction", summary: "s", firstKeptEntryId: "e8" }, user("again"), reply("three")];
    expect(edits(view([...before, ...dropped]))).toEqual([[3, "2 blocks left the context"]]);
    expect(edits(fixture("f07-edits")).map(([request]) => request)).toEqual([3, 4, 6]);
  });
});

describe("the session list", () => {
  it("AC-17 a child is below its parent in every order, and is never lost", () => {
    const h = (id: string, at: number, childOf?: string): SessionHeader => ({ id, title: id, model: "m", provider: "p", thinkingLevel: "off", workspace: "/w", live: "idle", lastActivity: new Date(at * 1000).toISOString(), contextTokens: 1, contextPct: null, cost: null, ...(childOf ? { childOf } : {}) });
    const all = [h("a", 1), h("a1", 9, "a"), h("a11", 8, "a1"), h("b", 5), h("lost", 7, "gone"), h("x", 2, "y"), h("y", 3, "x")];
    const b = browse(all, EMPTY_BROWSE, 10_000);
    expect(b.rows.map((s) => s.id)).toEqual(["lost", "b", "a", "a1", "a11", "y", "x"]);
    expect([...b.depth]).toEqual([["a1", 1], ["a11", 2], ["x", 1]]);
    act(() => setState({ sessions: all }));
    render(<App />);
    expect(screen.getByText("a1", { selector: "button" }).closest("tr")!.textContent).toContain("child session");
  });
});

describe("a large session", () => {
  it("AC-20 5,000 blocks and 1,000 requests: few elements, and a delta renders fast", () => {
    const small = view([user("p"), reply([call("c1")], { stopReason: "toolUse" }), result("c1", long(400)), reply("one")]);
    const model = small.blocks.find((b) => b.type === "tool.result")!;
    const blocks: Block[] = Array.from({ length: 5000 }, (_, i) => ({ ...model, id: `b${i}:0`, title: `block ${i}`, tokens: 20, turnIndex: 1 + Math.floor(i / 50), state: "in", spans: [[1 + Math.floor(i / 5), 1000]] }));
    const usageOf = (n: number) => ({ ...small.usage[0]!, request: n, turnIndex: 1 + Math.floor((n - 1) / 10), used: n * 100, promptTokens: n * 100, byType: { "tool.result": n * 100 } });
    const v: SessionView = { ...small, blocks, usage: Array.from({ length: 1000 }, (_, i) => usageOf(i + 1)), turns: Array.from({ length: 100 }, (_, i) => ({ ...small.turns[0]!, index: i + 1, requests: 10 })) };
    show(v);
    expect(screen.getAllByTestId("table-row").length).toBeLessThan(60);
    expect(document.querySelectorAll("*").length).toBeLessThan(4000);
    const times = Array.from({ length: 15 }, (_, i) => {
      const from = performance.now();
      send({ kind: "delta", data: { seq: i + 2, added: [{ ...blocks[0]!, id: `new${i}:0`, state: "waiting", spans: [] }], updated: [blocks[1]!], removed: [], usage: [usageOf(1001 + i)] } });
      return performance.now() - from;
    }).sort((a, b) => a - b);
    console.info(`delta, median ${times[7]!.toFixed(1)} ms`);
    // Loose on purpose: jsdom is slow, and other tests run at the same time.
    expect(times[7]!).toBeLessThan(250);
  });
});
