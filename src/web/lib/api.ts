// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// HTTP and stream access. Same origin only; content is inserted as text by React, never as HTML.
import type { Manifest, SessionHeader } from "../../core/types.js";
import { FRESH_VIEW, clearQueue, enqueue, getState, setState, type StreamEvent } from "./store.js";

const STALE_MS = 2000;

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

export async function loadSessions(): Promise<void> {
  try {
    const r = await json<{ sessions: SessionHeader[] }>("/api/sessions");
    setState({ sessions: r.sessions, sessionsError: undefined });
  } catch (e) {
    setState({ sessionsError: (e as Error).message });
  }
}

export async function loadManifest(): Promise<void> {
  try {
    const r = await json<{ manifest?: Manifest; userError?: string; viewerVersion?: string }>("/api/manifest");
    setState({ manifestError: r.userError, viewerVersion: r.viewerVersion, ...(r.manifest ? { types: new Map(r.manifest.types.map((t) => [t.id, t])) } : {}) });
  } catch (e) {
    setState({ manifestError: (e as Error).message });
  }
}

// ---------- the session stream ----------

let source: EventSource | undefined;
let staleTimer: number | undefined;

function listen(es: EventSource, kind: StreamEvent["kind"]): void {
  es.addEventListener(kind, (ev) => {
    try {
      enqueue({ kind, data: JSON.parse((ev as MessageEvent<string>).data) } as StreamEvent);
      // The server sends a new snapshot after a manifest change, so this picks up a new manifest error.
      // A snapshot is rare: connect, reconnect or rebuild.
      if (kind === "snapshot") void loadManifest();
    } catch {
      /* a broken event is dropped; the next snapshot repairs the state */
    }
  });
}

/** Follow one session. EventSource reconnects by itself and resumes with Last-Event-ID. */
export function follow(id: string): void {
  unfollow();
  setState({ ...FRESH_VIEW, currentId: id, data: undefined, stream: "connecting", lastEventAt: performance.now(), progress: undefined, problem: undefined });
  const es = new EventSource(`/api/sessions/${encodeURIComponent(id)}/stream`);
  source = es;
  for (const k of ["snapshot", "delta", "progress", "failed", "heartbeat"] as const) listen(es, k);
  // A lost connection reopens by itself. The browser closes the stream only when the server refuses it.
  es.addEventListener("error", () => {
    if (source !== es || es.readyState !== EventSource.CLOSED) return;
    unfollow();
    setState({ stream: "missing" });
  });
  staleTimer = window.setInterval(() => {
    const s = getState();
    if (s.stream !== "stale" && s.stream !== "idle" && performance.now() - s.lastEventAt > STALE_MS) setState({ stream: "stale" });
  }, 100);
}

/** Close the open session and show the session list (the home page). */
export function goHome(): void {
  unfollow();
  setState({ ...FRESH_VIEW, currentId: undefined, data: undefined, stream: "idle", progress: undefined, problem: undefined, pickerOpen: false });
  if (location.hash && location.hash !== "#/") location.hash = "/";
}

function unfollow(): void {
  source?.close();
  source = undefined;
  clearQueue();
  if (staleTimer) window.clearInterval(staleTimer);
  staleTimer = undefined;
}
