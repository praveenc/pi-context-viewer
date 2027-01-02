// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The blocks of the request on show: first the parts, then every block as a virtual table.
import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { ASPECTS, type Aspect, type Block, type BlockTypeDef } from "../../core/types.js";
import { fmtPct, fmtTokens, plural } from "../lib/format.js";
import { addedAt, GAP_TYPE, rowNow, rowsAt, type Row } from "../lib/moment.js";
import { openBlock } from "../lib/nav.js";
import { PART_TIP, partColor } from "../lib/parts.js";
import { setFilter, useStore, type SessionData, type StateChoice } from "../lib/store.js";
import { blockTitle, Seg, Status, Sw, Tok, useNumberStyle } from "./common.js";
import { Icon } from "./Icon.js";

const ROW_PX = 34;
const COLUMNS = 8;

type Key = "title" | "type" | "turn" | "status" | "state" | "tokens" | "chars";

const VALUE: Record<Key, (r: Row) => string | number> = {
  title: (r) => blockTitle(r.block).toLowerCase(),
  type: (r) => r.block.aspect + r.block.type,
  turn: (r) => r.block.turnIndex ?? -1,
  status: (r) => r.block.status ?? "~",
  state: (r) => r.block.state,
  tokens: (r) => r.tokens,
  chars: (r) => r.block.chars,
};

const STATE_TEXT: Record<Block["state"], string> = { in: "in context", leaving: "leaving", waiting: "waiting", out: "out" };
const STATE_TIP: Record<Block["state"], string> = {
  in: "In the last request and in the next one",
  leaving: "In the last request, not in the next one",
  waiting: "Not in a request yet. It waits for the next one",
  out: "It left the context, or never entered it",
};
const STATE_MARK: Record<Block["state"], string> = { in: "●", leaving: "◑", waiting: "○", out: "–" };

const belongs = (b: Block, s: StateChoice): boolean => b.state === s || (s === "in" && b.state === "leaving");

function share(pct: number | null, state: Block["state"]): string {
  if (pct !== null) return pct >= 0.01 ? `~${fmtPct(pct)}` : fmtPct(pct);
  return state === "waiting" ? "not counted" : "not recorded";
}

const BlockRow = memo(function BlockRow({ b, tokens, pct, max, def, on, index }: { b: Block; tokens: number; pct: number | null; max: number; def: BlockTypeDef | undefined; on: boolean; index: number }): JSX.Element {
  useNumberStyle();
  const title = blockTitle(b);
  const label = b.type === GAP_TYPE ? "Gap" : (def?.label ?? b.type);
  const button = useRef<HTMLButtonElement>(null);
  // The focus goes to the button first, so it can come back there when the details close.
  const go = (): void => {
    button.current?.focus({ preventScroll: true });
    openBlock(b.id);
  };
  return (
    <tr className={on ? "on" : undefined} data-block={b.id} data-testid="table-row" aria-rowindex={index + 2} onClick={go}>
      <td>
        <div className="nm">
          <Icon name={def?.icon ?? "help"} size={14} />
          <button ref={button} type="button" className="name" data-open={b.id} data-tip={title} onClick={(e) => { e.stopPropagation(); go(); }}>{title}</button>
        </div>
      </td>
      <td className="clip hide" data-tip={label}><Sw part={b.aspect} />{b.aspect}<span className="hint"> · {label}</span></td>
      <td className="hide">{b.turnIndex === undefined ? "none" : b.turnIndex || "start"}</td>
      <td>{b.status && <Status status={b.status} />}</td>
      <td className="clip hide" data-tip={STATE_TIP[b.state]}><span aria-hidden="true">{STATE_MARK[b.state]} </span>{STATE_TEXT[b.state]}{b.reason && <span className="hint"> · {b.reason}</span>}</td>
      <td className="r"><span className="mini" aria-hidden="true"><i style={{ width: `${(tokens / max) * 100}%`, background: partColor(b.aspect) }} /></span><Tok v={tokens} p={b.provenance.tokens} /></td>
      <td className="r hide">{share(pct, b.state)}</td>
      <td className="r hide">{b.type === GAP_TYPE ? "none" : <Tok v={b.chars} p={b.provenance.chars} />}</td>
    </tr>
  );
});

