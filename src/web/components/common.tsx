// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Shared building blocks: the part mark, event and status marks, and numbers with their provenance.
import { useEffect, useRef, useState, type JSX, type RefObject } from "react";
import type { Aspect, Block, CostProvenance, FailureCause, Provenance } from "../../core/types.js";
import { fmtCost, fmtTokens, PROVENANCE } from "../lib/format.js";
import { GAP_LABEL, GAP_TYPE, type EventKind } from "../lib/moment.js";
import { partColor } from "../lib/parts.js";
import { useStore } from "../lib/store.js";

/** The width of an element, kept up to date. `initial` is the width before the first measurement. */
export function useWidth(initial: number): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((es) => {
      const width = es[0]?.contentRect.width ?? 0;
      if (width > 50) setW(Math.floor(width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Draw this component again when the number style changes. The formatters read the style themselves. */
export function useNumberStyle(): void {
  useStore((s) => s.numberStyle);
}

/** The color of a part. A label always stands next to it. */
export function Sw({ part }: { part: Aspect }): JSX.Element {
  return <span className="sw" style={{ background: partColor(part) }} aria-hidden="true" />;
}

const line = { fill: "none", stroke: "currentColor" } as const;

/** The mark of an event. Shape tells them apart, not only color. */
export const GLYPH: Record<EventKind, JSX.Element> = {
  failed: <path d="M-4.5,-4.5L4.5,4.5M4.5,-4.5L-4.5,4.5" strokeWidth={2.2} strokeLinecap="round" {...line} />,
  repeat: <path d="M4.5,-1.5A4.5,4.5,0,1,0,3,3.4M4.5,-5V-1.5H1" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...line} />,
  compact: <path d="M-4.5,-5L0,-1.2L4.5,-5M-4.5,5L0,1.2L4.5,5" strokeWidth={1.6} {...line} />,
  edit: <path d="M-4.5,4.5L-3.5,1L2.5,-5L5,-2.5L-1,3.5Z" strokeWidth={1.5} strokeLinejoin="round" {...line} />,
  model: <path d="M0,-5L5,0L0,5L-5,0Z" strokeWidth={1.5} {...line} />,
};

export const EVENT_LABEL: Record<EventKind, string> = { failed: "Failed call", repeat: "Wasted request", compact: "Compaction", edit: "Context edit", model: "Model change" };

export function Gly({ k }: { k: EventKind }): JSX.Element {
  return <svg className="gly" viewBox="-6 -6 12 12" width={12} height={12} data-kind={k} aria-hidden="true">{GLYPH[k]}</svg>;
}

const STATUS = { ok: ["✓", "ok"], failed: ["✕", "failed"], missing: ["?", "no result"], pending: ["…", "running"] } as const;

export function Status({ status, count }: { status: keyof typeof STATUS; count?: number }): JSX.Element {
  const [mark, text] = STATUS[status];
  return <span className="st" data-status={status}><span aria-hidden="true">{mark}</span> {count !== undefined && `${count.toLocaleString("en-US")} `}{text}</span>;
}

/** A token or character count. An estimate starts with "~". */
export function Tok({ v, p }: { v: number; p: Provenance }): JSX.Element {
  return <span className="tok" data-provenance={p} data-tip={PROVENANCE[p].help}>{p === "estimated" && v !== 0 && "~"}{fmtTokens(v)}</span>;
}

const COST_HELP: Record<CostProvenance, string> = {
  reported: "Reported by the provider",
  estimated: "Estimated: pi works out the cost from list prices",
};

/** A cost in US dollars. An estimate starts with "~". */
export function CostText({ usd, provenance, partial = false }: { usd: number | null | undefined; provenance: CostProvenance | null | undefined; partial?: boolean }): JSX.Element {
  if (typeof usd !== "number") return <span className="hint">not recorded</span>;
  return (
    <span className="tok" data-tip={usd && provenance ? COST_HELP[provenance] : undefined}>
      {usd !== 0 && provenance === "estimated" && "~"}{fmtCost(usd)}
      {partial && <span className="tag" data-tip="Some usage has no recorded cost, so this total is too low">partial</span>}
    </span>
  );
}

/** The label of a failed bash call that printed something. The call stays failed. */
export const CAUSE_TEXT: Record<FailureCause, string> = { race: "race", schema: "bad arguments", dependency: "missing dependency", "exit-output": "exit code", other: "other" };
export const CAUSE_TIP: Record<FailureCause, string> = {
  race: "Another call of the same reply writes this file. pi runs them at the same time, so the read came first. The same read passed in the next request",
  schema: "The arguments do not fit the schema of the tool, so the tool did not run",
  dependency: "A module, package or command is not installed",
  "exit-output": "Only the exit code says that it failed. The command printed output, which can still be useful",
  other: "No rule of pcv fits this failure",
};

export const exitLabel = (b: Block): string | undefined => (b.call?.exitWithOutput === undefined ? undefined : `exit ${b.call.exitWithOutput}, has output`);

export const blockTitle = (b: Block): string => (b.type === GAP_TYPE ? GAP_LABEL : b.title || b.type);

/** A row of buttons of which one is on. */
export function Seg<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: readonly { id: T; label: string; tip?: string }[]; onChange: (v: T) => void; testId?: string }): JSX.Element {
  return (
    <div className="seg" role="group" aria-label={label} data-testid={testId}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} data-tip={o.tip} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}
