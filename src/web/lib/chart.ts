// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Pure helpers of the context chart. No DOM.
import type { UsagePoint } from "./moment.js";

/** The end of a token axis: a round number times a power of ten. */
export function niceTop(max: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return ([1, 1.5, 2, 3, 4, 5, 6, 8].find((s) => s * p >= max) ?? 10) * p;
}

/** Requests that one column stands for, so a column is never thinner than `minWidth` px. */
export function binSize(requests: number, width: number, minWidth = 3): number {
  return Math.max(1, Math.ceil((requests * minWidth) / Math.max(1, width)));
}

/** The index of the request that each column shows: the one with the most tokens. */
export function columnsOf(usage: UsagePoint[], bin: number): number[] {
  const out: number[] = [];
  for (let from = 0; from < usage.length; from += bin) {
    let best = from;
    for (let i = from + 1; i < Math.min(usage.length, from + bin); i++) if (usage[i]!.used > usage[best]!.used) best = i;
    out.push(best);
  }
  return out;
}
