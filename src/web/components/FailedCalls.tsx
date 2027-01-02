// Every failed call of the session, one row per call, in the order of the session.
import { memo, useMemo, useRef, type JSX } from "react";
import type { Block } from "../../core/types.js";
import { plural } from "../lib/format.js";
import { type FailedCall } from "../lib/moment.js";
import { openBlock } from "../lib/nav.js";
import { useStore } from "../lib/store.js";
import { blockTitle, CAUSE_TEXT, CAUSE_TIP, exitLabel } from "./common.js";

const MISSING = "not recorded";

function Cause({ b, writer }: { b: Block; writer: Block | undefined }): JSX.Element {
  const cause = b.call?.cause;
  if (!cause) return <span className="hint">{MISSING}</span>;
  const tip = cause === "race" && writer ? `${CAUSE_TIP.race}. Written by ${blockTitle(writer)}` : CAUSE_TIP[cause];
  return <span data-cause={cause} data-tip={tip}>{CAUSE_TEXT[cause]}{cause === "race" && writer?.call && <span className="hint"> · {writer.call.tool}</span>}</span>;
}

function CallRow({ f, on, writer }: { f: FailedCall; on: boolean; writer: Block | undefined }): JSX.Element {
  const { block: b, request } = f;
  const target = b.call?.target || blockTitle(b);
  const reason = b.call?.reason ?? MISSING;
  const label = exitLabel(b);
  const button = useRef<HTMLButtonElement>(null);
  // The focus goes to the button first, so it can come back there when the details close.
  const go = (): void => {
    button.current?.focus({ preventScroll: true });
    openBlock(b.id);
  };
  return (
    <tr className={on ? "on" : undefined} data-block={b.id} data-testid="failed-row" onClick={go}>
      <td className="hide">{b.turnIndex || "start"}</td>
      <td>{request ?? <span className="hint">{MISSING}</span>}</td>
      <td className="clip" data-tip={b.call?.tool}>{b.call?.tool}</td>
      <td><div className="nm"><button ref={button} type="button" className="name" data-tip={target} onClick={(e) => { e.stopPropagation(); go(); }}>{target}</button></div></td>
      <td className="clip" data-testid="failed-cause"><Cause b={b} writer={writer} /></td>
      <td className="clip hide" data-tip={label ? `${reason}. The output can still be useful.` : reason}>{label ?? reason}</td>
    </tr>
  );
}

export const FailedCalls = memo(function FailedCalls({ calls, blocks }: { calls: FailedCall[]; blocks: Block[] }): JSX.Element | null {
  const openId = useStore((s) => s.openId);
  const byId = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);
  if (calls.length === 0) return null;
  return (
    <section className="card" aria-labelledby="h-failed" data-testid="failed-calls">
      <div className="hd">
        <h2 id="h-failed">Failed calls</h2>
        <span className="hint">{plural(calls.length, "call")} of the whole session. Open a row to see the call.</span>
      </div>
      <div className="bt-scroll short" tabIndex={0} role="group" aria-label="Failed call rows">
        <table className="bt">
          <colgroup><col className="w-turn hide" /><col className="w-req" /><col className="w-tool" /><col /><col className="w-cause" /><col className="hide" /></colgroup>
          <thead><tr><th className="hide">Turn</th><th>Request</th><th>Tool</th><th>Target</th><th>Cause</th><th className="hide">Reason</th></tr></thead>
          <tbody>{calls.map((f) => <CallRow key={f.block.id} f={f} on={f.block.id === openId} writer={f.block.call?.raceWith === undefined ? undefined : byId.get(f.block.call.raceWith)} />)}</tbody>
        </table>
      </div>
    </section>
  );
});
