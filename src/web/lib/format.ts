// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Number and label formatting.
import type { Provenance } from "../../core/types.js";

/** How token and character counts look: 1.2k or 1,234. */
export type NumberStyle = "short" | "full";
let style: NumberStyle = "short";

export function setNumberStyle(s: NumberStyle): void {
  style = s;
}

const fmtFull = (n: number): string => Math.round(n).toLocaleString("en-US");

/** A token or character count. Below 1,000 every digit shows in both styles. */
export function fmtTokens(n: number): string {
  if (n > 0 && n < 0.5) return "<1";
  if (style === "full" || n < 999.5) return fmtFull(n);
  if (n >= 999_500) return `${(n / 1e6).toFixed(2)}M`;
  return `${(n / 1000).toFixed(n >= 99_950 ? 0 : 1)}k`;
}

/** Percentages to two decimals, so a 0.1 change is always visible. */
export function fmtPct(p: number): string {
  if (p === 0) return "0%";
  if (p < 0.01) return "<0.01%";
  return `${p.toFixed(2)}%`;
}

/** US dollars. A small cost keeps more digits. */
export function fmtCost(usd: number): string {
  if (usd > 0 && usd < 0.001) return "<$0.001";
  return `$${usd.toFixed(usd > 0 && usd < 1 ? 3 : 2)}`;
}

export function fmtAgo(iso: string | undefined, now = Date.now()): string {
  const at = Date.parse(iso ?? "");
  if (Number.isNaN(at)) return "—";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `${s} s ago`;
  if (Math.round(s / 60) < 60) return `${Math.round(s / 60)} min ago`;
  if (Math.round(s / 3600) < 24) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function fmtWhen(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export const PROVENANCE: Record<Provenance, { mark: string; help: string }> = {
  reported: { mark: "●", help: "Reported: pi wrote this number" },
  derived: { mark: "◐", help: "Derived: computed from reported numbers" },
  estimated: { mark: "◌", help: "Estimated: worked out from the number of characters" },
};

export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
