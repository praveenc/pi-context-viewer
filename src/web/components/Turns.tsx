// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The turns: the window after each turn, its requests, tools, nested calls and cost. A turn opens to
// the list of its requests.
import { Fragment, memo, useMemo, useState, type JSX } from "react";
import { ASPECTS, type Aspect, type SessionView } from "../../core/types.js";
import { fmtPct, fmtTokens, plural } from "../lib/format.js";
import { tokensByPart, type UsagePoint } from "../lib/moment.js";
import { openBlock } from "../lib/nav.js";
import { partColor } from "../lib/parts.js";
import { setFilter, setState, showRequest } from "../lib/store.js";
import { CostText, Status, Tok, useNumberStyle } from "./common.js";

type TurnSummary = SessionView["turns"][number];

/** The latest turns on show before "Show earlier turns". */
const TURNS = 12;

const usedProv = (u: UsagePoint) => (u.promptTokens === null ? "estimated" : u.promptProvenance);

function Change({ u, prev }: { u: UsagePoint; prev: UsagePoint | undefined }): JSX.Element {
  const d = Math.round(u.used - (prev?.used ?? 0));
  const about = u.promptTokens === null || prev?.promptTokens === null ? "~" : "";
  return <>{about}{d > 0 ? "+" : d < 0 ? "−" : ""}{fmtTokens(Math.abs(d))}</>;
}

function Window({ u, pct }: { u: UsagePoint; pct: number | null }): JSX.Element {
  return <><Tok v={u.used} p={usedProv(u)} /><small>{pct !== null ? fmtPct(pct) : u.sizeTokens === null ? "size unknown" : "% not recorded"}</small></>;
}

