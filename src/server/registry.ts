// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// One follower per watched session: a tailer of the session file, the adapter's reader of its lines,
// and the stream clients. The first load reads the file in chunks and reports progress.
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { closeSync, fstatSync, readSync } from "node:fs";
import type { ServerResponse } from "node:http";
import type { Adapter, SessionEntry, SessionReader } from "../core/adapter/adapter.js";
import { headerFigures } from "../core/header.js";
import type { CompiledManifest } from "../core/manifest/index.js";
import type { SessionStore } from "../core/store/confined.js";
import { LineFramer } from "../core/tail/framer.js";
import { Tailer } from "../core/tail/tailer.js";
import type { SessionHeader, SessionView } from "../core/types.js";
import { diff, remember, snapshotOf, type Sent } from "./delta.js";
import { SECURITY_HEADERS } from "./guards.js";

const HEARTBEAT_MS = 500;
/** The live state is read again every this many heartbeats, and a load that failed starts again. */
const REFRESH_BEATS = 10;
const RING = 512;
const GRACE_MS = 10_000;
const LOAD_CHUNK = 4 * 1024 * 1024;

/** A load can fail on a read error. The requests that wait for it answer 500; nothing else must see it. */
const ignore = (): void => undefined;

/** Run adapter code from a timer. An error there must not stop the process; the next change or beat tries again. */
function safely(fn: () => void): void {
  try {
    fn();
  } catch {
    // see above
  }
}

/** Why a load failed, for the page. It never holds a path. */
function reasonOf(e: unknown): string {
  const code = (e as NodeJS.ErrnoException | undefined)?.code;
  if (code === "EACCES" || code === "EPERM") return "pcv has no permission to read the session file. Give your user read access to it.";
  return code ? `The system could not read the session file (${code}).` : "pcv could not process the session file.";
}

export interface RegistryOptions {
  pollMs?: number;
  /** How long a session stays open with no stream client. Default 10 s. */
  graceMs?: number;
  /** Bytes read per step of the first load. Default 4 MB. Tests use a small value to make many steps. */
  loadChunkBytes?: number;
}

