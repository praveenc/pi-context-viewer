// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SessionHeader } from "../../src/core/types.js";
import { diff, remember, snapshotOf } from "../../src/server/delta.js";
import { follow } from "../../src/web/lib/api.js";
import { clearQueue, enqueue, getState } from "../../src/web/lib/store.js";
import { viewOf } from "../helpers/fake-adapter.js";
import { toText } from "../helpers/store.js";

let frame: () => void = () => undefined;
beforeEach(() => vi.stubGlobal("requestAnimationFrame", (fn: () => void) => ((frame = fn), 1)));
afterEach(() => vi.unstubAllGlobals());

it("AC-09 a queued event of a closed stream does not reach the next session", () => {
  const before = getState();
  enqueue({ kind: "progress", data: { loadedBytes: 1, totalBytes: 2 } });
  clearQueue();
  frame();
  expect(getState()).toBe(before);
  enqueue({ kind: "progress", data: { loadedBytes: 1, totalBytes: 2 } });
  frame();
  expect(getState().progress).toEqual({ loadedBytes: 1, totalBytes: 2 });
});

it("AC-09 a delta with new session fields changes the header and keeps the live figures", () => {
  const v = viewOf(toText([{ k: "meta", title: "Old" }, { k: "user", text: "hello" }, { k: "reply", items: [], usd: 0.5 }]));
  const header: SessionHeader = { id: "s", ...v.session, live: "live", lastActivity: "", contextTokens: 1, contextPct: 1, cost: null };
  enqueue({ kind: "snapshot", data: snapshotOf(header, v, 1) });
  const sent = remember(v);
  expect(diff(sent, remember(v), v, 2)).toBeNull();
  const next = { ...v, session: { ...v.session, title: "New", thinkingLevel: "low" } };
  const d = diff(sent, remember(next), next, 2);
  if (d === null || d === "resync") throw new Error("expected a delta");
  expect(Object.keys(d).sort()).toEqual(["added", "removed", "seq", "session", "updated"]);
  enqueue({ kind: "delta", data: d });
  frame();
  expect(getState().data!.header).toMatchObject({ id: "s", title: "New", thinkingLevel: "low", model: "demo-model", live: "live", contextTokens: v.window.usedTokens, contextPct: v.window.usagePercentage, cost: { total: 0.5 } });
});

it("AC-09 a refused stream marks the session missing, and a lost connection does not", () => {
  class FakeSource extends EventTarget {
    static readonly CLOSED = 2;
    readyState = 0;
    static last: FakeSource;
    constructor() { super(); FakeSource.last = this; }
    close(): void { this.readyState = 2; }
  }
  vi.stubGlobal("EventSource", FakeSource);
  vi.stubGlobal("window", { setInterval: () => 1, clearInterval: () => undefined });
  follow("no-such-session");
  const last = FakeSource.last;
  last.dispatchEvent(new Event("error"));
  expect(getState().stream).toBe("connecting");
  last.readyState = 2;
  last.dispatchEvent(new Event("error"));
  expect(getState().stream).toBe("missing");
});
