// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The window over the requests: a stack of parts for each request, the size of the window, and marks
// for compactions, edits, model changes and failed calls. A click or an arrow key chooses a request.
// A slider can hold no other control, so the keyboard opens a failed call from the facts below it.
import { memo, useMemo, useState, type JSX, type KeyboardEvent, type MouseEvent } from "react";
import { ASPECTS, type Aspect } from "../../core/types.js";
import { binSize, columnsOf, niceTop } from "../lib/chart.js";
import { fmtPct, fmtTokens, plural } from "../lib/format.js";
import { tokensByPart, type Event, type EventKind, type UsagePoint } from "../lib/moment.js";
import { openBlock } from "../lib/nav.js";
import { partColor } from "../lib/parts.js";
import { showRequest } from "../lib/store.js";
import { CostText, EVENT_LABEL, GLYPH, Gly, Sw, Tok, useNumberStyle, useWidth } from "./common.js";

const LEFT = 52;
const RIGHT = 14;
const TOP = 30;
const PLOT = 210;
const BASE = TOP + PLOT;
const NUMBERS = BASE + 17;
const EVENTS = BASE + 38;
const HEIGHT = BASE + 52;

interface Geo {
  w: number;
  bin: number;
  /** The index of the request that each column shows. */
  cols: number[];
  cw: number;
}

const known = (u: UsagePoint): boolean => u.promptTokens !== null;
const pctOf = (u: UsagePoint): number | null => (u.promptTokens !== null && u.sizeTokens ? (u.promptTokens / u.sizeTokens) * 100 : null);
const usedText = (u: UsagePoint): string => {
  const pct = pctOf(u);
  return `${known(u) ? "" : "~"}${fmtTokens(u.used)} tokens${pct === null ? (u.sizeTokens ? "" : ", window size unknown") : `, ${fmtPct(pct)} of ${fmtTokens(u.sizeTokens!)}`}`;
};

/** The top of the axis. It includes the window size when the used tokens are not tiny next to it. */
function axisOf(usage: UsagePoint[]): { top: number; size: number; sizeFits: boolean } {
  const used = usage.reduce((a, u) => Math.max(a, u.used), 1);
  const size = usage.reduce((a, u) => Math.max(a, u.sizeTokens ?? 0), 0);
  const sizeFits = size > 0 && size <= used * 4;
  return { top: niceTop(Math.max(used, sizeFits ? size : 0) * 1.02), size, sizeFits };
}

interface Mark {
  x: number;
  events: Event[];
}

/** One mark per kind and request, and one for several where they would overlap. */
function marksOf(events: Event[], g: Geo): Mark[] {
  const out: Mark[] = [];
  for (const e of events) {
    const x = LEFT + (Math.floor((e.request - 1) / g.bin) + 0.5) * g.cw;
    const last = out.at(-1);
    if (last && x - last.x < 14) last.events.push(e);
    else out.push({ x, events: [e] });
  }
  return out;
}

const RANK: EventKind[] = ["failed", "repeat", "compact", "edit", "model"];
const topKind = (events: Event[]): EventKind => RANK.find((k) => events.some((e) => e.kind === k))!;
const eventText = (events: Event[], n = 6): string => {
  const lines = events.slice(0, n).map((e) => `Request ${e.request}, ${EVENT_LABEL[e.kind].toLowerCase()}: ${e.text}`);
  if (events.length > n) lines.push(`and ${events.length - n} more`);
  return lines.join("\n");
};

