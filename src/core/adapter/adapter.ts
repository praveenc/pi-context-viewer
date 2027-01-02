// The seam between the viewer and a session format. Only an adapter knows the field names of the
// session files. The CLI chooses the adapter and passes it to the server.
import type { CompiledManifest } from "../manifest/index.js";
import type { SessionStore } from "../store/confined.js";
import type { FramedLine } from "../tail/framer.js";
import type { Block, SessionHeader, SessionView } from "../types.js";

/** One session of the listing. */
export interface SessionEntry {
  header: SessionHeader;
  /** The session file, a .jsonl file in the sessions folder. The server never sends it to a client. */
  path: string;
}

/** The state of one open session. It changes only through these methods. */
export interface SessionReader {
  /** Add the next complete lines of the file, in file order. A malformed line is counted and never throws. */
  apply(lines: readonly FramedLine[]): void;
  /** Forget every line. The next `apply` starts again at byte 0. */
  reset(): void;
  /** The live state and the last activity, from the last `view` and the time of the file. It reads no file. */
  activity(mtimeMs: number): Pick<SessionHeader, "live" | "lastActivity">;
  /** The current state. Titles, prompts and call targets in it are redacted. */
  view(): SessionView;
}

/** The content of one block before redaction: a text, or a parsed JSON value. */
export type RawContent = { text: string } | { json: unknown };

export interface Adapter {
  /** Every session in the store. Ids match SESSION_ID_RE and titles are redacted. `manifest` gives the window sizes. */
  list(store: SessionStore, manifest: CompiledManifest): SessionEntry[];
  /** The listed session with this id, or null. No path is built from `id`. */
  find(store: SessionStore, id: string, manifest: CompiledManifest): SessionEntry | null;
  open(entry: SessionEntry, manifest: CompiledManifest): SessionReader;
  /** The content of `block` from the bytes of its line, or null when the line no longer matches the block. */
  readBlock(line: Buffer, block: Block): RawContent | null;
}
