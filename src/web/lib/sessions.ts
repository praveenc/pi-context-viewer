// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The session list on the home page: filters, facet counts and sort, as pure functions so
// they can be unit-tested without a browser.
import type { LiveState, SessionHeader } from "../../core/types.js";

export type StateFilter = "all" | LiveState;
export type Since = "any" | "1h" | "24h" | "7d" | "30d";
export type SortKey = "started" | "updated" | "title" | "context" | "cost";

export interface BrowseFilters {
  q: string;
  folder: string;
  state: StateFilter;
  since: Since;
  showEmpty: boolean;
  sort: SortKey;
  desc: boolean;
}

export const EMPTY_BROWSE: BrowseFilters = { q: "", folder: "", state: "all", since: "any", showEmpty: false, sort: "started", desc: true };

const SINCE_MS: Record<Since, number> = { any: Infinity, "1h": 3_600_000, "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000 };

/** A session with no model request recorded: no context figure, and no cost or a sum over no entries (0). */
function isEmpty(s: SessionHeader): boolean {
  return s.contextTokens === null && s.contextPct === null && (s.cost === null || (s.cost.total === 0 && !s.cost.partial));
}

/** When the session was launched: its createdAt, or its last activity when the file has none. 0 when no date can be read. */
export function startedAt(s: SessionHeader): number {
  return Date.parse(s.createdAt ?? "") || Date.parse(s.lastActivity) || 0;
}

/** The last two folder names of a path, for a narrow column. The full path goes in the title. */
export function shortPath(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return p;
  return `…/${parts.slice(-2).join("/")}`;
}

function matches(s: SessionHeader, f: BrowseFilters, now: number, skip?: keyof BrowseFilters): boolean {
  if (!f.showEmpty && isEmpty(s)) return false;
  if (skip !== "folder" && f.folder && s.workspace !== f.folder) return false;
  if (skip !== "state" && f.state !== "all" && s.live !== f.state) return false;
  if (f.since !== "any" && now - Date.parse(s.lastActivity) > SINCE_MS[f.since]) return false;
  const q = f.q.trim().toLowerCase();
  if (q) {
    const hay = `${s.title}\n${s.id}\n${s.provider}\n${s.model}\n${s.workspace}`.toLowerCase();
    if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

function compare(a: SessionHeader, b: SessionHeader, f: BrowseFilters): number {
  const t = (s: SessionHeader) => Date.parse(s.lastActivity) || 0;
  const dir = f.desc ? -1 : 1;
  switch (f.sort) {
    case "started":
      // The default: the session launched last comes first.
      return dir * (startedAt(a) - startedAt(b)) || t(b) - t(a);
    case "updated":
      return dir * (t(a) - t(b));
    case "title":
      return dir * (a.title || a.id).localeCompare(b.title || b.id);
    case "context":
      return dir * ((a.contextPct ?? -1) - (b.contextPct ?? -1) || (a.contextTokens ?? -1) - (b.contextTokens ?? -1)) || t(b) - t(a);
    case "cost":
      return dir * ((a.cost?.total ?? -1) - (b.cost?.total ?? -1)) || t(b) - t(a);
  }
}

interface Browse {
  rows: SessionHeader[];
  /** How deep a row is below its parent. A row that is not here is at the top. */
  depth: Map<string, number>;
  /** Sessions after the empty-session rule, before any other filter. */
  total: number;
  hiddenEmpty: number;
  folders: [string, number][];
  states: Record<StateFilter, number>;
}

/** Put each child below its parent. A child whose parent is not in the list stays at the top. */
function nest(sorted: SessionHeader[]): Pick<Browse, "rows" | "depth"> {
  const ids = new Set(sorted.map((s) => s.id));
  const children = new Map<string, SessionHeader[]>();
  const top: SessionHeader[] = [];
  for (const s of sorted) {
    if (s.childOf === undefined || s.childOf === s.id || !ids.has(s.childOf)) top.push(s);
    else children.set(s.childOf, [...(children.get(s.childOf) ?? []), s]);
  }
  const rows: SessionHeader[] = [];
  const depth = new Map<string, number>();
  const seen = new Set<string>();
  const add = (s: SessionHeader, d: number): void => {
    if (seen.has(s.id)) return;
    seen.add(s.id);
    rows.push(s);
    if (d > 0) depth.set(s.id, d);
    for (const c of children.get(s.id) ?? []) add(c, d + 1);
  };
  for (const s of top) add(s, 0);
  // Sessions that name each other as parent have no top. They must not disappear.
  for (const s of sorted) add(s, 0);
  return { rows, depth };
}

/** Filter and sort the list. Each facet counts the sessions that match every other filter. */
export function browse(all: SessionHeader[], f: BrowseFilters, now = Date.now()): Browse {
  const count = (skip: keyof BrowseFilters, key: (s: SessionHeader) => string) => {
    const m = new Map<string, number>();
    for (const s of all) if (matches(s, f, now, skip)) m.set(key(s), (m.get(key(s)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const states: Record<StateFilter, number> = { all: 0, live: 0, recent: 0, idle: 0 };
  for (const s of all) {
    if (!matches(s, f, now, "state")) continue;
    states.all += 1;
    states[s.live] += 1;
  }
  return {
    ...nest(all.filter((s) => matches(s, f, now)).sort((a, b) => compare(a, b, f))),
    total: all.filter((s) => f.showEmpty || !isEmpty(s)).length,
    hiddenEmpty: f.showEmpty ? 0 : all.filter(isEmpty).length,
    folders: count("folder", (s) => s.workspace),
    states,
  };
}

export function isFiltered(f: BrowseFilters): boolean {
  return Boolean(f.q || f.folder || f.state !== "all" || f.since !== "any");
}