const Plot = memo(function Plot({ usage, parts, events, g }: { usage: UsagePoint[]; parts: Map<string, Aspect>; events: Event[]; g: Geo }): JSX.Element {
  useNumberStyle();
  const { w, bin, cols, cw } = g;
  const end = w - RIGHT;
  const { top, sizeFits } = axisOf(usage);
  const y = (v: number): number => BASE - (v / top) * PLOT;
  const x = (i: number): number => LEFT + (i / bin) * cw;

  // One path per part, so 1,000 requests make 10 elements and not 10,000.
  const paths = new Map<Aspect, string>();
  const bw = Math.min(28, cw > 5 ? cw - 2 : cw * 0.85);
  let size = "";
  cols.forEach((index, c) => {
    const u = usage[index]!;
    const by = tokensByPart(u.byType, parts);
    const left = LEFT + c * cw + (cw - bw) / 2;
    let sum = 0;
    for (const p of ASPECTS) {
      const v = by.get(p);
      if (!v) continue;
      const full = (v / top) * PLOT;
      const h = bw > 4 && full > 4 ? full - 1.5 : full;
      paths.set(p, `${paths.get(p) ?? ""}M${left.toFixed(1)},${y(sum).toFixed(1)}h${bw.toFixed(1)}v${(-h).toFixed(1)}h${(-bw).toFixed(1)}z`);
      sum += v;
    }
    if (sizeFits && u.sizeTokens) size += `M${(LEFT + c * cw).toFixed(1)},${y(u.sizeTokens).toFixed(1)}h${cw.toFixed(1)}`;
  });

  const spans: { turn: number; a: number; b: number }[] = [];
  usage.forEach((u, i) => {
    const last = spans.at(-1);
    if (last && last.turn === u.turnIndex) last.b = i + 1;
    else spans.push({ turn: u.turnIndex, a: i, b: i + 1 });
  });
  const digits = String(usage.length).length * 7 + 12;
  const every = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((k) => (k / bin) * cw >= digits) ?? usage.length;
  let labelEnd = 0;
  return (
    <>
      {spans.map((s, i) => i % 2 === 1 && <rect key={i} x={x(s.a)} width={x(s.b) - x(s.a)} y={0} height={NUMBERS + 5} className="band" />)}
      {[0, top / 2, top].map((v) => <g key={v}><line className="gl" x1={LEFT} x2={end} y1={y(v)} y2={y(v)} /><text x={LEFT - 7} y={y(v) + 4} textAnchor="end">{fmtTokens(v).replace(".0k", "k")}</text></g>)}
      {[...paths].map(([p, d]) => <path key={p} data-part={p} d={d} style={{ fill: partColor(p) }} />)}
      {size && <path d={size} className="size" data-testid="size-line" />}
      {spans.map((s, i) => {
        const name = s.turn > 0 ? `T${s.turn}` : "Start";
        const at = x(s.a) + 3;
        if (at < labelEnd + 6 || at + name.length * 8 > end) return null;
        labelEnd = at + name.length * 8;
        return <text key={i} x={at} y={16} className="lab">{name}</text>;
      })}
      <text x={LEFT - 7} y={NUMBERS} textAnchor="end">Req</text>
      {usage.map((u, i) => ((i + 1) % every === 0 || (i === 0 && x(every - 1) - x(0) >= digits)) && <text key={i} x={x(i) + cw / bin / 2} y={NUMBERS} textAnchor="middle">{u.request}</text>)}
      {events.length > 0 && <text x={LEFT - 7} y={EVENTS + 4} textAnchor="end">Events</text>}
      {marksOf(events, g).map((k) => {
        const failed = k.events.find((e) => e.block !== undefined);
        const open = failed && ((e: MouseEvent): void => {
          e.stopPropagation();
          showRequest(failed.request);
          openBlock(failed.block!);
        });
        return (
          <g key={k.x} transform={`translate(${k.x},${EVENTS})`} className="ev" data-kind={topKind(k.events)} data-testid="chart-event" data-tip={eventText(k.events) + (open ? "\nClick to open the failed call." : "")} onClick={open}>
            <rect x={-8} y={-9} width={16} height={18} fill="transparent" />
            {GLYPH[topKind(k.events)]}
          </g>
        );
      })}
    </>
  );
});

/** The request on show, in words: all that the chart shows of it, and its cost. */
function Facts({ u, last, events }: { u: UsagePoint; last: number; events: Event[] }): JSX.Element {
  const count = (v: number | null, estimated = false): JSX.Element => (v === null ? <>not recorded</> : <Tok v={v} p={estimated ? "estimated" : "reported"} />);
  return (
    <div className="asof" data-testid="as-of" aria-live="polite">
      <p><b>Request {u.request} of {last}{u.request === last && ", now"}</b>{u.turnIndex > 0 && ` · turn ${u.turnIndex}`} · {u.model || "model not recorded"}, thinking {u.thinkingLevel || "not recorded"} · <b>{usedText(u)}</b></p>
      <p>Output {count(u.outputTokens, u.promptProvenance === "derived")} · cache read {count(u.cacheRead, u.cacheReadProvenance === "estimated")} · cache write {count(u.cacheWrite)} · cost <CostText usd={u.cost?.total} provenance={u.cost?.provenance} /></p>
      {events.slice(0, 4).map((e, i) => <p key={i}><Gly k={e.kind} />{EVENT_LABEL[e.kind]}: {e.block === undefined ? e.text : <button type="button" className="lnk" onClick={() => openBlock(e.block!)}>{e.text}</button>}</p>)}
      {events.length > 4 && <p>and {plural(events.length - 4, "more event")}</p>}
    </div>
  );
}

function Tip({ u, parts, x, w }: { u: UsagePoint; parts: Map<string, Aspect>; x: number; w: number }): JSX.Element {
  const rows = [...tokensByPart(u.byType, parts)].sort((a, b) => b[1] - a[1]);
  return (
    <div className="chart-tip" style={x + 290 > w ? { right: `${w - x + 14}px` } : { left: `${x + 14}px` }} data-testid="chart-tip">
      <b>Request {u.request}{u.turnIndex > 0 && `, turn ${u.turnIndex}`}</b>
      <div>{usedText(u)}</div>
      <table><tbody>{rows.map(([p, v]) => <tr key={p}><td><Sw part={p} />{p}</td><td>~{fmtTokens(v)}</td></tr>)}</tbody></table>
    </div>
  );
}

