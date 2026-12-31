// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Block content reads. The block id is looked up in the view, the bytes come from the byte range that
// the block recorded in the session file, and the adapter finds the content in them.
import type { Adapter } from "../core/adapter/adapter.js";
import { contentKind, redactContent } from "../core/redact/index.js";
import type { FsPort } from "../core/store/fsport.js";
import type { Block, BlockContent } from "../core/types.js";

const MAX_LINE = 8 * 1024 * 1024;

type ContentResult = { ok: true; body: BlockContent } | { ok: false; status: number; reason: string };

interface ReadOptions {
  adapter: Adapter;
  fs: FsPort;
  reveal: boolean;
  /** Shown for a block whose text is not in the session file. */
  noText?: string;
}

/** `path` is the session file. The whole text is redacted, unless the request may reveal it. */
export function readContent(path: string, b: Block, o: ReadOptions): ContentResult {
  const base = { id: b.id, type: b.type, title: b.title, chars: b.chars };
  if (!b.ref) {
    const note = o.noText ?? "The session file holds only the size of this block, not its text.";
    return { ok: true, body: { ...base, contentType: "text", content: "", redacted: false, findings: [], revealed: false, note } };
  }
  if (b.ref.byteLength > MAX_LINE) return { ok: false, status: 413, reason: "block too large to show" };
  const bytes = o.fs.readRange(path, b.ref.byteOffset, b.ref.byteLength);
  if (!bytes || bytes.length !== b.ref.byteLength) return { ok: false, status: 409, reason: "the file changed; reload the session" };
  const raw = o.adapter.readBlock(bytes, b);
  if (!raw) return { ok: false, status: 409, reason: "the line no longer matches the block; reload the session" };
  const text = "json" in raw ? JSON.stringify(raw.json, null, 2) : raw.text;
  if (!o.reveal) {
    const r = redactContent(text);
    return { ok: true, body: { ...base, contentType: r.contentType, content: r.text, redacted: r.findings.length > 0, findings: r.findings, revealed: false } };
  }
  const kind = contentKind(text);
  const content = kind.contentType === "json" ? JSON.stringify(kind.value, null, 2) : text;
  return { ok: true, body: { ...base, contentType: kind.contentType, content, redacted: false, findings: [], revealed: true } };
}
