// Cost sums (contract section 11).
import type { Cost, SessionView } from "../types.js";
import type { Entry, Usage } from "./entry.js";

/** The cost of one entry. `cost` is null when it is not recorded. */
interface Spend {
  cost: Cost | null;
  hasTokens: boolean;
}

const zero = (): Cost => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 });

export function spendOf(u: Usage | undefined): Spend {
  if (!u) return { cost: null, hasTokens: false };
  const cost = u.cost ?? zero();
  return { cost: cost.total === 0 && u.hasTokens ? null : cost, hasTokens: u.hasTokens };
}

export function sumCosts(list: readonly Spend[]): Cost | null {
  if (list.some((s) => !s.cost) && !list.some((s) => s.cost && s.hasTokens)) return null;
  const sum = zero();
  for (const { cost } of list) if (cost) for (const k of Object.keys(sum) as (keyof Cost)[]) sum[k] += cost[k];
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
  const total = (l: Spend[]): number | null => sumCosts(l)?.total ?? null;
  return { activePath: total(active), otherBranches: total(other), extra: total(extra), total: total(all), partial: all.some((s) => !s.cost) };
}
