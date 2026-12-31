// The content of one block, read from the server. Same origin only; React inserts it as text.
import type { BlockContent } from "../../core/types.js";

/** `reveal` asks for the text without masks. The server wants the header too, so that a link cannot do it. */
export async function fetchContent(sessionId: string, blockId: string, reveal: boolean): Promise<BlockContent> {
  const url = `/api/sessions/${encodeURIComponent(sessionId)}/blocks/${encodeURIComponent(blockId)}${reveal ? "?reveal=1" : ""}`;
  const r = await fetch(url, { credentials: "same-origin", cache: "no-store", headers: reveal ? { "X-PCV-Reveal": "1" } : {} });
  const body = (await r.json()) as BlockContent & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}
