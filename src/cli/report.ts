// `pcv report`: read the store once, print the findings as JSON to stdout, and exit (spec 7.1, D-54).
// It starts no server, keeps no state and writes no file.
import type { Adapter, SessionEntry } from "../core/adapter/adapter.js";
import { BUILTIN } from "../core/manifest/index.js";
import { periodReport, sessionReport, type PeriodSession } from "../core/report/index.js";
import { confinedFs, type SessionStore } from "../core/store/confined.js";
import { LineFramer } from "../core/tail/framer.js";
import type { SessionView } from "../core/types.js";
import { viewerVersion } from "../core/version.js";
import type { Args } from "./pcv.js";

const TOP = 10;

function viewOf(store: SessionStore, adapter: Adapter, e: SessionEntry): SessionView | null {
  const bytes = store.readFile(e.path);
  if (!bytes) return null;
  const r = adapter.open(e, BUILTIN);
  r.apply(new LineFramer().push(bytes));
  return r.view();
}

/** The exit code: 0 with a report, 3 for an unknown session, 1 when the store cannot be read. */
export function report(a: Args, adapter: Adapter, now = Date.now(), out = process.stdout, err = process.stderr): number {
  let store: SessionStore;
  let list: SessionEntry[];
  try {
    store = confinedFs(`${a.piHome}/sessions`);
    list = adapter.list(store, BUILTIN);
  } catch (e) {
    err.write(`pcv: cannot read the session store: ${(e as Error).message}\n`);
    return 1;
  }
  const top = a.top ?? TOP;
  const version = viewerVersion();
  const r = a.report!;
  if ("session" in r) {
    const e = list.find((x) => x.header.id === r.session);
    const v = e && viewOf(store, adapter, e);
    if (!e || !v) {
      err.write(`pcv: no session with the id ${r.session}\n`);
      return 3;
    }
    out.write(`${JSON.stringify(sessionReport(e.header, v, top, version), null, 2)}\n`);
    return 0;
  }
  const from = now - r.sinceMs;
  const sessions: PeriodSession[] = [];
  for (const e of list) {
    if (!(Date.parse(e.header.lastActivity) >= from)) continue;
    const v = viewOf(store, adapter, e);
    if (v) sessions.push({ header: e.header, view: v });
  }
  out.write(`${JSON.stringify(periodReport(sessions, r.since, top, version), null, 2)}\n`);
  return 0;
}
