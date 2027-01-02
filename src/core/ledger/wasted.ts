// Wasted requests (contract section 6, D-53): a request whose calls only repeat calls that failed in the
// request before it, in the same turn.
import type { Provenance, WastedSummary } from "../types.js";
import type { PathBlocks } from "./blocks.js";
import { spendOf, sumCosts } from "./cost.js";
import type { Request } from "./requests.js";

const RANK: Provenance[] = ["reported", "derived", "estimated"];
const weaker = (a: Provenance | null, b: Provenance): Provenance => (a === null || RANK.indexOf(b) > RANK.indexOf(a) ? b : a);

/** Marks each wasted request on its usage point, and gives their sum. */
export function markWasted(requests: readonly Request[], { callsOf }: Pick<PathBlocks, "callsOf">): WastedSummary {
  const out: WastedSummary = { requests: 0, tokens: 0, provenance: null, share: null, cost: 0, costProvenance: "reported" };
  const spends = [];
  let all = 0;
  for (const [i, r] of requests.entries()) {
    all += r.point.used;
    const before = requests[i - 1];
    if (!before || before.point.turnIndex !== r.point.turnIndex) continue;
    const failed = new Set((callsOf.get(before.entry) ?? []).filter((h) => h.status === "failed").map((h) => h.piece.call!.digest));
    const calls = callsOf.get(r.entry) ?? [];
    if (!failed.size || !calls.length || !calls.every((h) => failed.has(h.piece.call!.digest))) continue;
    r.point.wasted = true;
    out.requests += 1;
    out.tokens += r.point.used;
    out.provenance = weaker(out.provenance, r.point.promptProvenance);
    spends.push(spendOf(r.entry.usage));
  }
  if (out.requests) {
    out.share = all > 0 ? (out.tokens / all) * 100 : null;
    const cost = sumCosts(spends);
    out.cost = cost?.total ?? null;
    out.costProvenance = cost?.provenance ?? null;
  }
  return out;
}