function Requests({ points, before }: { points: UsagePoint[]; before: UsagePoint | undefined }): JSX.Element {
  const num = (v: number | null, estimated = false): JSX.Element => (v === null ? <span className="hint">not recorded</span> : <Tok v={v} p={estimated ? "estimated" : "reported"} />);
  return (
    <div className="rq-scroll" tabIndex={0} role="group" aria-label="Requests of the turn">
      <table className="rq">
        <thead><tr><th>Request</th><th>Model</th><th className="r">Window</th><th className="r">Change</th><th className="r">Output</th><th className="r">Cache read</th><th className="r">Cache write</th><th className="r">Cost</th></tr></thead>
        <tbody>
          {points.map((u, i) => (
            <tr key={u.request}>
              <td><button type="button" className="lnk" onClick={() => showRequest(u.request)}>Show request {u.request}</button></td>
              <td>{u.model || "not recorded"}</td>
              <td className="r"><Tok v={u.used} p={usedProv(u)} /></td>
              <td className="r"><Change u={u} prev={points[i - 1] ?? before} /></td>
              <td className="r">{num(u.outputTokens, u.promptProvenance === "derived")}</td>
              <td className="r">{num(u.cacheRead, u.cacheReadProvenance === "estimated")}</td>
              <td className="r">{num(u.cacheWrite)}</td>
              <td className="r"><CostText usd={u.cost?.total} provenance={u.cost?.provenance} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function showBlocks(turn: number): void {
  setState({ at: undefined });
  setFilter({ state: "in", part: undefined, turn });
  document.getElementById("h-blocks")?.scrollIntoView?.({ block: "center" });
}

const TurnRow = memo(function TurnRow({ t, failedCall, last, scale, before, parts, open, toggle }: { t: TurnSummary; failedCall: string | undefined; last: UsagePoint | undefined; scale: number; before: UsagePoint | undefined; parts: Map<string, Aspect>; open: boolean; toggle: (turn: number) => void }): JSX.Element {
  useNumberStyle();
  const by = last && tokensByPart(last.byType, parts);
  const { ok, failed, missing, pending, total } = t.tools;
  return (
    <tr className={open ? "ex" : undefined} data-testid="turn-row" data-turn={t.index}>
      <th scope="row">
        <button type="button" className="tp" aria-expanded={open} onClick={() => toggle(t.index)}>
          <span className="chev" aria-hidden="true" />
          <span className="clip"><b>{t.index ? `Turn ${t.index}` : "Before turn 1"}</b> <span>{t.prompt}</span></span>
        </button>
        {!t.ended && <span className="tag">not ended</span>}
      </th>
      <td className="c-trk"><span className="trk" aria-hidden="true">{by && ASPECTS.map((p) => by.has(p) && <i key={p} style={{ width: `${(by.get(p)! / scale) * 100}%`, background: partColor(p) }} />)}</span></td>
      <td className="r">{last ? <Window u={last} pct={t.contextPct} /> : <span className="hint">no request</span>}</td>
      <td className="r c-more">{last ? <Change u={last} prev={before} /> : ""}</td>
      <td className="r c-more">{t.requests.toLocaleString("en-US")}{t.failedAttempts > 0 && <small>{`+${t.failedAttempts} failed`}</small>}</td>
      <td className="c-tools">
        {total === 0 && <span className="hint">no calls</span>}
        {ok > 0 && <Status status="ok" count={ok} />}{failed > 0 && (failedCall === undefined
          ? <Status status="failed" count={failed} />
          : <button type="button" className="lnk" aria-label={`${failed.toLocaleString("en-US")} failed. Open the first failed call of ${t.index ? `turn ${t.index}` : "the start"}`} data-tip="Open the first failed call" onClick={() => openBlock(failedCall)}><Status status="failed" count={failed} /></button>)}{missing > 0 && <Status status="missing" count={missing} />}{pending > 0 && <Status status="pending" count={pending} />}
        {t.nestedCalls > 0 && <small data-tip="Tools that a script called. They take no tokens in the window">{plural(t.nestedCalls, "nested call")}</small>}
      </td>
      <td className="r"><CostText usd={t.cost?.total} provenance={t.cost?.provenance} /></td>
    </tr>
  );
});

export const Turns = memo(function Turns({ turns, failedCalls, usage, parts }: { turns: TurnSummary[]; failedCalls: Map<number, string>; usage: UsagePoint[]; parts: Map<string, Aspect> }): JSX.Element {
  useNumberStyle();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const [toggle] = useState(() => (turn: number): void => setOpen((s) => {
    const next = new Set(s);
    if (!next.delete(turn)) next.add(turn);
    return next;
  }));
  const { byTurn, scale } = useMemo(() => {
    const m = new Map<number, UsagePoint[]>();
    let top = 1;
    for (const u of usage) {
      top = Math.max(top, u.used);
      const list = m.get(u.turnIndex);
      if (list) list.push(u);
      else m.set(u.turnIndex, [u]);
    }
    return { byTurn: m, scale: top };
  }, [usage]);
  const hidden = all ? 0 : Math.max(0, turns.length - TURNS);
  return (
    <section className="card" aria-labelledby="h-turns" data-testid="turns">
      <div className="hd">
        <h2 id="h-turns">Turns</h2>
        <span className="hint">{turns.length ? "The window after each turn. Open a turn to see its requests." : "No turn yet."}</span>
        <span className="sp" />
        {hidden > 0 && <button type="button" className="btn sm" onClick={() => setAll(true)}>{`Show ${plural(hidden, "earlier turn")}`}</button>}
      </div>
      {turns.length > 0 && (
        <table className="tt">
          <colgroup><col className="w-prompt" /><col className="c-trk" /><col className="w-num" /><col className="w-num c-more" /><col className="w-req c-more" /><col className="w-tools c-tools" /><col className="w-cost" /></colgroup>
          <thead><tr><th>Turn and prompt</th><th className="c-trk">Window by part</th><th className="r">Window</th><th className="r c-more">Change</th><th className="r c-more">Requests</th><th className="c-tools">Tool calls</th><th className="r">Cost</th></tr></thead>
          <tbody>
            {turns.slice(hidden).map((t) => {
              const points = byTurn.get(t.index) ?? [];
              const before = points[0] && usage[points[0].request - 2];
              return (
                <Fragment key={t.index}>
                  <TurnRow t={t} failedCall={failedCalls.get(t.index)} last={points.at(-1)} scale={scale} before={before} parts={parts} open={open.has(t.index)} toggle={toggle} />
                  {open.has(t.index) && (
                    <tr className="wx"><td colSpan={7}>
                      {points.length > 0 ? <Requests points={points} before={before} /> : <p className="hint">This turn has no request.</p>}
                      <p className="hint">{t.failedAttempts > 0 && `${plural(t.failedAttempts, "reply", "replies")} failed or stopped. `}Stop reason: {t.stopReason ?? "not recorded"}. <button type="button" className="lnk" onClick={() => showBlocks(t.index)}>Show the blocks of turn {t.index}</button></p>
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
});
