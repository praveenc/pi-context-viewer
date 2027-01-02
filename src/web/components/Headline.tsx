// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The headline: the window of the last request, what waits for the next one, the gap, the wasted
// requests, the cost and the other branches. It always shows the last request, also when the page shows an earlier one.
import { memo, type JSX, type ReactNode } from "react";
import type { Block, SessionView } from "../../core/types.js";
import { fmtPct, fmtTokens, plural } from "../lib/format.js";
import { GAP_LABEL, GAP_TYPE } from "../lib/moment.js";
import { openBlock } from "../lib/nav.js";
import { setFilter, setState } from "../lib/store.js";
import { CostText, Tok, useNumberStyle } from "./common.js";

function Figure({ label, value, children }: { label: string; value: ReactNode; children: ReactNode }): JSX.Element {
  return (
    <div className="kpi">
      <h2 className="l">{label}</h2>
      <div className="v">{value}</div>
      <div className="d">{children}</div>
    </div>
  );
}

function show(state: "waiting" | "leaving"): void {
  setState({ at: undefined });
  setFilter({ state, part: undefined, turn: undefined });
  document.getElementById("h-blocks")?.scrollIntoView?.({ block: "center" });
}

type Props = Pick<SessionView, "window" | "cost" | "branches" | "wasted"> & { requests: number; blocks: Block[] };

export const Headline = memo(function Headline({ window: w, cost, branches, wasted, requests, blocks }: Props): JSX.Element {
  useNumberStyle();
  const gap = blocks.find((b) => b.type === GAP_TYPE);
  const waiting = blocks.filter((b) => b.state === "waiting").length;
  const leaving = blocks.filter((b) => b.state === "leaving").length;
  const pct = w.usagePercentage;
  return (
    <section className="kpis" aria-label="Context window" data-testid="headline">
      <Figure label="Context used" value={requests ? <Tok v={w.usedTokens} p={w.usedProvenance} /> : <span className="words">No request yet</span>}>
        {requests > 0 && (w.sizeTokens === null ? <p>window size unknown</p> : <p>{pct !== null && <><b>{fmtPct(pct)}</b> </>}of {fmtTokens(w.sizeTokens)} tokens</p>)}
        {pct !== null && <span className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, pct)}%` }} /></span>}
        {requests > 0 && !w.usageKnown && <p>Estimate: the token total of the last request is not recorded</p>}
      </Figure>
      <Figure label="Next request" value={<Tok v={w.waitingTokens} p="estimated" />}>
        <p>tokens waiting for the next request</p>
        {waiting > 0 && <button type="button" className="lnk" onClick={() => show("waiting")}>Show {plural(waiting, "waiting block")}</button>}
        {leaving > 0 && <button type="button" className="lnk" onClick={() => show("leaving")}>Show {plural(leaving, "leaving block")}</button>}
      </Figure>
      <Figure label={GAP_LABEL} value={gap ? <Tok v={gap.tokens} p={gap.provenance.tokens} /> : <span className="words">{w.usageKnown ? "None" : "not recorded"}</span>}>
        {gap && gap.meta.promptRecorded === false && <p>The file does not record the system prompt and tool schemas of this request</p>}
        {gap && <button type="button" className="lnk" onClick={() => openBlock(gap.id)}>What this is</button>}
        {!gap && <p>{w.usageKnown ? "The blocks explain every token" : "It needs the token total of the last request"}</p>}
      </Figure>
      <Figure label="Wasted requests" value={wasted.requests ? <Tok v={wasted.tokens} p={wasted.provenance ?? "estimated"} /> : <span className="words">None</span>}>
        {wasted.requests > 0 && <p>in <b>{plural(wasted.requests, "request")}</b>{wasted.share !== null && ` (${fmtPct(wasted.share)})`}</p>}
        <p>{wasted.requests > 0 ? "only to repeat failed calls" : "No request only repeated a failed call"}</p>
      </Figure>
      <Figure label="Session cost" value={cost && cost.total !== null ? <CostText usd={cost.total} provenance={cost.provenance.total} partial={cost.partial} /> : <span className="words">not recorded</span>}>
        {cost && <p>This branch: <CostText usd={cost.activePath} provenance={cost.provenance.activePath} /></p>}
        {cost && cost.extra !== 0 && <p>Tools and summaries: <CostText usd={cost.extra} provenance={cost.provenance.extra} /></p>}
        {cost?.partial && <p>Some usage has no recorded cost, so the total is too low</p>}
      </Figure>
      <Figure label="Other branches" value={branches.other ? branches.other.toLocaleString("en-US") : <span className="words">None</span>}>
        {(branches.other > 0 || Boolean(cost?.otherBranches)) && <p>Their cost: <CostText usd={cost?.otherBranches} provenance={cost?.provenance.otherBranches} /></p>}
        {branches.other > 0 && <p>The page shows only the active branch</p>}
      </Figure>
    </section>
  );
});
