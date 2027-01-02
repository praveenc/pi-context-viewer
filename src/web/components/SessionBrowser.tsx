// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The session list. On the home page it fills the page; with a session open it opens as a
// dialog over the view. Filters live in the store, so they survive closing and opening the list.
import { useEffect, useMemo, useRef, type JSX, type KeyboardEvent, type MouseEvent } from "react";
import type { SessionHeader } from "../../core/types.js";
import { follow, loadSessions } from "../lib/api.js";
import { fmtAgo, fmtPct, fmtTokens, fmtWhen, plural } from "../lib/format.js";
import { EMPTY_BROWSE, browse, isFiltered, shortPath, startedAt, type BrowseFilters, type Since, type SortKey, type StateFilter } from "../lib/sessions.js";
import { showSession } from "../lib/nav.js";
import { setState, useStore } from "../lib/store.js";
import { CostText } from "./common.js";
import { Icon } from "./Icon.js";
import "./sessions.css";

const STATES: [StateFilter, string][] = [
  ["all", "All"],
  ["live", "Live"],
  ["recent", "Recent"],
  ["idle", "Idle"],
];
const SINCE: [Since, string][] = [
  ["any", "Any time"],
  ["1h", "Last hour"],
  ["24h", "Last 24 hours"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
];
const STATE_LABEL = { live: "Live", recent: "Recent", idle: "Idle" } as const;
const STATE_HINT = { live: "pi is writing to this session now", recent: "Written in the last few minutes", idle: "Not written recently" } as const;

function SortHead({ k, label, f, r }: { k: SortKey; label: string; f: BrowseFilters; r?: boolean }): JSX.Element {
  const on = f.sort === k;
  const set = () => setFilters({ sort: k, desc: on ? !f.desc : k !== "title" });
  return (
    <th className={r ? "r" : undefined} aria-sort={on ? (f.desc ? "descending" : "ascending") : "none"}>
      <button type="button" className="sort" onClick={set}>
        {label}
        {on && <span aria-hidden="true">{f.desc ? " ↓" : " ↑"}</span>}
      </button>
    </th>
  );
}

function setFilters(p: Partial<BrowseFilters>): void {
  setState((s) => ({ browse: { ...s.browse, ...p } }));
}

function Row({ s, depth, current, pick }: { s: SessionHeader; depth: number; current?: string; pick: (id: string) => void }): JSX.Element {
  const started = startedAt(s);
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <tr className={s.id === current ? "sel" : undefined} data-session={s.id} onClick={() => pick(s.id)}>
      <td>
        <span className={`live-state ${s.live}`} title={STATE_HINT[s.live]} data-testid="session-state">
          <span className="dot" aria-hidden="true" />
          {STATE_LABEL[s.live]}
        </span>
      </td>
      <td className="when" title={started ? new Date(started).toLocaleString() : "Start time unknown"} data-testid="session-started">
        {started ? fmtWhen(started) : "Unknown"}
      </td>
      <td className="when" title={Date.parse(s.lastActivity) ? new Date(s.lastActivity).toLocaleString() : undefined}>
        {fmtAgo(s.lastActivity)}
      </td>
      <td className="title-cell" data-depth={depth} style={depth ? { paddingLeft: `${10 + Math.min(depth, 6) * 20}px` } : undefined}>
        {s.childOf !== undefined && <span className="sub">{depth ? "↳ child session" : "child session, its parent is not in this list"}</span>}
        <button type="button" className="session-link" onClick={(e) => (stop(e), pick(s.id))} title={s.title || s.id}>
          {s.title || "Untitled session"}
        </button>
        <code className="sub">{s.id}</code>
      </td>
      <td className="nowrap">
        {s.model || <span className="hint">not recorded</span>}
        {(s.provider || s.thinkingLevel) && <span className="sub">{[s.provider, s.thinkingLevel && `thinking ${s.thinkingLevel}`].filter(Boolean).join(" · ")}</span>}
      </td>
      <td className="folder" title={s.workspace}>
        {s.workspace ? shortPath(s.workspace) : "not recorded"}
      </td>
      <td className="r nowrap">{s.contextPct !== null ? fmtPct(s.contextPct) : s.contextTokens !== null ? `${fmtTokens(s.contextTokens)} tokens` : <span className="hint">not recorded</span>}</td>
      <td className="r nowrap"><CostText usd={s.cost?.total} provenance={s.cost?.provenance.total} partial={s.cost?.partial} /></td>
    </tr>
  );
}

