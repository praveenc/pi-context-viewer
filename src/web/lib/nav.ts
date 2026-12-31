// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The open session is in the address, so a link and the browser's Back button work.
import { SESSION_ID_RE } from "../../core/store/ids.js";

const ROUTE = new RegExp(`^#/s/(${SESSION_ID_RE.source.slice(1, -1)})$`, SESSION_ID_RE.flags);

/** The session id in the address, if there is one. */
export function readRoute(): string | undefined {
  return ROUTE.exec(location.hash)?.[1];
}

export function showSession(id: string): void {
  location.hash = `#/s/${id}`;
}
