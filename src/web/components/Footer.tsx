// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The page footer: the version, how numbers are counted, and the project links.
import type { JSX } from "react";
import type { Provenance } from "../../core/types.js";
import { PROVENANCE } from "../lib/format.js";
import { useStore } from "../lib/store.js";

const REPO = "https://github.com/praveenc/pi-context-viewer";
const COUNTED: [Provenance, string][] = [
  ["reported", "Reported by pi"],
  ["derived", "Derived from reported numbers"],
  ["estimated", "Estimated, shown with ~"],
];

export function Footer(): JSX.Element {
  const viewer = useStore((s) => s.viewerVersion);
  return (
    <footer className="foot">
      <div className="wrap fgrid2">
        <div className="fb">
          <span className="logo" aria-hidden="true">pcv</span>
          <div>
            <b>Pi context viewer</b>
            {viewer && <><br /><span data-testid="viewer-version">Version {viewer}</span></>}
            <br />Shows what fills an agent's context window, turn by turn.
          </div>
        </div>
        <div className="fl" data-testid="provenance-legend">
          <h2>How numbers are counted</h2>
          <ul>{COUNTED.map(([p, text]) => <li key={p} data-tip={PROVENANCE[p].help}>{PROVENANCE[p].mark} {text}</li>)}</ul>
        </div>
        <nav className="fl" aria-label="Project links">
          <h2>Project</h2>
          <ul>
            <li><a href={REPO} target="_blank" rel="noopener noreferrer">Source on GitHub</a></li>
            <li><a href={`${REPO}/issues`} target="_blank" rel="noopener noreferrer">Report an issue</a></li>
          </ul>
        </nav>
        <div className="fm">
          <span>Read from local session files. Nothing leaves this machine.</span>
        </div>
      </div>
    </footer>
  );
}
