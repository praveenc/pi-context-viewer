// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The open session and the open block are in the address, so a link and the browser's Back button work.
import { SESSION_ID_RE } from "../../core/store/ids.js";
import { getState, setState } from "./store.js";

const ROUTE = new RegExp(`^#/s/(${SESSION_ID_RE.source.slice(1, -1)})(?:\\?b=([^&]+))?$`, SESSION_ID_RE.flags);

/** The session id and the block id in the address, if they are there. */
export function readRoute(): { session?: string; block?: string } {
  const m = ROUTE.exec(location.hash);
  if (!m) return {};
  try {
    return { session: m[1], block: m[2] && decodeURIComponent(m[2]) };
  } catch {
    return { session: m[1] };
  }
}

export function showSession(id: string): void {
  location.hash = `#/s/${id}`;
}

export function openBlock(block: string): void {
  setState({ openId: block });
  const id = getState().currentId;
  if (id) location.hash = `#/s/${id}?b=${encodeURIComponent(block)}`;
}

export function closeBlock(): void {
  setState({ openId: undefined });
  const id = getState().currentId;
  if (id) showSession(id);
}
