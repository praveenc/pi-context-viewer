// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The inspector: the end point of every drill-down. It slides in over the page from the right and
// never changes the layout. On a phone it takes the whole screen.
import { useEffect, useRef } from "react";
import type { Block, SessionView } from "../../core/types.js";
import { gapRequest } from "../lib/moment.js";
import { getState } from "../lib/store.js";
import { BlockView } from "./InspectorBlock.js";
import "./inspector.css";

export interface InspectorProps {
  sessionId: string;
  view: SessionView;
  /** The open block. The caller takes it from the current view, so its state is live. */
  block: Block;
  onClose: () => void;
  /** Open another block, for example the call of a result. */
  onSelect: (blockId: string) => void;
}

export function Inspector({ sessionId, view, block, onClose, onSelect }: InspectorProps) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // The gap of an earlier request comes from its usage point, so the view has no block for it.
  const present = gapRequest(block.id) !== undefined || view.blocks.some((b) => b.id === block.id);
  const title = block.type === "unattributed" ? "Not explained by the session file" : block.title;

  // Focus goes back to where it came from, for example the row of the table.
  useEffect(() => {
    const from = document.activeElement;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !getState().pickerOpen) close.current();
    };
    document.addEventListener("keydown", onKey);
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      if (from instanceof HTMLElement || from instanceof SVGElement) {
        if (from.isConnected) from.focus({ preventScroll: true });
      }
    };
  }, []);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    // The link that was pressed is gone in the new view.
    if (document.activeElement === document.body) closeButton.current?.focus({ preventScroll: true });
  }, [block.id]);

  return (
    <aside className="side" aria-label="Block details">
      <div className="sh">
        <h2>{title}</h2>
        <button ref={closeButton} type="button" className="ib" onClick={onClose} data-tip="Close (Esc)" aria-label="Close block details">×</button>
      </div>
      <div className="sb" ref={body} tabIndex={0} role="region" aria-label="Details">
        {present ? <BlockView sessionId={sessionId} view={view} b={block} onSelect={onSelect} /> : <p className="note" role="status">This block is no longer in the session.</p>}
      </div>
    </aside>
  );
}
