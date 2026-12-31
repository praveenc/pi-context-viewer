// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Tails an append-only file by byte offset. Read-only: the watched file is only ever opened "r".
import { EventEmitter } from "node:events";
import { closeSync, fstatSync, openSync, readSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import { basename, dirname } from "node:path";
import { LineFramer } from "./framer.js";
import type { FramedLine } from "./framer.js";

interface TailerOptions {
  pollMs?: number;
  chunkBytes?: number;
  /** Resume after content that was already read: the byte offset and line index of the next line. */
  startOffset?: number;
  startLine?: number;
  /** The inode of the file that was already read, so a replacement before start() is detected. */
  ino?: number;
  /** Opens the file read-only. The server passes the open of its confined file port. */
  open?: (path: string) => number;
}

type ResetReason = "truncated" | "replaced";

const COALESCE_MS = 10;
/** Bytes before the read position that must stay the same. A file rewritten in place changes them. */
const TAIL_BYTES = 256;

function toError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

/** Emit "error" only when someone listens; an unhandled "error" event would throw. */
function emitError(em: EventEmitter, e: unknown): void {
  if (em.listenerCount("error") > 0) {
    try {
      em.emit("error", toError(e));
    } catch {
      /* a listener threw; never propagate out of a watcher callback */
    }
  }
}

/** The up to `length` bytes that end at `end`. */
function readBefore(fd: number, end: number, length: number): Buffer {
  const n = Math.min(length, end);
  const buf = Buffer.alloc(n);
  return buf.subarray(0, readSync(fd, buf, 0, n, end - n));
}

/** Watches the parent folder and polls, and reads once per burst of events. */
export class Tailer extends EventEmitter {
  private readonly pollMs: number;
  private watcher: FSWatcher | undefined;
  private pollTimer: NodeJS.Timeout | undefined;
  private burstTimer: NodeJS.Timeout | undefined;
  private running = false;
  private framer: LineFramer;
  /** Set by stop(). A stopped tailer emits nothing, even from inside a read it is running. */
  private closed = false;
  private readonly chunkBytes: number;
  private readonly open: (path: string) => number;
  private ino: number | undefined;
  private mtimeMs = 0;
  /** The last bytes that were read, up to the read position. */
  private tail: Buffer = Buffer.alloc(0);
  private reading = false;

  constructor(
    private readonly path: string,
    opts: TailerOptions = {},
  ) {
    super();
    this.pollMs = opts.pollMs ?? 250;
    this.chunkBytes = opts.chunkBytes ?? 1024 * 1024;
    this.open = opts.open ?? ((p) => openSync(p, "r"));
    this.framer = new LineFramer(opts.startOffset ?? 0, opts.startLine ?? 0);
    if (opts.ino !== undefined) this.ino = opts.ino;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.safeTick();
    if (!this.running) return; // a reset listener stopped this tailer during the first read
    this.attach();
    this.pollTimer = setInterval(() => {
      if (!this.watcher) this.attach();
      this.safeTick();
    }, this.pollMs);
  }

  stop(): void {
    this.closed = true;
    this.running = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.burstTimer) clearTimeout(this.burstTimer);
    this.pollTimer = undefined;
    this.burstTimer = undefined;
    this.closeWatcher();
  }

  private closeWatcher(): void {
    try {
      this.watcher?.close();
    } catch {
      /* ignore */
    }
    this.watcher = undefined;
  }

  private attach(): void {
    try {
      const base = basename(this.path);
      const w = watch(dirname(this.path), { persistent: true }, (_ev, name) => {
        // An event can come without a name; then this file may have changed.
        if (this.running && (name === null || String(name) === base)) this.schedule();
      });
      w.on("error", () => {
        // directory removed or unwatchable: drop the watcher, the poll re-attaches
        if (this.watcher === w) this.closeWatcher();
      });
      this.watcher = w;
    } catch {
      this.watcher = undefined; // missing directory is fine; retried on the next poll
    }
  }

  private schedule(): void {
    if (this.burstTimer) return;
    this.burstTimer = setTimeout(() => {
      this.burstTimer = undefined;
      if (this.running) this.safeTick();
    }, COALESCE_MS);
  }

  private safeTick(): void {
    try {
      this.readNow();
    } catch (e) {
      emitError(this, e);
    }
  }

  /** Synchronous read to EOF. Emits `lines`, and `reset` first when the file shrank or was replaced. */
  readNow(): void {
    if (this.reading) return;
    this.reading = true;
    try {
      this.readInner();
    } finally {
      this.reading = false;
    }
  }

  private readInner(): void {
    let fd: number;
    try {
      fd = this.open(this.path);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return; // wait for the file
      throw e;
    }
    try {
      const st = fstatSync(fd);
      const pos = this.framer.offset + this.framer.pending;
      if (this.ino !== undefined && st.ino !== this.ino) {
        this.doReset("replaced");
      } else if (st.size < pos) {
        this.doReset("truncated");
      } else if (this.tail.length > 0 && (st.size > pos || st.mtimeMs !== this.mtimeMs) && !readBefore(fd, pos, this.tail.length).equals(this.tail)) {
        this.doReset("replaced"); // the same inode with other bytes: written again in place
      }
      // A reset listener may stop this tailer and start another one; then this read must end.
      if (this.closed) return;
      this.ino = st.ino;
      let at = this.framer.offset + this.framer.pending;
      this.mtimeMs = st.mtimeMs;
      if (st.size <= at) {
        if (this.tail.length === 0) this.tail = readBefore(fd, at, TAIL_BYTES);
        return; // nothing new, the usual case for a poll
      }
      const buf = Buffer.allocUnsafe(this.chunkBytes);
      for (;;) {
        const n = readSync(fd, buf, 0, buf.length, at);
        if (n <= 0) break;
        at += n;
        this.tail = Buffer.from(Buffer.concat([this.tail, buf.subarray(0, n)]).subarray(-TAIL_BYTES));
        const lines: FramedLine[] = this.framer.push(buf.subarray(0, n));
        if (this.closed) return;
        if (lines.length > 0) this.emit("lines", lines);
      }
    } finally {
      closeSync(fd);
    }
  }

  private doReset(reason: ResetReason): void {
    this.framer = new LineFramer();
    this.tail = Buffer.alloc(0);
    this.emit("reset", { reason });
  }
}
