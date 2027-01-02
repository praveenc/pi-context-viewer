// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// One block in the inspector: where it is, what it costs, what belongs to it and its content.
import type { JSX, ReactNode } from "react";
import type { Block, Provenance, SessionView } from "../../core/types.js";
import { fmtPct, fmtTokens, PROVENANCE } from "../lib/format.js";
import { GAP_TYPE } from "../lib/moment.js";
import { exitLabel } from "./common.js";
import { BlockBody } from "./Content.js";

const STATE: Record<Block["state"], string> = {
  in: "in context",
  leaving: "leaving: in the last request, not in the next",
  waiting: "waiting for the next request",
  out: "out of the context",
};

const REASON: Record<NonNullable<Block["reason"]>, string> = {
  compaction: "a compaction left it behind",
  edit: "a context edit left it out",
  replaced: "a later copy replaced or removed it",
  model: "it is the thinking of another model",
};

const META: Record<string, string> = { server: "MCP server", skill: "Skill", path: "Path", section: "Prompt section", customType: "Extension type", count: "Count", opaque: "Encrypted by the provider" };

/** Shown elsewhere in the inspector. */
const META_HIDDEN = new Set(["tool", "nestedComplete", "promptRecorded"]);

/** An estimate starts with "~". */
const est = (p: Provenance, text: string): string => (p === "estimated" ? `~${text}` : text);