function write(res: ServerResponse, event: string, data: unknown, id?: string): void {
  res.write(`${id !== undefined ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function openStream(res: ServerResponse): void {
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/event-stream; charset=utf-8",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 1000\n\n");
}

class Follower extends EventEmitter {
  private reader: SessionReader;
  private sent: Sent;
  private last: SessionView;
  private seq = 0;
  /**
   * Changes on every rebuild and every server start. Event ids are "<incarnation>.<seq>", so a
   * client can only resume against the same state it last saw; any other id gets a snapshot.
   */
  private incarnation = "";
  private ring: { seq: number; delta: unknown }[] = [];
  private readonly clients = new Set<ServerResponse>();
  private tailer: Tailer | undefined;
  private heartbeat: NodeJS.Timeout | undefined;
  private flushTimer: NodeJS.Immediate | undefined;
  private graceTimer: NodeJS.Timeout | undefined;
  /** Changes on each rebuild. A load of an older generation stops and writes nothing more. */
  private gen = 0;
  private loading: Promise<void> | undefined;
  loaded = false;
  /** Why the last load failed. Undefined again when a load is complete. */
  private problem: string | undefined;
  private retry = false;
  private stopped = false;
  private beats = 0;

  constructor(
    private entry: SessionEntry,
    /** The real path of the session file, checked by the store. */
    readonly file: string,
    private manifest: CompiledManifest,
    private readonly adapter: Adapter,
    private readonly store: SessionStore,
    private readonly opts: RegistryOptions,
  ) {
    super();
    this.reader = adapter.open(entry, manifest);
    this.last = this.reader.view();
    this.sent = remember(this.last);
    this.incarnate();
  }

  private incarnate(): void {
    this.incarnation = randomBytes(6).toString("hex");
  }

  private eid(seq = this.seq): string {
    return `${this.incarnation}.${seq}`;
  }

  /** Load the file and start watching. Resolves when the first load is complete. */
  start(): Promise<void> {
    this.loading ??= this.load().catch((e: unknown) => {
      this.failed(e);
      throw e;
    });
    return this.loading;
  }

  private failed(e: unknown): void {
    this.problem = reasonOf(e);
    this.retry = true;
    for (const res of this.clients) write(res, "failed", { reason: this.problem });
  }

  private async load(): Promise<void> {
    this.heartbeat ??= setInterval(() => this.beat(), HEARTBEAT_MS);
    const gen = this.gen;
    const at = await this.readAll(gen);
    if (this.stopped) return;
    if (gen !== this.gen) return this.start(); // a rebuild started a new load: wait for that one
    const tailer = new Tailer(this.file, { ...at, open: this.store.open, ...(this.opts.pollMs === undefined ? {} : { pollMs: this.opts.pollMs }) });
    this.tailer = tailer;
    tailer.on("lines", (ls) => {
      if (this.tailer !== tailer) return; // a tailer replaced by a rebuild
      this.reader.apply(ls);
      this.schedule();
    });
    tailer.on("reset", () => void this.rebuild().catch(ignore));
    tailer.on("error", () => undefined);
    tailer.start();
    if (gen !== this.gen) return this.start(); // the first read of the tailer found a new file
    const v = this.reader.view();
    this.loaded = true;
    this.problem = undefined;
    this.mark(v);
    this.broadcastSnapshot();
  }

  /** Read the file in chunks, yielding between chunks so progress reaches the clients. */
  private async readAll(gen: number): Promise<{ startOffset: number; startLine: number; ino?: number }> {
    let fd: number;
    try {
      fd = this.store.open(this.file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      return { startOffset: 0, startLine: 0 }; // the tailer waits for the file
    }
    const framer = new LineFramer();
    try {
      const st = fstatSync(fd);
      const total = st.size;
      const buf = Buffer.allocUnsafe(Math.min(this.opts.loadChunkBytes ?? LOAD_CHUNK, Math.max(1, total)));
      let at = 0;
      while (at < total && !this.stopped && gen === this.gen) {
        const n = readSync(fd, buf, 0, Math.min(buf.length, total - at), at);
        if (n <= 0) break;
        at += n;
        this.reader.apply(framer.push(buf.subarray(0, n)));
        this.progress(at, total);
        await new Promise((r) => setImmediate(r));
      }
      return { startOffset: framer.offset, startLine: framer.line, ino: st.ino };
    } finally {
      closeSync(fd);
    }
  }

  /** The file shrank or was replaced, or the manifest changed: read again from byte 0. */
  private async rebuild(manifest?: CompiledManifest): Promise<void> {
    this.gen += 1;
    this.stopReading();
    if (manifest) {
      this.manifest = manifest;
      this.reader = this.adapter.open(this.entry, manifest);
    } else this.reader.reset();
    this.last = this.reader.view();
    this.incarnate();
    this.loading = undefined;
    this.loaded = false;
    await this.start();
  }

  private schedule(): void {
    if (this.flushTimer || !this.loaded) return;
    this.flushTimer = setImmediate(() => {
      this.flushTimer = undefined;
      safely(() => this.flush());
    });
  }

  /** Record a view that the clients get as a snapshot. No older delta leads to it. */
  private mark(v: SessionView, sent = remember(v)): void {
    this.seq += 1;
    this.last = v;
    this.sent = sent;
    this.ring = [];
  }

  /** Compute the view and send what changed. */
  private flush(): void {
    const v = this.reader.view();
    const now = remember(v);
    const d = diff(this.sent, now, v, this.seq + 1);
    if (d === null) return;
    if (d === "resync") {
      this.mark(v, now);
      this.broadcastSnapshot();
      return;
    }
    this.seq = d.seq;
    this.last = v;
    this.sent = now;
    this.ring.push({ seq: d.seq, delta: d });
    if (this.ring.length > RING) this.ring.shift();
    for (const res of this.clients) write(res, "delta", d, this.eid());
  }

  /** The header of a listing entry, with the figures of the loaded session. */
  header(h: SessionHeader = this.entry.header): SessionHeader {
    return this.loaded ? { ...h, ...this.last.session, ...headerFigures(this.last) } : h;
  }

  currentView(): SessionView {
    return this.last;
  }

  private snapshot() {
    return snapshotOf(this.header(), this.last, this.seq);
  }

  private broadcastSnapshot(): void {
    for (const res of this.clients) write(res, "snapshot", this.snapshot(), this.eid());
  }

  private progress(loadedBytes: number, totalBytes: number): void {
    for (const res of this.clients) write(res, "progress", { loadedBytes, totalBytes });
  }

  private beat(): void {
    if (++this.beats % REFRESH_BEATS === 0) {
      if (this.retry) {
        this.retry = false;
        void this.rebuild().catch(ignore);
      }
      const st = this.loaded ? this.store.stat(this.file) : null;
      if (st) safely(() => (this.entry = { ...this.entry, header: { ...this.entry.header, ...this.reader.activity(st.mtimeMs) } }));
    }
    for (const res of this.clients) write(res, "heartbeat", { live: this.entry.header.live, loading: !this.loaded });
  }

  /** Attach a stream client. `lastEventId` resumes from a delta still in the ring. */
  attach(res: ServerResponse, lastEventId = ""): void {
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = undefined;
    }
    this.clients.add(res);
    res.on("close", () => this.detach(res));
    if (!this.loaded) {
      if (this.problem === undefined) write(res, "progress", { loadedBytes: 0, totalBytes: this.store.stat(this.file)?.size ?? 0 });
      else write(res, "failed", { reason: this.problem });
      return; // the snapshot follows when the load completes
    }
    const m = /^([0-9a-f]{12})\.(\d{1,12})$/.exec(lastEventId);
    const from = m && m[1] === this.incarnation ? Number(m[2]) : undefined;
    if (from !== undefined && from <= this.seq && this.ring.length && from >= this.ring[0]!.seq - 1) {
      for (const r of this.ring) if (r.seq > from) write(res, "delta", r.delta, this.eid(r.seq));
      return;
    }
    write(res, "snapshot", this.snapshot(), this.eid());
  }

  private detach(res: ServerResponse): void {
    this.clients.delete(res);
    if (!this.graceTimer) this.idleSoon();
  }

  /** With no stream client, emit `idle` after the grace period. A new request starts the period again. */
  idleSoon(): void {
    if (this.clients.size > 0 || this.stopped) return;
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = setTimeout(() => this.emit("idle"), this.opts.graceMs ?? GRACE_MS);
    this.graceTimer.unref();
  }

  get clientCount(): number {
    return this.clients.size;
  }

  private stopReading(): void {
    this.tailer?.stop();
    this.tailer = undefined;
    if (this.flushTimer) clearImmediate(this.flushTimer);
    this.flushTimer = undefined;
  }

  stop(): void {
    this.stopped = true;
    this.stopReading();
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.graceTimer) clearTimeout(this.graceTimer);
    for (const res of this.clients) res.end();
    this.clients.clear();
  }

  /** Swap the manifest and rebuild from the file. */
  async setManifest(m: CompiledManifest): Promise<void> {
    await this.rebuild(m);
  }
}

export class Registry {
  private readonly followers = new Map<string, Follower>();

  constructor(
    private readonly adapter: Adapter,
    private readonly store: SessionStore,
    private manifest: CompiledManifest,
    private readonly opts: RegistryOptions = {},
  ) {}

  /** The header of every session in the store. An open session has its live figures. */
  headers(): SessionHeader[] {
    return this.adapter.list(this.store, this.manifest).map((e) => this.followers.get(e.header.id)?.header(e.header) ?? e.header);
  }

  /** The follower of a session id that is in the store listing, or null. */
  follow(id: string): Follower | null {
    const existing = this.followers.get(id);
    if (existing) {
      existing.idleSoon();
      return existing;
    }
    const entry = this.adapter.find(this.store, id, this.manifest);
    const file = entry && this.store.resolveFile(entry.path);
    if (!file) return null;
    const f = new Follower(entry, file, this.manifest, this.adapter, this.store, this.opts);
    f.on("idle", () => {
      if (f.clientCount === 0) {
        f.stop();
        this.followers.delete(id);
      }
    });
    this.followers.set(id, f);
    f.start().catch(ignore);
    // A route other than the stream attaches no client, so the follower must still close.
    f.idleSoon();
    return f;
  }

  get(id: string): Follower | undefined {
    return this.followers.get(id);
  }

  setManifest(m: CompiledManifest): void {
    this.manifest = m;
    for (const f of this.followers.values()) f.setManifest(m).catch(ignore);
  }

  currentManifest(): CompiledManifest {
    return this.manifest;
  }

  stop(): void {
    for (const f of this.followers.values()) f.stop();
    this.followers.clear();
  }
}
