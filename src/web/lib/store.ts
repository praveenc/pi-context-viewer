// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The UI state: one session's ledger as the stream delivers it, plus view settings.
// Stream events are queued and applied once per animation frame.
import { useSyncExternalStore } from "react";
import { EMPTY_BROWSE, type BrowseFilters } from "./sessions.js";
import { setNumberStyle, type NumberStyle } from "./format.js";
import { headerFigures } from "../../core/header.js";
import { BUILTIN_MANIFEST } from "../../core/manifest/builtin.js";
import type { Aspect, Block, BlockTypeDef, Delta, SessionHeader, SessionView, Snapshot } from "../../core/types.js";

type StreamState = "idle" | "connecting" | "loading" | "live" | "stale" | "missing";

export type Theme = "auto" | "light" | "dark";

export interface SessionData extends Omit<SessionView, "session"> {
  header: SessionHeader;
  /** When the session last changed, in ms since 1970. */
  updatedAt: number;
}

/** Which blocks the table shows. "in" holds the leaving blocks too: they are in the last request. */
export type StateChoice = "in" | "leaving" | "waiting" | "out";

interface BlockFilter {
  state: StateChoice;
  /** Only the blocks that the request on show added: a span of theirs starts there. */
  added?: boolean;
  part?: Aspect;
  turn?: number;
}

/** The view settings of one session. They start again when another session opens. */
export const FRESH_VIEW: Pick<State, "at" | "filter" | "openId"> = { at: undefined, filter: { state: "in" }, openId: undefined };

interface State {
  sessions: SessionHeader[];
  sessionsError?: string;
  currentId?: string;
  data?: SessionData;
  stream: StreamState;
  lastEventAt: number;
  progress?: { loadedBytes: number; totalBytes: number };
  /** Why the server cannot read the open session. */
  problem?: string;
  manifestError?: string;
  viewerVersion?: string;
  /** Block types of the manifest, for their labels and icons. */
  types: Map<string, BlockTypeDef>;
  /** The request on show. Undefined: the last one, also when new ones arrive. */
  at?: number;
  filter: BlockFilter;
  openId?: string;
  pickerOpen: boolean;
  /** Filters of the session list. Kept in memory only. */
  browse: BrowseFilters;
  numberStyle: NumberStyle;
  theme: Theme;
}

const NUMBER_STYLE_KEY = "pcv.numberStyle";
const THEME_KEY = "pcv.theme";

/** Display preferences only. Storage can be blocked; then the choice lasts until the page reloads. */
function readPref(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writePref(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    /* see readPref */
  }
}

let state: State = {
  sessions: [],
  stream: "idle",
  lastEventAt: 0,
  types: new Map(BUILTIN_MANIFEST.types.map((t) => [t.id, t])),
  filter: FRESH_VIEW.filter,
  pickerOpen: false,
  browse: EMPTY_BROWSE,
  numberStyle: initialNumberStyle(),
  theme: initialTheme(),
};

function initialNumberStyle(): NumberStyle {
  const s: NumberStyle = readPref(NUMBER_STYLE_KEY) === "full" ? "full" : "short";
  setNumberStyle(s);
  return s;
}

function showTheme(t: Theme): void {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (t === "auto") delete root.dataset.theme;
  else root.dataset.theme = t;
}

function initialTheme(): Theme {
  const v = readPref(THEME_KEY);
  const t: Theme = v === "light" || v === "dark" ? v : "auto";
  showTheme(t);
  return t;
}

export function chooseNumberStyle(s: NumberStyle): void {
  setNumberStyle(s);
  writePref(NUMBER_STYLE_KEY, s);
  setState({ numberStyle: s });
}

export function chooseTheme(t: Theme): void {
  showTheme(t);
  writePref(THEME_KEY, t);
  setState({ theme: t });
}

export function setFilter(p: Partial<BlockFilter>): void {
  setState((s) => ({ filter: { ...s.filter, ...p } }));
}

