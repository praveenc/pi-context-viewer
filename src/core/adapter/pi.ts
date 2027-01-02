// The adapter for pi session files: the listing, one open session, and the content of a block.
import { createHash } from "node:crypto";
import { dirname, join, relative, sep } from "node:path";
import { headerFigures } from "../header.js";
import type { Piece } from "../ledger/entry.js";
import { parseLine, SessionLog } from "../ledger/log.js";
import { reduce } from "../ledger/reduce.js";
import type { CompiledManifest } from "../manifest/index.js";
import type { SessionStore } from "../store/confined.js";
import { SESSION_ID_RE } from "../store/ids.js";
import { LineFramer } from "../tail/framer.js";
import type { LiveState, SessionHeader } from "../types.js";
import type { Adapter, SessionEntry } from "./adapter.js";
import { decode } from "./pi-entries.js";

/** A link can lead back to a folder above it, so the walk has a limit. */
const MAX_DEPTH = 12;
const LIVE_MS = 10 * 60_000;

/** What one file says, whatever the other files hold. `header` is null for a file that is not a session. */
interface Read {
  size: number;
  mtimeMs: number;
  busy: boolean;
  header: Omit<SessionHeader, "live" | "childOf"> | null;
}

interface Row {
  path: string;
  read: Read;
}

/** One entry per file of a store, read with one version of the manifest. It holds headers only, never content. */
const caches = new WeakMap<SessionStore, { version: string; files: Map<string, Read> }>();

const lastActivityOf = (log: SessionLog, mtimeMs: number): string =>
  [...log.entries.values()].at(-1)?.timestamp ?? log.header?.timestamp ?? new Date(mtimeMs).toISOString();

function readFile(store: SessionStore, path: string, size: number, mtimeMs: number, manifest: CompiledManifest): Read {
  const out: Read = { size, mtimeMs, busy: false, header: null };
  const bytes = store.readFile(path);
  if (!bytes) return out;
  const log = new SessionLog(decode);
  log.add(new LineFramer().push(bytes));
  if (!log.header) return out;
  const { id, timestamp, parentSession } = log.header;
  const { view, busy } = reduce(log, manifest, false);
  out.busy = busy;
  out.header = { id, lastActivity: lastActivityOf(log, mtimeMs), ...view.session, ...headerFigures(view) };
  if (timestamp !== undefined) out.header.createdAt = timestamp;
  if (parentSession !== undefined) out.header.parentSession = parentSession;
  return out;
}

/** Every session file, in path order. A file is read again only when its size, its time or the manifest changed. */
function scan(store: SessionStore, manifest: CompiledManifest): Row[] {
  const cache = caches.get(store);
  const old = cache?.version === manifest.version ? cache.files : new Map<string, Read>();
  const now = new Map<string, Read>();
  const walk = (dir: string, depth: number): void => {
    for (const name of store.readdir(dir)) {
      const path = join(dir, name);
      const st = store.stat(path);
      if (st?.isDirectory && depth < MAX_DEPTH) walk(path, depth + 1);
      if (!st?.isFile || !name.endsWith(".jsonl")) continue;
      const known = old.get(path);
      now.set(path, known?.size === st.size && known.mtimeMs === st.mtimeMs ? known : readFile(store, path, st.size, st.mtimeMs, manifest));
    }
  };
  walk(store.root, 0);
  caches.set(store, { version: manifest.version, files: now });
  const key = (p: string): string => relative(store.root, p).split(sep).join("/");
  return [...now]
    .filter(([, read]) => read.header)
    .map(([path, read]) => ({ path, read, key: key(path) }))
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}

function liveState(r: Pick<Read, "mtimeMs" | "busy">): LiveState {
  if (Date.now() - r.mtimeMs > LIVE_MS) return "idle";
  return r.busy ? "live" : "recent";
}

/** The id of each session: that of its header, or with a suffix from its path when the id is taken or cannot be in a URL. */
function assignIds(rows: readonly Row[], root: string): Map<string, string> {
  const ids = new Map<string, string>();
  const taken = new Set<string>();
  for (const { path, read } of rows) {
    const own = read.header!.id;
    const valid = SESSION_ID_RE.test(own);
    let id = own;
    if (!valid || taken.has(own)) {
      const rel = relative(root, path).split(sep).join("/");
      id = `${valid ? own : "session"}-${createHash("sha256").update(rel).digest("hex").slice(0, 8)}`;
    }
    taken.add(id);
    ids.set(path, id);
  }
  return ids;
}

/** The session file whose folder holds `path`. The nearest one counts. */
function parentOf(path: string, root: string, ids: ReadonlyMap<string, string>): string | undefined {
  for (let dir = dirname(path); dir.length > root.length; dir = dirname(dir)) {
    const id = ids.get(`${dir}.jsonl`);
    if (id !== undefined) return id;
  }
  return undefined;
}

function list(store: SessionStore, manifest: CompiledManifest): SessionEntry[] {
  const rows = scan(store, manifest);
  const ids = assignIds(rows, store.root);
  const children = new Map<string | undefined, SessionEntry[]>();
  for (const { path, read } of rows) {
    const childOf = parentOf(path, store.root, ids);
    const header: SessionHeader = { ...read.header!, id: ids.get(path)!, live: liveState(read) };
    if (childOf !== undefined) header.childOf = childOf;
    const group = children.get(childOf);
    if (group) group.push({ header, path });
    else children.set(childOf, [{ header, path }]);
  }
  // A child comes right after its parent.
  const under = (id: string | undefined): SessionEntry[] => (children.get(id) ?? []).flatMap((e) => [e, ...under(e.header.id)]);
  return under(undefined);
}

function pieceOf(bytes: Buffer, blockId: string, chars: number): Piece | undefined {
  const o = parseLine(bytes);
  const d = o ? decode(o, 0, bytes.length, true) : undefined;
  if (!d || !("entry" in d) || !blockId.startsWith(`${d.entry.id}:`)) return undefined;
  const { id, edit, pieces } = d.entry;
  // The line of an edit does not say what kind of entry it changes. The size tells the readings apart.
  const readings = edit?.make ? (["user", "assistant", "result", "extension"] as const).flatMap((kind) => edit.make!(kind)) : pieces;
  return readings.find((p) => `${id}:${p.suffix}` === blockId && p.chars === chars);
}

export const piAdapter: Adapter = {
  list,
  find: (store, id, manifest) => list(store, manifest).find((e) => e.header.id === id) ?? null,
  open(_entry, manifest) {
    let log = new SessionLog(decode);
    let busy = false;
    return {
      apply: (lines) => log.add(lines),
      reset: () => void (log = new SessionLog(decode)),
      activity: (mtimeMs) => ({ live: liveState({ mtimeMs, busy }), lastActivity: lastActivityOf(log, mtimeMs) }),
      view: () => {
        const r = reduce(log, manifest);
        busy = r.busy;
        return r.view;
      },
    };
  },
  readBlock: (line, block) => pieceOf(line, block.id, block.chars)?.content?.() ?? null,
};