const spanText = (spans: Block["spans"]): string => (spans.length ? spans.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ") : "none");

function share(view: SessionView, b: Block, pct: number | null, ofWindow: boolean): string {
  if (pct !== null) return pct === 0 ? "0%" : est(b.provenance.tokens, fmtPct(pct));
  if (b.state === "waiting") return "not counted while it waits";
  return ofWindow && (view.window.sizeTokens === null || b.type === GAP_TYPE) ? "window size unknown" : "not recorded";
}

function Gap({ b }: { b: Block }): JSX.Element {
  return (
    <p className="why">
      The provider counted more tokens than the viewer can assign to a block. This is the difference.{" "}
      {b.meta.promptRecorded === false ? "The session file does not record the system prompt and the tool schemas, so they are probably a large part of it." : "Token counts of the blocks are estimates, and a request can carry text that the file does not hold."}
      {" "}It has no content to show.
    </p>
  );
}

function Nested({ b }: { b: Block }): JSX.Element | null {
  const incomplete = b.meta.nestedComplete === false;
  if (!b.nested?.length && !incomplete) return null;
  return (
    <>
      <h3>Nested calls <span>they take no tokens in the window</span></h3>
      {incomplete && <p className="note">The record of nested calls is not complete.</p>}
      {b.nested?.map((c, i) => (
        <div key={i} className="li">
          <span className="n">{c.name}{c.server && <span className="hint"> {c.server}</span>}</span>
          <span className="v">{c.status}</span>
          <span className="hint">{`${c.argumentsBytes.toLocaleString("en-US")} bytes of arguments, ${c.durationMs === undefined ? "duration not recorded" : `${c.durationMs.toLocaleString("en-US")} ms`}`}</span>
        </div>
      ))}
    </>
  );
}

function Linked({ view, b, onSelect }: { view: SessionView; b: Block; onSelect: (id: string) => void }): JSX.Element | null {
  const call = b.call;
  if (!call) return null;
  const link = (x: Block, label: string): JSX.Element => <p key={x.id}><button type="button" className="lnk" onClick={() => onSelect(x.id)}>{label}: {x.title}</button></p>;
  if (call.id !== b.id) {
    const from = view.blocks.find((x) => x.id === call.id);
    return from ? link(from, "Open the call") : <p className="hint">The call is not in this view.</p>;
  }
  const results = view.blocks.filter((x) => x.call?.id === b.id && x.id !== b.id);
  if (results.length) return <>{results.map((x) => link(x, "Open the result"))}</>;
  return <p className="hint">{b.status === "pending" ? "The call has no result yet." : "The result is not recorded."}</p>;
}

function Facts({ view, b }: { view: SessionView; b: Block }): JSX.Element {
  const gap = b.type === GAP_TYPE;
  const rows: [string, ReactNode][] = [
    ["Part", b.aspect],
    ["Type", b.type],
  ];
  // The state is that of now. The gap of an earlier request has none: it belongs to that request only.
  if (!gap || !b.spans.length) rows.push(["State", b.reason ? `${STATE[b.state]}, because ${REASON[b.reason]}` : STATE[b.state]]);
  if (!gap || b.spans.length) rows.push(["In requests", spanText(b.spans)]);
  rows.push(
    ["Characters", gap ? "none, it has no text" : `${est(b.provenance.chars, fmtTokens(b.chars))} (${b.provenance.chars})`],
    ["Tokens", <span title={PROVENANCE[b.provenance.tokens].help}>{`${est(b.provenance.tokens, fmtTokens(b.tokens))} (${b.provenance.tokens})`}</span>],
    ["Of window", share(view, b, b.pctOfWindow, true)],
    ["Of used", share(view, b, b.pctOfUsed, false)],
  );
  if (b.status) rows.push(["Status", b.status]);
  if (b.turnIndex !== undefined) rows.push(["Turn", b.turnIndex]);
  if (!gap) rows.push(["Time", b.timestamp ? new Date(b.timestamp).toLocaleString() : "not recorded"]);
  if (b.call) rows.push(["Tool", <code>{b.call.tool}</code>], ["Argument", b.call.target ? <code>{b.call.target}</code> : "not recorded"]);
  if (b.call?.reason) rows.push(["Why it failed", <>{b.call.reason}{exitLabel(b) && <> <span className="tag" data-tip="The command printed something, so its output can still be useful">{exitLabel(b)}</span></>}</>]);
  for (const [k, v] of Object.entries(b.meta)) {
    if (!META_HIDDEN.has(k)) rows.push([META[k] ?? k, v === true ? "yes" : v === false ? "no" : String(v)]);
  }
  rows.push(["Block id", <code>{b.id}</code>]);
  return <dl className="kv">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

/** What came of a failed call: its result, and what the agent did next. */
function Failure({ sessionId, view, b, onSelect }: { sessionId: string; view: SessionView; b: Block; onSelect: (id: string) => void }): JSX.Element {
  const results = view.blocks.filter((x) => x.call?.id === b.id && x.type !== "tool.call");
  const next = b.call?.next;
  const after = next && view.blocks.find((x) => x.id === next.id);
  return (
    <>
      <h3>Result</h3>
      {results.length === 0 && <p className="hint">The result has no text.</p>}
      {results.map((r) => <BlockBody key={`${sessionId}/${r.id}`} sessionId={sessionId} block={r} />)}
      <h3>Next tool call {after && <span>{next.same ? "same call again" : "different call"}</span>}</h3>
      {after
        ? <><p className="next"><button type="button" className="lnk" onClick={() => onSelect(after.id)}>{after.title}</button></p><BlockBody key={`${sessionId}/${after.id}`} sessionId={sessionId} block={after} /></>
        : <p className="hint">The agent made no later tool call in this turn.</p>}
    </>
  );
}

export function BlockView({ sessionId, view, b, onSelect }: { sessionId: string; view: SessionView; b: Block; onSelect: (id: string) => void }): JSX.Element {
  const gap = b.type === GAP_TYPE;
  return (
    <>
      {gap && <Gap b={b} />}
      <Linked view={view} b={b} onSelect={onSelect} />
      <Facts view={view} b={b} />
      <Nested b={b} />
      {!gap && (
        <>
          <h3>{b.call?.id === b.id ? "Arguments" : "Content"}</h3>
          <BlockBody key={`${sessionId}/${b.id}`} sessionId={sessionId} block={b} />
        </>
      )}
      {b.status === "failed" && b.call?.id === b.id && <Failure sessionId={sessionId} view={view} b={b} onSelect={onSelect} />}
    </>
  );
}
