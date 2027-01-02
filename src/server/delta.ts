// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Snapshots and deltas from session views. A delta carries only what changed since the last one:
// blocks by id, turns by index and usage points by request (the client merges them).
import type { Block, Delta, SessionHeader, SessionView, Snapshot } from "../core/types.js";

const key = (b: unknown) => JSON.stringify(b);

/** What the clients have: the JSON of each part of the last view. The maps keep the order of the view. */
export interface Sent {
  session: string;
  blocks: Map<string, string>;
  window: string;
  turns: Map<number, string>;
  usage: Map<number, string>;
  wasted: string;
  cost: string;
  branches: string;
  diagnostics: string;
}

export function remember(v: SessionView): Sent {
  return {
    session: key(v.session),
    blocks: new Map(v.blocks.map((b) => [b.id, key(b)])),
    window: key(v.window),
    turns: new Map(v.turns.map((t) => [t.index, key(t)])),
    usage: new Map(v.usage.map((u) => [u.request, key(u)])),
    wasted: key(v.wasted),
    cost: key(v.cost),
    branches: key(v.branches),
    diagnostics: key(v.diagnostics),
  };
}

export function snapshotOf(header: SessionHeader, v: SessionView, seq: number): Snapshot {
  return { ...v, session: header, seq };
}

function changed<T, K>(items: T[], idOf: (t: T) => K, prev: Map<K, string>, next: Map<K, string>): T[] {
  return items.filter((t) => prev.get(idOf(t)) !== next.get(idOf(t)));
}

/** Is `next` the surviving ids of `prev` in the same order, then new ids? A client can only merge that. */
function appendOnly<K>(prev: Map<K, string>, next: K[]): boolean {
  const now = new Set(next);
  const kept = [...prev.keys()].filter((id) => now.has(id));
  return kept.every((id, i) => next[i] === id);
}

/**
 * The delta from `prev` to `v`, whose JSON is `next`, or null when nothing changed. "resync" when a delta cannot say it: a
 * block moved, or a turn or a request is gone, for example after a branch. Then a snapshot is needed.
 */
export function diff(prev: Sent, next: Sent, v: SessionView, seq: number): Delta | "resync" | null {
  const ids = [...next.blocks.keys()];
  const turnIds = [...next.turns.keys()];
  const requests = [...next.usage.keys()];
  const gone = <K>(before: Map<K, string>, now: K[]): K[] => {
    const set = new Set(now);
    return [...before.keys()].filter((id) => !set.has(id));
  };
  if (gone(prev.turns, turnIds).length || gone(prev.usage, requests).length) return "resync";
  if (!appendOnly(prev.blocks, ids) || !appendOnly(prev.turns, turnIds) || !appendOnly(prev.usage, requests)) return "resync";

  const added: Block[] = [];
  const updated: Block[] = [];
  for (const b of changed(v.blocks, (x) => x.id, prev.blocks, next.blocks)) (prev.blocks.has(b.id) ? updated : added).push(b);
  const d: Delta = { seq, added, updated, removed: gone(prev.blocks, ids) };
  if (next.session !== prev.session) d.session = v.session;
  if (next.window !== prev.window) d.window = v.window;
  const turns = changed(v.turns, (t) => t.index, prev.turns, next.turns);
  if (turns.length) d.turns = turns;
  const usage = changed(v.usage, (u) => u.request, prev.usage, next.usage);
  if (usage.length) d.usage = usage;
  if (next.wasted !== prev.wasted) d.wasted = v.wasted;
  if (next.cost !== prev.cost) d.cost = v.cost;
  if (next.branches !== prev.branches) d.branches = v.branches;
  if (next.diagnostics !== prev.diagnostics) d.diagnostics = v.diagnostics;
  const same = !added.length && !updated.length && !d.removed.length && Object.keys(d).length === 4;
  return same ? null : d;
}