/** Show the page as of a request. The last request is "now". */
export function showRequest(request: number): void {
  const last = state.data?.usage.length ?? 0;
  setState({ at: request >= last ? undefined : Math.max(1, request) });
}

const listeners = new Set<() => void>();

export function getState(): State {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}

// ---------- applying stream events ----------

export type StreamEvent =
  | { kind: "snapshot"; data: Snapshot }
  | { kind: "delta"; data: Delta }
  | { kind: "progress"; data: { loadedBytes: number; totalBytes: number } }
  | { kind: "failed"; data: { reason: string } }
  | { kind: "heartbeat"; data: { live: SessionHeader["live"]; loading: boolean } };

function fromSnapshot(s: Snapshot): SessionData {
  const { window, blocks, turns, usage, wasted, cost, branches, diagnostics } = s;
  return { header: s.session, window, blocks, turns, usage, wasted, cost, branches, diagnostics, updatedAt: Date.parse(s.session.lastActivity) };
}

/** Replace items by key and append the new ones. The server sends a snapshot when the order changes. */
function mergeBy<T, K>(list: T[], items: T[] | undefined, key: (t: T) => K): T[] {
  if (!items?.length) return list;
  const idx = new Map(list.map((t, i) => [key(t), i]));
  const out = list.slice();
  for (const it of items) {
    const i = idx.get(key(it));
    if (i === undefined) {
      idx.set(key(it), out.length);
      out.push(it);
    } else out[i] = it;
  }
  return out;
}

function applyDelta(d: SessionData, delta: Delta): SessionData {
  const next: SessionData = { ...d, updatedAt: Date.now() };
  const gone = new Set(delta.removed);
  const kept: Block[] = gone.size ? d.blocks.filter((b) => !gone.has(b.id)) : d.blocks;
  next.blocks = mergeBy(kept, [...delta.updated, ...delta.added], (b) => b.id);
  next.turns = mergeBy(d.turns, delta.turns, (t) => t.index);
  next.usage = mergeBy(d.usage, delta.usage, (u) => u.request);
  if (delta.window) next.window = delta.window;
  if (delta.wasted) next.wasted = delta.wasted;
  if (delta.cost !== undefined) next.cost = delta.cost;
  if (delta.branches) next.branches = delta.branches;
  if (delta.diagnostics) next.diagnostics = delta.diagnostics;
  next.header = { ...d.header, ...delta.session, ...headerFigures(next) };
  return next;
}

let queue: StreamEvent[] = [];
let frame = 0;

/** Queue a stream event; the queue is applied in the next animation frame. */
export function enqueue(e: StreamEvent): void {
  queue.push(e);
  if (!frame) frame = requestAnimationFrame(flushQueue);
}

/** Drop the queued events: they belong to a stream that is closed. */
export function clearQueue(): void {
  queue = [];
}

function flushQueue(): void {
  frame = 0;
  const events = queue;
  queue = [];
  if (!events.length) return;
  let { data, stream, progress, problem } = state;
  for (const e of events) {
    if (e.kind === "snapshot") {
      data = fromSnapshot(e.data);
      stream = "live";
      progress = undefined;
      problem = undefined;
    } else if (e.kind === "failed") {
      problem = e.data.reason;
    } else if (e.kind === "delta" && data) {
      data = applyDelta(data, e.data);
      stream = "live";
    } else if (e.kind === "progress") {
      progress = e.data;
      if (!data) stream = "loading";
    } else if (e.kind === "heartbeat") {
      if (stream === "stale" || stream === "connecting") stream = data ? "live" : "loading";
      if (data && e.data.live !== data.header.live) data = { ...data, header: { ...data.header, live: e.data.live } };
    }
  }
  const patch: Partial<State> = { stream, lastEventAt: performance.now() };
  if (data) patch.data = data;
  patch.progress = progress;
  patch.problem = problem;
  setState(patch);
}
