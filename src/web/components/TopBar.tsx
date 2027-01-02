// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The header: which session this is, whether it is live, and the controls of the whole page.
import { useEffect, useReducer, useRef, type JSX } from "react";
import { goHome } from "../lib/api.js";
import { fmtAgo, fmtPct, fmtTokens, fmtWhen, plural, type NumberStyle } from "../lib/format.js";
import { startedAt } from "../lib/sessions.js";
import { chooseNumberStyle, chooseTheme, setState, useStore, type SessionData, type Theme } from "../lib/store.js";
import { CostText, Seg } from "./common.js";
import { ModelIcon } from "./ModelIcon.js";

const STREAM_LABEL: Record<string, string> = {
  idle: "No session",
  connecting: "Connecting",
  loading: "Loading",
  live: "Live",
  stale: "Stale: no data for 2 s",
  missing: "Session not found",
};

function StreamStatus(): JSX.Element {
  const stream = useStore((s) => s.stream);
  const progress = useStore((s) => s.progress);
  const problem = useStore((s) => s.problem);
  const live = useStore((s) => s.data?.header.live);
  const updated = useStore((s) => s.data?.updatedAt);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, []);
  const state = problem !== undefined ? "unreadable" : stream === "live" && live !== "live" ? "idle" : stream;
  let label = state === "idle" ? (live === "recent" ? "Recent" : "Idle") : (STREAM_LABEL[stream] ?? stream);
  if (stream === "loading" && progress && progress.totalBytes > 0) label = `Loading ${Math.round((progress.loadedBytes / progress.totalBytes) * 100)}%`;
  if (state === "unreadable") label = "Cannot read the session";
  return (
    <span className="live" data-state={state} data-tip={state === "live" ? "The page follows the session while pi writes it" : state === "idle" ? "The session is not writing" : undefined}>
      <i aria-hidden="true" />
      <span role="status" data-testid="stream-status" data-state={state}>{label}</span>
      {updated !== undefined && !Number.isNaN(updated) && (state === "live" || state === "idle") && <span>· {fmtAgo(new Date(updated).toISOString())}</span>}
    </span>
  );
}

function Meta({ data }: { data: SessionData }): JSX.Element {
  const h = data.header;
  const started = startedAt(h);
  return (
    <div className="meta" data-testid="session-meta">
      <span><span className="pill">
        <ModelIcon model={h.model} />
        <b>{h.model || "unknown model"}</b>
        {h.thinkingLevel && <span data-tip="Thinking level set for this session">· {h.thinkingLevel}</span>}
      </span></span>
      {h.provider && <span data-tip="Model provider">{h.provider}</span>}
      {started ? <span data-tip={new Date(started).toLocaleString()}>Started {fmtWhen(started)}</span> : <span>Start time unknown</span>}
      <span>{plural(data.turns.length, "turn")}, {plural(data.usage.length, "request")}</span>
      {h.contextTokens !== null && <span data-testid="top-context" data-tip="Tokens in the context window">{fmtTokens(h.contextTokens)} tokens{h.contextPct !== null && ` (${fmtPct(h.contextPct)})`}</span>}
      <span data-testid="top-cost" data-tip="Cost of the session in US dollars, all branches">cost <CostText usd={h.cost?.total} provenance={h.cost?.provenance.total} partial={h.cost?.partial} /></span>
      {h.childOf && <span><a href={`#/s/${h.childOf}`} data-tip={h.childOf}>Child session: open its parent</a></span>}
      {h.parentSession && <span data-tip={h.parentSession}>Forked from another session</span>}
      <span data-tip="Session id"><code>{h.id}</code></span>
    </div>
  );
}

const THEMES: { id: Theme; label: string; tip: string }[] = [
  { id: "auto", label: "Auto", tip: "Follow the system setting" },
  { id: "light", label: "Light", tip: "Light" },
  { id: "dark", label: "Dark", tip: "Dark" },
];
const NUMBERS: { id: NumberStyle; label: string; tip: string }[] = [
  { id: "full", label: "1,234", tip: "Show every digit" },
  { id: "short", label: "1.2k", tip: "Show short numbers" },
];

export function TopBar(): JSX.Element {
  const data = useStore((s) => s.data);
  const current = useStore((s) => s.currentId);
  const manifestError = useStore((s) => s.manifestError);
  const theme = useStore((s) => s.theme);
  const numbers = useStore((s) => s.numberStyle);
  const bar = useRef<HTMLElement>(null);
  // The inspector starts below the header, and the header can wrap.
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--hh", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const brand = <><span className="logo" aria-hidden="true">pcv</span>Pi context viewer</>;
  return (
    <header className="top" ref={bar}>
      <div className="wrap">
        <div className="ttl">
          <div className="r1">
            {current ? <button type="button" className="brand" onClick={goHome} data-tip="Back to all sessions" data-testid="home">{brand}</button> : <h1 className="brand">{brand}</h1>}
            {current && <h1>{data ? data.header.title || "Untitled session" : "Session"}</h1>}
            {current && <StreamStatus />}
          </div>
          {data && <Meta data={data} />}
        </div>
        <div className="ctl">
          {manifestError && <span className="hint" data-testid="manifest-error" data-tip={manifestError}>Manifest: {manifestError.slice(0, 60)}</span>}
          {current && <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setState((s) => ({ pickerOpen: !s.pickerOpen }))} data-testid="open-picker" data-tip="Choose another session">Sessions</button>}
          <Seg label="Color theme" value={theme} options={THEMES} onChange={chooseTheme} testId="theme" />
          {data && <Seg label="Number style" value={numbers} options={NUMBERS} onChange={chooseNumberStyle} testId="number-style" />}
        </div>
      </div>
    </header>
  );
}
