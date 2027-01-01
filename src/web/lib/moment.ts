// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// What the page shows for one request: the blocks that it held with their size then, and the events
// that the chart marks. Pure functions, so they are tested without a browser.
import type { Aspect, Block, SessionView } from "../../core/types.js";

export type UsagePoint = SessionView["usage"][number];

export const GAP_TYPE = "unattributed";
export const GAP_LABEL = "Not explained by the session file";

/** A block with its size at the request on show. */
export interface Row {
  block: Block;
  tokens: number;
  ofUsed: number | null;
  ofWindow: number | null;
  /** False for the gap of an earlier request: the view has no block for it. */
  opens: boolean;
}

export const rowNow = (block: Block): Row => ({ block, tokens: block.tokens, ofUsed: block.pctOfUsed, ofWindow: block.pctOfWindow, opens: true });

const holds = (b: Block, request: number): boolean => b.spans.some(([from, to]) => from <= request && request <= to);

/**
 * The blocks of an earlier request. A usage point has the tokens per block type. The estimate of a
 * block is linear in its characters and all blocks of a request have one scale, so the blocks of a
 * type share its tokens by characters. Images have no characters and one fixed size: they share equally.
 */
export function rowsAt(blocks: Block[], u: UsagePoint): Row[] {
  const held = blocks.filter((b) => b.type !== GAP_TYPE && holds(b, u.request));
  const sums = new Map<string, { chars: number; count: number }>();
  for (const b of held) {
    const s = sums.get(b.type);
    if (s) {
      s.chars += b.chars;
      s.count += 1;
    } else sums.set(b.type, { chars: b.chars, count: 1 });
  }
  const row = (block: Block, tokens: number, opens: boolean): Row => ({
    block,
    tokens,
    ofUsed: u.used > 0 ? (tokens / u.used) * 100 : null,
    ofWindow: u.sizeTokens ? (tokens / u.sizeTokens) * 100 : null,
    opens,
  });
  const rows = held.map((b) => {
    const s = sums.get(b.type)!;
    return row(b, (u.byType[b.type] ?? 0) * (s.chars > 0 ? b.chars / s.chars : 1 / s.count), true);
  });
  const gap = u.byType[GAP_TYPE];
  if (gap) {
    rows.push(row({
      id: GAP_TYPE, type: GAP_TYPE, group: "other", aspect: "Other", title: GAP_LABEL, chars: 0, tokens: gap, pctOfWindow: null, pctOfUsed: null,
      provenance: { chars: "derived", tokens: "estimated" }, state: "in", spans: [], meta: {},
    }, gap, false));
  }
  return rows;
}

/** The harness part of each block type. Every type with tokens in a usage point has a block, or is the gap. */
export function partsByType(blocks: Block[]): Map<string, Aspect> {
  const out = new Map<string, Aspect>([[GAP_TYPE, "Other"]]);
  for (const b of blocks) if (!out.has(b.type)) out.set(b.type, b.aspect);
  return out;
}

export function tokensByPart(byType: Record<string, number>, parts: Map<string, Aspect>): Map<Aspect, number> {
  const out = new Map<Aspect, number>();
  for (const [type, v] of Object.entries(byType)) {
    const p = parts.get(type) ?? "Other";
    out.set(p, (out.get(p) ?? 0) + v);
  }
  return out;
}

export type EventKind = "failed" | "compact" | "edit" | "model";

export interface Event {
  kind: EventKind;
  /** The first request with the change. For a failed call: the request whose reply made the call. */
  request: number;
  text: string;
  /** The block of a failed call. */
  block?: string;
}

export interface FailedCall {
  block: Block;
  /** The request whose reply made the call. Absent when the call was in no request and waits for none. */
  request?: number;
}

/** The failed calls in the order of the session. An edited copy of a call is not a call of its own. */
export function failedCallsOf(blocks: Block[], requests: number): FailedCall[] {
  return blocks.filter((b) => b.type === "tool.call" && b.status === "failed" && b.call?.id === b.id).map((block) => {
    // A call is first in the window of the request after the one that made it.
    const first = block.spans[0]?.[0] ?? (block.state === "waiting" ? requests + 1 : 0);
    return first > 1 ? { block, request: first - 1 } : { block };
  });
}

/** The first failed call of each turn. */
export function firstFailedCalls(calls: FailedCall[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const { block: b } of calls) if (b.turnIndex !== undefined && !out.has(b.turnIndex)) out.set(b.turnIndex, b.id);
  return out;
}

/** The events of the session, in request order. */
export function eventsOf(usage: UsagePoint[], blocks: Block[], calls: FailedCall[]): Event[] {
  const out: Event[] = [];
  const failed = new Set(calls.map((c) => c.block));
  for (const { block, request } of calls) if (request !== undefined) out.push({ kind: "failed", request, text: block.title, block: block.id });
  const last = usage.length;
  usage.forEach((u, i) => {
    const before = usage[i - 1];
    if (u.epoch > (before?.epoch ?? 0)) out.push({ kind: "compact", request: u.request, text: "The window was compacted before this request" });
    if (before && (u.model !== before.model || u.provider !== before.provider)) out.push({ kind: "model", request: u.request, text: `${before.model} to ${u.model}` });
  });
  const edits = new Map<number, number>();
  for (const b of blocks) {
    if (b.reason === "edit" && !failed.has(b)) {
      const next = (b.spans.at(-1)?.[1] ?? last) + 1;
      if (next <= last) edits.set(next, (edits.get(next) ?? 0) + 1);
    }
  }
  for (const [request, n] of edits) out.push({ kind: "edit", request, text: `${n} ${n === 1 ? "block" : "blocks"} left the context` });
  return out.sort((a, b) => a.request - b.request);
}
