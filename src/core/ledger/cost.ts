// Cost sums (contract section 11).
import type { Cost, SessionView } from "../types.js";
import type { Entry, Usage } from "./entry.js";

/** The cost of one entry. `cost` is null when it is not recorded. */
interface Spend {
  cost: Cost | null;
  hasTokens: boolean;
}

const PARTS = ["input", "output", "cacheRead", "cacheWrite", "total"] as const;
const zero = (provenance: Cost["provenance"]): Cost => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, provenance });

export function spendOf(u: Usage | undefined): Spend {
  if (!u) return { cost: null, hasTokens: false };
  const cost = u.cost ?? zero("estimated");
  return { cost: cost.total === 0 && u.hasTokens ? null : cost, hasTokens: u.hasTokens };
}

export function sumCosts(list: readonly Spend[]): Cost | null {
  if (list.some((s) => !s.cost) && !list.some((s) => s.cost && s.hasTokens)) return null;
  const sum = zero("reported");
  for (const { cost } of list) {
    if (!cost) continue;
    for (const k of PARTS) sum[k] += cost[k];
    if (cost.total > 0 && cost.provenance === "estimated") sum.provenance = "estimated";
  }
  return sum;
}

const isExtra = (e: Entry): boolean => e.usage !== undefined && ["result", "compaction", "branch", "usage"].includes(e.kind);

export function sessionCost(entries: Iterable<Entry>, replaced: readonly Entry[], path: ReadonlySet<Entry>): NonNullable<SessionView["cost"]> {
  const active: Spend[] = [];
  const other: Spend[] = [];
  const extra: Spend[] = [];
  // A replaced entry is never on the active path.
  for (const e of [...entries, ...replaced]) {
    if (e.kind === "assistant") (path.has(e) ? active : other).push(spendOf(e.usage));
    else if (isExtra(e)) extra.push(spendOf(e.usage));
  }
  const all = [...active, ...other, ...extra];
  const sums = { activePath: sumCosts(active), otherBranches: sumCosts(other), extra: sumCosts(extra), total: sumCosts(all) };
  return {
    activePath: sums.activePath?.total ?? null,
    otherBranches: sums.otherBranches?.total ?? null,
    extra: sums.extra?.total ?? null,
    total: sums.total?.total ?? null,
    provenance: {
      activePath: sums.activePath?.provenance ?? null,
      otherBranches: sums.otherBranches?.provenance ?? null,
      extra: sums.extra?.provenance ?? null,
      total: sums.total?.provenance ?? null,
    },
    partial: all.some((s) => !s.cost),
  };
}
