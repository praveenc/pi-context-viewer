// Turns of the active path (contract section 10).
import type { SessionView } from "../types.js";
import type { PathBlocks } from "./blocks.js";
import { spendOf, sumCosts } from "./cost.js";
import { isFailed, type Entry, type Piece } from "./entry.js";
import type { Request } from "./requests.js";

type Turn = SessionView["turns"][number];

/** The first line of the prompt that a user entry holds, or the skill that it starts. Redacted. */
function promptLine(pieces: readonly Piece[]): string {
  const p = pieces.find((x) => x.event === "user") ?? pieces.find((x) => x.event === "skill_body");
  return p?.title() ?? "";
}

const GOES_ON = new Set(["toolUse", "deferred"]);
/** Does the agent still work after this message? */
export const isBusyAfter = (e: Entry): boolean => e.kind === "user" || e.kind === "result" || (e.kind === "assistant" && GOES_ON.has(e.stop ?? ""));

export function readTurns(path: readonly Entry[], blocks: PathBlocks, requests: readonly Request[]): Turn[] {
  const groups = new Map<number, Entry[]>();
  path.forEach((e, i) => {
    const t = blocks.turns[i]!;
    const g = groups.get(t);
    if (g) g.push(e);
    else groups.set(t, [e]);
  });
  const lastRequest = new Map<number, Request>();
  const counts = new Map<number, number>();
  for (const r of requests) {
    lastRequest.set(r.point.turnIndex, r);
    counts.set(r.point.turnIndex, (counts.get(r.point.turnIndex) ?? 0) + 1);
  }
  const lastTurn = blocks.turns.at(-1) ?? 0;

  const out: Turn[] = [];
  for (const [index, entries] of groups) {
    const replies = entries.filter((e) => e.kind === "assistant");
    if (index === 0 && !replies.length) continue;
    const results = entries.filter((e) => e.kind === "result");
    const lastMessage = entries.findLast((e) => e.message && e.kind !== "system");
    const ended = index < lastTurn || (lastMessage?.kind === "assistant" && !isBusyAfter(lastMessage));
    const last = lastRequest.get(index);
    const tools: Turn["tools"] = { total: 0, ok: 0, failed: 0, missing: 0, pending: 0 };
    for (const e of replies) {
      for (const h of blocks.of.get(e) ?? []) {
        if (!h.piece.call || !h.status) continue;
        tools.total += 1;
        tools[h.status] += 1;
      }
    }
    out.push({
      index,
      prompt: index === 0 ? "" : promptLine(entries[0]!.pieces),
      startedAt: (index === 0 ? replies[0] : entries[0])?.timestamp,
      endedAt: ended ? replies.at(-1)?.timestamp : undefined,
      stopReason: replies.at(-1)?.stop,
      ended,
      requests: counts.get(index) ?? 0,
      failedAttempts: replies.filter(isFailed).length,
      nestedCalls: results.reduce((n, e) => n + (e.nested?.calls.length ?? 0), 0),
      model: last?.point.model,
      thinkingLevel: last?.point.thinkingLevel,
      cost: sumCosts([...replies.map((e) => spendOf(e.usage)), ...results.filter((e) => e.usage).map((e) => spendOf(e.usage))]),
      contextPct: last?.percent ?? null,
      tools,
    });
  }
  return out;
}
