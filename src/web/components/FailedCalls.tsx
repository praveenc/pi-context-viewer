// Every failed call of the session, one row per call, in the order of the session.
import { memo, useRef, type JSX } from "react";
import { plural } from "../lib/format.js";
import { type FailedCall } from "../lib/moment.js";
import { openBlock } from "../lib/nav.js";
import { useStore } from "../lib/store.js";
import { blockTitle, exitLabel } from "./common.js";

const MISSING = "not recorded";

function CallRow({ f, on }: { f: FailedCall; on: boolean }): JSX.Element {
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
      <td className="clip" data-tip={label ? `${reason}. The output can still be useful.` : reason}>{label ?? reason}</td>
    </tr>
  );
}

export const FailedCalls = memo(function FailedCalls({ calls }: { calls: FailedCall[] }): JSX.Element | null {
  const openId = useStore((s) => s.openId);
  if (calls.length === 0) return null;
  return (
    <section className="card" aria-labelledby="h-failed" data-testid="failed-calls">
      <div className="hd">
        <h2 id="h-failed">Failed calls</h2>
        <span className="hint">{plural(calls.length, "call")} of the whole session. Open a row to see the call.</span>
      </div>
      <div className="bt-scroll short" tabIndex={0} role="group" aria-label="Failed call rows">
        <table className="bt">
          <colgroup><col className="w-turn hide" /><col className="w-req" /><col className="w-tool" /><col /><col /></colgroup>
          <thead><tr><th className="hide">Turn</th><th>Request</th><th>Tool</th><th>Target</th><th>Reason</th></tr></thead>
          <tbody>{calls.map((f) => <CallRow key={f.block.id} f={f} on={f.block.id === openId} />)}</tbody>
        </table>
      </div>
    </section>
  );
});
