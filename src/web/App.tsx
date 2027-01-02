// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The app shell. With no session open, the session list. With one open, one column: the headline, the
// chart, the turns and the blocks, with the inspector over it.
import { useEffect, useMemo, useRef, type JSX } from "react";
import { follow, goHome, loadManifest } from "./lib/api.js";
import { eventsOf, failedCallsOf, firstFailedCalls, GAP_TYPE, gapAt, gapRequest, partsByType } from "./lib/moment.js";
import { closeBlock, openBlock, readRoute } from "./lib/nav.js";
import { getState, setState, useStore, type SessionData } from "./lib/store.js";
import { BlocksTable } from "./components/BlocksTable.js";
import { ContextChart } from "./components/ContextChart.js";
import { Diagnostics } from "./components/Diagnostics.js";
import { FailedCalls } from "./components/FailedCalls.js";
import { Footer } from "./components/Footer.js";
import { Headline } from "./components/Headline.js";
import { Inspector } from "./components/Inspector.js";
import { SessionBrowser } from "./components/SessionBrowser.js";
import { Tooltip } from "./components/Tooltip.js";
import { TopBar } from "./components/TopBar.js";
import { Turns } from "./components/Turns.js";

function syncRoute(): void {
  const { session, block } = readRoute();
  if (session && session !== getState().currentId) follow(session);
  if (!session && getState().currentId) goHome();
  if (getState().openId === block) return;
  setState({ openId: block });
  // A link to the gap of a request shows that request too.
  const request = gapRequest(block);
  if (request !== undefined) setState({ at: request });
}

/** The details give the focus back to where it was. When that place is gone, it goes to the row, or to the table. */
function useFocusBack(openId: string | undefined): void {
  const last = useRef<string>(undefined);
  useEffect(() => {
    const closed = last.current;
    last.current = openId;
    if (openId !== undefined || closed === undefined || document.activeElement !== document.body) return;
    const row = [...document.querySelectorAll<HTMLElement>("[data-open]")].find((e) => e.dataset.open === closed);
    (row ?? document.getElementById("h-blocks"))?.focus({ preventScroll: true });
  }, [openId]);
}

function Dashboard({ data, id }: { data: SessionData; id: string }): JSX.Element {
  const chosen = useStore((s) => s.at);
  const openId = useStore((s) => s.openId);
  const { blocks, usage, header } = data;
  const parts = useMemo(() => partsByType(blocks), [blocks]);
  const failed = useMemo(() => failedCallsOf(blocks, usage.length), [blocks, usage.length]);
  const events = useMemo(() => eventsOf(usage, blocks, failed), [usage, blocks, failed]);
  const failedCalls = useMemo(() => firstFailedCalls(failed), [failed]);
  const at = chosen !== undefined && chosen < usage.length ? chosen : undefined;
  const view = useMemo(() => ({ ...data, session: header }), [data, header]);
  const block = useMemo(() => {
    const request = gapRequest(openId);
    return request === undefined ? blocks.find((b) => b.id === openId) : gapAt(usage[request - 1]);
  }, [blocks, usage, openId]);
  // A gap is not a block: a request without one has nothing to show.
  const shownId = block || !openId?.startsWith(GAP_TYPE) ? openId : undefined;
  useFocusBack(shownId);
  return (
    <>
      <main className="wrap page" data-testid="dashboard">
        <Headline window={data.window} cost={data.cost} branches={data.branches} wasted={data.wasted} requests={usage.length} blocks={blocks} />
        <Diagnostics d={data.diagnostics} />
        <ContextChart usage={usage} parts={parts} events={events} at={at ?? usage.length} />
        <Turns turns={data.turns} failedCalls={failedCalls} usage={usage} parts={parts} />
        <FailedCalls calls={failed} blocks={blocks} />
        <BlocksTable blocks={blocks} usage={usage} at={at} />
      </main>
      {shownId !== undefined && <Inspector sessionId={id} view={view} block={block} onClose={closeBlock} onSelect={openBlock} />}
    </>
  );
}

export function App(): JSX.Element {
  const current = useStore((s) => s.currentId);
  const data = useStore((s) => s.data);
  const pickerOpen = useStore((s) => s.pickerOpen);
  const missing = useStore((s) => s.stream === "missing");
  const problem = useStore((s) => s.problem);
  useEffect(() => {
    void loadManifest();
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);
  return (
    <>
      <div className={current ? "shell" : "shell home"} inert={Boolean(current && pickerOpen)}>
        <TopBar />
        {!current && <main className="home-main"><SessionBrowser mode="page" /></main>}
        {current && problem !== undefined && (
          <p className="empty" role="alert" data-testid="problem">
            This session cannot be read. {problem} pcv tries again every 5 seconds.{data && " The page shows the last data that it read."}
          </p>
        )}
        {current && !data && !missing && problem === undefined && <p className="empty" role="status" data-testid="loading">Loading the session…</p>}
        {current && !data && missing && (
          <p className="empty" role="alert" data-testid="missing">
            This session does not exist. <button type="button" className="lnk" onClick={goHome}>Show all sessions</button>
          </p>
        )}
        {current && data && <Dashboard key={current} id={current} data={data} />}
        <Footer />
      </div>
      {current && pickerOpen && <SessionBrowser mode="dialog" />}
      <Tooltip />
    </>
  );
}
