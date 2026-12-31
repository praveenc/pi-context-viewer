// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The app shell. With no session open, the session list. With one open, its header and stream state.
import { useEffect, type JSX } from "react";
import { follow, goHome, loadManifest } from "./lib/api.js";
import { readRoute } from "./lib/nav.js";
import { getState, useStore } from "./lib/store.js";
import { Footer } from "./components/Footer.js";
import { SessionBrowser } from "./components/SessionBrowser.js";
import { Tooltip } from "./components/Tooltip.js";
import { TopBar } from "./components/TopBar.js";

function syncRoute(): void {
  const id = readRoute();
  if (id && id !== getState().currentId) follow(id);
  if (!id && getState().currentId) goHome();
}

export function App(): JSX.Element {
  const current = useStore((s) => s.currentId);
  const loaded = useStore((s) => s.data !== undefined);
  const pickerOpen = useStore((s) => s.pickerOpen);
  const missing = useStore((s) => s.stream === "missing");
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
        {current && !loaded && !missing && <p className="empty" role="status" data-testid="loading">Loading the session…</p>}
        {current && !loaded && missing && (
          <p className="empty" role="alert" data-testid="missing">
            This session does not exist. <button type="button" className="lnk" onClick={goHome}>Show all sessions</button>
          </p>
        )}
        {current && loaded && <main className="empty" data-testid="placeholder">The pi ledger is not built yet</main>}
        <Footer />
      </div>
      {current && pickerOpen && <SessionBrowser mode="dialog" />}
      <Tooltip />
    </>
  );
}