function Parts({ rows, part, used }: { rows: Row[]; part: Aspect | undefined; used: boolean }): JSX.Element {
  const by = new Map<Aspect, { tokens: number; count: number }>();
  let sum = 0;
  for (const r of rows) {
    const p = by.get(r.block.aspect) ?? { tokens: 0, count: 0 };
    p.tokens += r.tokens;
    p.count += 1;
    sum += r.tokens;
    by.set(r.block.aspect, p);
  }
  const list = ASPECTS.filter((p) => by.has(p)).map((p) => ({ p, ...by.get(p)! }));
  return (
    <>
      {sum > 0 && <div className="strip" aria-hidden="true">{list.map(({ p, tokens }) => tokens > 0 && <i key={p} style={{ flexGrow: tokens, background: partColor(p) }} />)}</div>}
      <div className="parts" role="group" aria-label="Filter by part" data-testid="parts">
        {list.map(({ p, tokens, count }) => (
          <button key={p} type="button" aria-pressed={part === p} data-tip={`${PART_TIP[p]} Click to filter.`} onClick={() => setFilter({ part: part === p ? undefined : p })}>
            <span><Sw part={p} />{p}</span>
            <b>{tokens > 0 ? `~${fmtTokens(tokens)}` : "0"}</b>
            <span className="hint">{used && sum > 0 && `${share((tokens / sum) * 100, "in")} of used · `}{plural(count, "block")}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** `at` is an earlier request, or undefined for now. */
export const BlocksTable = memo(function BlocksTable({ blocks, usage, at }: Pick<SessionData, "blocks" | "usage"> & { at: number | undefined }): JSX.Element {
  useNumberStyle();
  const types = useStore((s) => s.types);
  const filter = useStore((s) => s.filter);
  const openId = useStore((s) => s.openId);
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "tokens", desc: true });
  const scroller = useRef<HTMLDivElement>(null);
  const point = at === undefined ? usage.at(-1) : usage[at - 1];
  const { state, part, turn } = filter;
  const added = Boolean(filter.added) && point !== undefined;

  const counts = useMemo(() => {
    const n = { in: 0, leaving: 0, waiting: 0, out: 0 };
    for (const b of blocks) n[b.state] += 1;
    return { ...n, in: n.in + n.leaving };
  }, [blocks]);
  const pool = useMemo(() => {
    if (added) return (at === undefined ? blocks.map(rowNow) : rowsAt(blocks, point)).filter((r) => addedAt(r.block, point.request));
    return at !== undefined && point ? rowsAt(blocks, point) : blocks.filter((b) => belongs(b, state)).map(rowNow);
  }, [blocks, at, point, state, added]);
  const rows = useMemo(() => {
    const val = VALUE[sort.key];
    const dir = sort.desc ? -1 : 1;
    return pool.filter((r) => (part === undefined || r.block.aspect === part) && (turn === undefined || r.block.turnIndex === turn))
      .map((r) => ({ r, v: val(r) })).sort((x, y) => (x.v > y.v ? dir : x.v < y.v ? -dir : y.r.tokens - x.r.tokens)).map((x) => x.r);
  }, [pool, part, turn, sort]);
  const { max, sum } = useMemo(() => rows.reduce((a, r) => ({ max: Math.max(a.max, r.tokens), sum: a.sum + r.tokens }), { max: 1, sum: 0 }), [rows]);

  const v = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => ROW_PX, overscan: 10 });
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [at, state, part, turn, sort, added]);
  const shown = v.getVirtualItems();
  const before = (shown[0]?.index ?? 0) * ROW_PX;
  const after = (rows.length - 1 - (shown.at(-1)?.index ?? -1)) * ROW_PX;

  const ofWindow = Boolean(point?.sizeTokens);
  const head = (key: Key, label: string, cls?: string): JSX.Element => {
    const on = sort.key === key;
    return (
      <th className={cls} aria-sort={on ? (sort.desc ? "descending" : "ascending") : undefined}>
        <button type="button" onClick={() => setSort({ key, desc: on ? !sort.desc : key === "tokens" || key === "chars" })}>{label}{on && <span aria-hidden="true">{sort.desc ? " ↓" : " ↑"}</span>}</button>
      </th>
    );
  };
  const choices: { id: StateChoice; label: string; tip: string }[] = [
    { id: "in", label: `In context ${counts.in}`, tip: "In the last request, the leaving blocks included" },
    { id: "leaving", label: `Leaving ${counts.leaving}`, tip: STATE_TIP.leaving },
    { id: "waiting", label: `Waiting ${counts.waiting}`, tip: STATE_TIP.waiting },
    { id: "out", label: `Out ${counts.out}`, tip: STATE_TIP.out },
  ];
  return (
    <section className="card" aria-labelledby="h-blocks" data-testid="blocks">
      <div className="hd">
        <h2 id="h-blocks" tabIndex={-1}>Blocks</h2>
        <span className="hint">{at === undefined ? "now" : `in request ${at}. The state is that of now`}</span>
        <span className="sp" />
        {point && (
          <div className="seg" role="group" aria-label="Growth">
            <button type="button" aria-pressed={added} data-testid="added-filter" data-tip="Only the blocks that this request added: they were not in the request before it" onClick={() => setFilter({ added: !added })}>
              Added in request {point.request}
            </button>
          </div>
        )}
        {at === undefined && !added && <Seg label="Blocks by state" value={state} options={choices} onChange={(s) => setFilter({ state: s })} testId="state-filter" />}
      </div>
      <Parts rows={pool} part={part} used={!added && (at !== undefined || state === "in")} />
      <div className="tctl">
        <span data-testid="block-count">{`${rows.length.toLocaleString("en-US")} of ${plural(pool.length, "block")}, ${sum > 0 ? "~" : ""}${fmtTokens(sum)} tokens`}</span>
        {part !== undefined && <button type="button" className="chip" aria-label={`Clear the filter ${part}`} onClick={() => setFilter({ part: undefined })}>{part} <span aria-hidden="true">×</span></button>}
        {turn !== undefined && <button type="button" className="chip" aria-label={`Clear the filter turn ${turn}`} onClick={() => setFilter({ turn: undefined })}>Turn {turn} <span aria-hidden="true">×</span></button>}
      </div>
      <div className="bt-scroll" ref={scroller} tabIndex={0} role="group" aria-label="Block rows">
        <table className="bt" data-testid="blocks-table" aria-rowcount={rows.length + 1}>
          <colgroup>
            <col /><col className="w-type hide" /><col className="w-turn hide" /><col className="w-status" /><col className="w-state hide" /><col className="w-tokens" /><col className="w-share hide" /><col className="w-chars hide" />
          </colgroup>
          <thead>
            <tr>
              {head("title", "Block")}
              {head("type", "Part and type", "hide")}
              {head("turn", "Turn", "hide")}
              {head("status", "Status")}
              {head("state", at === undefined ? "State" : "State now", "hide")}
              {head("tokens", "Tokens", "r")}
              <th className="r hide">{ofWindow ? "% of window" : "% of used"}</th>
              {head("chars", "Characters", "r hide")}
            </tr>
          </thead>
          <tbody>
            {before > 0 && <tr className="pad" aria-hidden="true"><td colSpan={COLUMNS} style={{ height: `${before}px` }} /></tr>}
            {shown.map(({ index }) => {
              const r = rows[index];
              return r && <BlockRow key={r.block.id} index={index} b={r.block} tokens={r.tokens} pct={ofWindow ? r.ofWindow : r.ofUsed} max={max} def={types.get(r.block.type)} on={r.block.id === openId} />;
            })}
            {after > 0 && <tr className="pad" aria-hidden="true"><td colSpan={COLUMNS} style={{ height: `${after}px` }} /></tr>}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="hint">No blocks here.</p>}
    </section>
  );
});
