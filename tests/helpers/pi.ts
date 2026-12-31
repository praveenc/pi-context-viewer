// Invented pi sessions, for the tests of the adapter and the ledger.
import { piAdapter } from "../../src/core/adapter/pi.js";
import type { SessionReader } from "../../src/core/adapter/adapter.js";
import { tryManifest } from "../../src/core/manifest/index.js";
import { LineFramer } from "../../src/core/tail/framer.js";
import type { Block, SessionHeader, SessionView } from "../../src/core/types.js";
import { toText } from "./store.js";

const m = tryManifest({ schema: 1, types: [], windowSizes: { "model-a": 200_000 } });
if (!m.ok) throw new Error(m.error);

export const open = (): SessionReader => piAdapter.open({ header: {} as SessionHeader, path: "" }, m.compiled);
export const linesOf = (text: string) => new LineFramer().push(Buffer.from(text));

export const HEAD = { type: "session", version: 3, id: "demo-1", timestamp: "2026-03-01T10:00:00.000Z", cwd: "/work/demo" };

export const usage = (input: number, more: object = {}) => ({ input, output: 10, cacheRead: 0, cacheWrite: 0, cost: { input: 0.1, output: 0.1, cacheRead: 0, cacheWrite: 0, total: 0.2 }, ...more });
export const user = (content: unknown) => ({ type: "message", message: { role: "user", content } });
export const reply = (content: unknown, more: object = {}) => ({ type: "message", message: { role: "assistant", content, provider: "provider-x", api: "api-x", model: "model-a", stopReason: "stop", usage: usage(1000), ...more } });
export const call = (id: string, name = "bash", args: object = { command: "ls" }) => ({ type: "toolCall", id, name, arguments: args });
export const result = (toolCallId: string, content: unknown, more: object = {}) => ({ type: "message", message: { role: "toolResult", toolCallId, toolName: "bash", content, isError: false, ...more } });
export const system = (more: object) => ({ type: "message", message: { role: "system", content: "", ...more } });
export const edit = (targetId: string, content: unknown) => ({ type: "context_edit", targetId, replacement: content === null ? null : { content } });

/** Entries in one line: ids e1, e2, …, each the child of the one before. An entry can name its own id and parent. */
export function chain(entries: object[]): object[] {
  let last: string | null = null;
  return entries.map((e, i) => {
    const full = { id: `e${i + 1}`, parentId: last, timestamp: new Date(Date.UTC(2026, 2, 1, 10, 0, i + 1)).toISOString(), ...e };
    last = full.id;
    return full;
  });
}

export function view(entries: object[], head: object = HEAD): SessionView {
  const r = open();
  r.apply(linesOf(toText([head, ...chain(entries)])));
  return r.view();
}

export function block(v: SessionView, id: string): Block {
  const b = v.blocks.find((x) => x.id === id);
  if (!b) throw new Error(`no block ${id} in ${v.blocks.map((x) => x.id).join(" ")}`);
  return b;
}