export function SessionBrowser({ mode }: { mode: "page" | "dialog" }): JSX.Element {
  const sessions = useStore((s) => s.sessions);
  const err = useStore((s) => s.sessionsError);
  const current = useStore((s) => s.currentId);
  const f = useStore((s) => s.browse);
  const search = useRef<HTMLInputElement>(null);
  const b = useMemo(() => browse(sessions, f), [sessions, f]);

  useEffect(() => {
    const from = document.activeElement;
    void loadSessions();
    const t = window.setInterval(() => void loadSessions(), 3000);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && mode === "dialog") setState({ pickerOpen: false });
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    if (mode === "dialog") search.current?.focus();
    return () => {
      window.clearInterval(t);
      window.removeEventListener("keydown", onKey);
      if (mode === "dialog" && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, [mode]);

  const pick = (id: string) => {
    setState({ pickerOpen: false });
    follow(id);
    showSession(id);
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && b.rows.length === 1) pick(b.rows[0]!.id);
  };
  const filtered = isFiltered(f);
  const clear = () => setFilters({ ...EMPTY_BROWSE, showEmpty: f.showEmpty, sort: f.sort, desc: f.desc });

  const body = (
    <section className={mode === "page" ? "sessions on-page" : "sessions dialog"} aria-label="Sessions" data-testid="picker" role={mode === "dialog" ? "dialog" : undefined} aria-modal={mode === "dialog" ? true : undefined}>
      <div className="sessions-head">
        <h2 className="sessions-title">Sessions</h2>
        <span className="hint">on this host</span>
        <span className="sp" />
        <span className="hint" data-testid="session-count" aria-live="polite">
          {b.rows.length === b.total ? plural(b.total, "session") : `${b.rows.length} of ${plural(b.total, "session")}`}
        </span>
        {mode === "dialog" && (
          <button type="button" className="btn sm" onClick={() => setState({ pickerOpen: false })} aria-label="Close">
            <Icon name="x" />
          </button>
        )}
      </div>
      <div className="sessions-toolbar" role="search">
        <label className="search-box">
          <Icon name="search" />
          <input ref={search} type="search" value={f.q} onChange={(e) => setFilters({ q: e.target.value })} onKeyDown={onSearchKey} placeholder="Search title, id, provider, model or folder" aria-label="Search sessions" data-testid="session-search" />
          <kbd aria-hidden="true">/</kbd>
        </label>
        <select value={f.folder} onChange={(e) => setFilters({ folder: e.target.value })} aria-label="Folder" data-testid="session-folder" className="folder-select">
          <option value="">All folders</option>
          {b.folders.map(([w, n]) => (
            <option key={w} value={w} title={w}>
              {w ? shortPath(w) : "(no folder)"} ({n})
            </option>
          ))}
        </select>
        <select value={f.since} onChange={(e) => setFilters({ since: e.target.value as Since })} aria-label="Last activity" data-testid="session-since">
          {SINCE.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <div className="seg" role="group" aria-label="State">
          {STATES.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={f.state === v} onClick={() => setFilters({ state: v })} data-state-filter={v}>
              {l} <span className="n">{b.states[v]}</span>
            </button>
          ))}
        </div>
        {(b.hiddenEmpty > 0 || f.showEmpty) && (
          <label className="check">
            <input type="checkbox" checked={f.showEmpty} onChange={(e) => setFilters({ showEmpty: e.target.checked })} data-testid="session-empty" />
            Show {f.showEmpty ? "" : `${b.hiddenEmpty} `}sessions with no model request
          </label>
        )}
        {filtered && (
          <button type="button" className="btn sm" onClick={clear} data-testid="session-clear">
            Clear filters
          </button>
        )}
      </div>
      {err && <p className="note">{err}</p>}
      {!sessions.length && !err && <p className="empty">No pi sessions were found. Run pi once, then this list fills in by itself.</p>}
      {sessions.length > 0 && b.rows.length === 0 && (
        <p className="empty">
          No session matches these filters.{" "}
          <button type="button" className="lnk" onClick={clear}>
            Clear filters
          </button>
        </p>
      )}
      {b.rows.length > 0 && (
        <div className="sessions-scroll">
          <table className="sessions-table">
            <thead>
              <tr>
                <th>State</th>
                <SortHead k="started" label="Started" f={f} />
                <SortHead k="updated" label="Updated" f={f} />
                <SortHead k="title" label="Session" f={f} />
                <th>Model</th>
                <th>Folder</th>
                <SortHead k="context" label="Context" f={f} r />
                <SortHead k="cost" label="Cost" f={f} r />
              </tr>
            </thead>
            <tbody>
              {b.rows.map((s) => (
                <Row key={s.id} s={s} depth={b.depth.get(s.id) ?? 0} current={current} pick={pick} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
  if (mode === "page") return body;
  return (
    <div className="sessions-backdrop" onClick={(e) => e.target === e.currentTarget && setState({ pickerOpen: false })}>
      {body}
    </div>
  );
}
