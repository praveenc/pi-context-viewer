// The findings of `pcv report` (spec 7.1, D-54): a session view in, a plain JSON value out. Every string
// that comes from a session goes through the redaction again, because an agent sends the report to a
// model provider. The report holds no block content.
import { redactText } from "../redact/index.js";
import { DEFAULT_RATIO, estimatorFor } from "../tokens/index.js";
import type { Block, FailureCause, SessionHeader, SessionView } from "../types.js";

const REPORT_SCHEMA = 1;

const safe = (s: string): string => redactText(s).text;
const round = (n: number): number => Math.round(n * 100) / 100;
const usd = (n: number | null | undefined): number | null => (n === null || n === undefined ? null : Math.round(n * 1e6) / 1e6);
const GAP = "unattributed";

/** The request whose reply made a call: the call is first in the window of the request after it. */
function requestOf(b: Block, requests: number): number | null {
  const first = b.spans[0]?.[0] ?? (b.state === "waiting" ? requests + 1 : 0);
  return first > 1 ? first - 1 : null;
}

interface FailedCallFinding {
  block: string;
  request: number | null;
  turn: number | null;
  tool: string;
  target: string;
  reason: string;
  cause: FailureCause | null;
  raceWith?: { block: string; tool: string };
  next?: { same: boolean };
}

interface SessionReport {
  schema: number;
  pcv: string;
  session: { id: string; title: string; workspace: string; model: string; requests: number; usedTokens: number; cost: number | null; costProvenance: string | null };
  wasted: { requests: number; tokens: number; share: number | null; cost: number | null; list: { request: number; turn: number; tokens: number; repeats: string[] }[] };
  failedCalls: { total: number; byCause: Partial<Record<FailureCause, number>>; list: FailedCallFinding[] };
  largestBlocks: { block: string; type: string; part: string; title: string; tokens: number; state: string; firstRequest: number | null }[];
  repeatedReads: { path: string; reads: number; tokens: number; blocks: string[] }[];
  diagnostics: { malformedLines: number };
}

const isOriginalCall = (b: Block): boolean => b.type === "tool.call" && b.call?.id === b.id;

export function sessionReport(header: SessionHeader, v: SessionView, top: number, version: string): SessionReport {
  const byId = new Map(v.blocks.map((b) => [b.id, b]));
  const calls = v.blocks.filter(isOriginalCall);
  const failed = calls.filter((b) => b.status === "failed");
  const byCause: SessionReport["failedCalls"]["byCause"] = {};
  for (const b of failed) if (b.call?.cause) byCause[b.call.cause] = (byCause[b.call.cause] ?? 0) + 1;

  // The calls of each request's reply, to name what a wasted request repeated.
  const callsByRequest = new Map<number, Block[]>();
  for (const b of calls) {
    const r = requestOf(b, v.usage.length);
    if (r !== null) callsByRequest.set(r, [...(callsByRequest.get(r) ?? []), b]);
  }

  const results = new Map<string, Block[]>(); // by call id: the result blocks of a call
  for (const b of v.blocks) if (b.type !== "tool.call" && b.call) results.set(b.call.id, [...(results.get(b.call.id) ?? []), b]);
  const reads = new Map<string, { reads: number; tokens: number; blocks: string[] }>();
  for (const b of calls) {
    if (b.call?.tool !== "read" || b.status !== "ok") continue;
    const path = b.call.target; // the path as written, redacted and cut like a title
    const g = reads.get(path) ?? { reads: 0, tokens: 0, blocks: [] };
    g.reads += 1;
    g.blocks.push(b.id);
    // The raw estimate: a block that is out has 0 tokens now, so its characters give the size.
    // shortcut: an image in a read result counts 0 here, not 1200; add it when reads of images matter.
    for (const r of results.get(b.id) ?? []) g.tokens += estimatorFor(header.model).estimate(r.chars, { model: header.model, ratio: DEFAULT_RATIO });
    reads.set(path, g);
  }

  return {
    schema: REPORT_SCHEMA,
    pcv: version,
    session: {
      id: header.id, title: safe(header.title), workspace: safe(header.workspace), model: header.model,
      requests: v.usage.length, usedTokens: round(v.window.usedTokens), cost: usd(v.cost?.total), costProvenance: v.cost?.provenance.total ?? null,
    },
    wasted: {
      requests: v.wasted.requests, tokens: round(v.wasted.tokens), share: v.wasted.share === null ? null : round(v.wasted.share), cost: usd(v.wasted.cost),
      list: v.usage.filter((u) => u.wasted).sort((a, b) => b.used - a.used).slice(0, top).map((u) => ({ request: u.request, turn: u.turnIndex, tokens: round(u.used), repeats: (callsByRequest.get(u.request) ?? []).map((b) => b.id) })),
    },
    failedCalls: {
      total: failed.length,
      byCause,
      list: failed.slice(0, top).map((b): FailedCallFinding => {
        const c = b.call!;
        const writer = c.raceWith === undefined ? undefined : byId.get(c.raceWith);
        return {
          block: b.id, request: requestOf(b, v.usage.length), turn: b.turnIndex ?? null, tool: c.tool, target: safe(c.target), reason: safe(c.reason ?? ""), cause: c.cause ?? null,
          ...(writer?.call ? { raceWith: { block: writer.id, tool: writer.call.tool } } : {}),
          ...(c.next ? { next: { same: c.next.same } } : {}),
        };
      }),
    },
    largestBlocks: v.blocks.filter((b) => b.state === "in" || b.state === "leaving").sort((a, b) => b.tokens - a.tokens).slice(0, top).map((b) => ({
      block: b.id, type: b.type, part: b.aspect, title: b.type === GAP ? "Not explained by the session file" : safe(b.title), tokens: round(b.tokens), state: b.state, firstRequest: b.spans[0]?.[0] ?? null,
    })),
    repeatedReads: [...reads].filter(([, g]) => g.reads > 1).sort((a, b) => b[1].tokens - a[1].tokens).slice(0, top).map(([path, g]) => ({ path: safe(path), reads: g.reads, tokens: round(g.tokens), blocks: g.blocks })),
    diagnostics: { malformedLines: v.diagnostics.malformedLines },
  };
}