export const ContextChart = memo(function ContextChart({ usage, parts, events, at }: { usage: UsagePoint[]; parts: Map<string, Aspect>; events: Event[]; at: number }): JSX.Element {
  useNumberStyle();
  const [box, w] = useWidth(900);
  const [hover, setHover] = useState<number>();
  const g = useMemo<Geo>(() => {
    const room = Math.max(50, w - LEFT - RIGHT);
    const bin = binSize(usage.length, room);
    const cols = columnsOf(usage, bin);
    return { w, bin, cols, cw: room / Math.max(1, cols.length) };
  }, [usage, w]);
  const present = useMemo(() => {
    const used = new Set(usage.flatMap((u) => Object.keys(u.byType)).map((t) => parts.get(t) ?? "Other"));
    return ASPECTS.filter((p) => used.has(p));
  }, [usage, parts]);
  const axis = useMemo(() => axisOf(usage), [usage]);
  const last = usage.length;
  const u = usage[at - 1];

  const colAt = (e: MouseEvent<SVGSVGElement>): number | undefined => {
    const c = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / g.cw);
    return c >= 0 && c < g.cols.length ? c : undefined;
  };
  const onKey = (e: KeyboardEvent): void => {
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, PageUp: at + 10, PageDown: at - 10, Home: 1, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    showRequest(to);
  };
  const here = u ? events.filter((e) => e.request === u.request) : [];
  const sizes = axis.size === 0 ? "The window size is unknown, so the chart has no line for it." : axis.sizeFits ? "" : `The window size (${fmtTokens(axis.size)}) is above the axis.`;
  const kinds = RANK.filter((k) => events.some((e) => e.kind === k));
  return (
    <section className="card" aria-label="Requests" data-testid="context-chart">
      <div className="hd">
        <h2>Context over the requests</h2>
        <span className="sp" />
        {u && (
          <div className="ctl">
            {at < last && <button type="button" className="btn sm" onClick={() => showRequest(last)}>Back to now</button>}
            <button type="button" className="btn sm" disabled={at <= 1} onClick={() => showRequest(at - 1)}>Previous request</button>
            <button type="button" className="btn sm" disabled={at >= last} onClick={() => showRequest(at + 1)}>Next request</button>
          </div>
        )}
      </div>
      {!u && <p className="hint">No request yet. The chart starts with the first reply of the model.</p>}
      {u && (
        <>
          <div className="chart" ref={box}>
            <svg className="plot" width={w} height={HEIGHT} viewBox={`0 0 ${w} ${HEIGHT}`} tabIndex={0} role="slider" aria-label="Request on show" aria-valuemin={1} aria-valuemax={last} aria-valuenow={at}
              aria-valuetext={`Request ${at} of ${last}, turn ${u.turnIndex}: ${usedText(u)}${here.length ? `. ${here.map((e) => EVENT_LABEL[e.kind]).join(", ")}` : ""}`} data-testid="plot"
              onPointerMove={(e) => setHover(colAt(e))} onPointerLeave={() => setHover(undefined)} onKeyDown={onKey}
              onClick={(e) => { const c = colAt(e); if (c !== undefined) showRequest(usage[g.cols[c]!]!.request); }}>
              <Plot usage={usage} parts={parts} events={events} g={g} />
              <rect className="chosen" x={LEFT + Math.floor((at - 1) / g.bin) * g.cw} y={TOP - 6} width={Math.max(3, g.cw)} height={PLOT + 6} rx={2} />
              {hover !== undefined && hover < g.cols.length && <rect className="hovered" x={LEFT + hover * g.cw} y={TOP} width={g.cw} height={PLOT} />}
            </svg>
            {hover !== undefined && hover < g.cols.length && <Tip u={usage[g.cols[hover]!]!} parts={parts} x={LEFT + (hover + 0.5) * g.cw} w={w} />}
          </div>
          <Facts u={u} last={last} events={here} />
          <div className="legend" data-testid="legend">
            {present.map((p) => <span key={p}><Sw part={p} />{p}</span>)}
            {axis.sizeFits && <span><i className="size-key" aria-hidden="true" />Window size</span>}
            {kinds.map((k) => <span key={k}><Gly k={k} />{EVENT_LABEL[k]}</span>)}
          </div>
          {(sizes || g.bin > 1) && <p className="hint">{sizes} {g.bin > 1 && `Each column stands for ${g.bin} requests and shows the largest.`}</p>}
        </>
      )}
    </section>
  );
});
