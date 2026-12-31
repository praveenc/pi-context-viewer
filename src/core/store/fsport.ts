// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Read-only file-system port. Every method except `open` returns [] or null on any error.
import { closeSync, constants, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";

interface FsStat {
  size: number;
  mtimeMs: number;
  isFile: boolean;
  isDirectory: boolean;
}

export interface FsPort {
  readdir(p: string): string[];
  stat(p: string): FsStat | null;
  readFile(p: string): Buffer | null;
  readRange(p: string, offset: number, length: number): Buffer | null;
  /** A read-only file descriptor of a regular file. The caller closes it. Throws on any error. */
  open(p: string): number;
}

type FsUse = "list" | "stat" | "open";

function close(fd: number): void {
  try {
    closeSync(fd);
  } catch {
    // ignore
  }
}

/** A port that reads the path that `allow` returns. `allow` throws to refuse a path. */
export function portOver(allow: (p: string, use: FsUse) => string, openFlags = 0): FsPort {
  // Without O_NONBLOCK, opening a named pipe waits for a writer and stops the process.
  const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | openFlags;
  const open = (p: string): number => {
    const fd = openSync(allow(p, "open"), flags);
    if (fstatSync(fd).isFile()) return fd;
    close(fd);
    throw new Error("not a regular file");
  };
  /** Run `fn` on an open file, or return null when the file cannot be opened or read. */
  const withFile = <T>(p: string, fn: (fd: number) => T): T | null => {
    let fd: number | null = null;
    try {
      fd = open(p);
      return fn(fd);
    } catch {
      return null;
    } finally {
      if (fd !== null) close(fd);
    }
  };
  return {
    open,
    readdir(p) {
      try {
        return readdirSync(allow(p, "list"));
      } catch {
        return [];
      }
    },
    stat(p) {
      try {
        const s = statSync(allow(p, "stat"));
        return { size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile(), isDirectory: s.isDirectory() };
      } catch {
        return null;
      }
    },
    readFile: (p) => withFile(p, (fd) => readFileSync(fd)),
    readRange(p, offset, length) {
      if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0) return null;
      return withFile(p, (fd) => {
        const n = Math.max(0, Math.min(length, fstatSync(fd).size - offset));
        const buf = Buffer.alloc(n);
        let got = 0;
        while (got < n) {
          const r = readSync(fd, buf, got, n - got, offset + got);
          if (r <= 0) break;
          got += r;
        }
        return got === n ? buf : buf.subarray(0, got);
      });
    },
  };
}

/** The whole file system. Only the user manifest is read through it; sessions use the confined port. */
export const nodeFs: FsPort = portOver((p) => p);