/** A fork copies the entries of its parent with their ids and timestamps, so the two give the key (D-54). */
const keyOf = (id: string, timestamp: string | undefined): string => `${id}\u0000${timestamp ?? ""}`;

interface PeriodReport {
  schema: number;
  pcv: string;
  since: string;
  sessions: number;
  requests: number;
  wasted: { requests: number; tokens: number; share: number | null; sessions: number };
  failedCalls: { total: number; byCause: Partial<Record<FailureCause, number>>; byTool: Record<string, number>; raceWriters: Record<string, number> };
  topSessions: { id: string; title: string; wastedTokens: number; failedCalls: number }[];
  repeatedReads: { path: string; sessions: number; reads: number }[];
}

export interface PeriodSession {
  header: SessionHeader;
  view: SessionView;
}

/** The sum over the sessions of a period. An entry that another session already counted does not count again. */
export function periodReport(list: readonly PeriodSession[], since: string, top: number, version: string): PeriodReport {
  const seen = new Set<string>();
  const first = (key: string): boolean => (seen.has(key) ? false : (seen.add(key), true));
  const out: PeriodReport = {
    schema: REPORT_SCHEMA, pcv: version, since, sessions: list.length, requests: 0,
    wasted: { requests: 0, tokens: 0, share: null, sessions: 0 },
    failedCalls: { total: 0, byCause: {}, byTool: {}, raceWriters: {} },
    topSessions: [], repeatedReads: [],
  };
  let used = 0;
  const reads = new Map<string, { sessions: Set<string>; reads: number }>();
  const tops: PeriodReport["topSessions"] = [];
  for (const s of list) {
    const { view: v, header } = s;
    const byId = new Map(v.blocks.map((b) => [b.id, b]));
    let wastedTokens = 0;
    let failedCalls = 0;
    for (const u of v.usage) {
      if (!first(`r:${keyOf(u.entryId, u.timestamp)}`)) continue;
      out.requests += 1;
      used += u.used;
      if (u.wasted) {
        out.wasted.requests += 1;
        out.wasted.tokens += u.used;
        wastedTokens += u.used;
      }
    }
    for (const b of v.blocks) {
      if (!isOriginalCall(b)) continue;
      // A block id holds the id of its entry.
      if (!first(`c:${keyOf(b.id, b.timestamp)}`)) continue;
      if (b.call?.tool === "read" && b.status === "ok") {
        const path = safe(b.call.target);
        const g = reads.get(path) ?? { sessions: new Set<string>(), reads: 0 };
        g.reads += 1;
        g.sessions.add(header.id);
        reads.set(path, g);
      }
      if (b.status !== "failed") continue;
      failedCalls += 1;
      out.failedCalls.total += 1;
      const c = b.call!;
      if (c.cause) out.failedCalls.byCause[c.cause] = (out.failedCalls.byCause[c.cause] ?? 0) + 1;
      out.failedCalls.byTool[c.tool] = (out.failedCalls.byTool[c.tool] ?? 0) + 1;
      const writer = c.raceWith === undefined ? undefined : byId.get(c.raceWith)?.call?.tool;
      if (writer) out.failedCalls.raceWriters[writer] = (out.failedCalls.raceWriters[writer] ?? 0) + 1;
    }
    if (wastedTokens > 0) out.wasted.sessions += 1;
    if (wastedTokens > 0 || failedCalls > 0) tops.push({ id: header.id, title: safe(header.title), wastedTokens: round(wastedTokens), failedCalls });
  }
  out.wasted.tokens = round(out.wasted.tokens);
  out.wasted.share = used > 0 ? round((out.wasted.tokens / used) * 100) : null;
  out.topSessions = tops.sort((a, b) => b.wastedTokens - a.wastedTokens || b.failedCalls - a.failedCalls).slice(0, top);
  out.repeatedReads = [...reads].map(([path, g]) => ({ path, sessions: g.sessions.size, reads: g.reads })).filter((g) => g.reads > 1)
    .sort((a, b) => b.reads - a.reads || b.sessions - a.sessions).slice(0, top);
  return out;
}
