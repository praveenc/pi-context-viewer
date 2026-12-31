// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FramedLine } from "../../src/core/tail/framer.js";
import { Tailer } from "../../src/core/tail/tailer.js";

let dir: string;
const stoppers: Array<() => void> = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pcv-tail-"));
});
afterEach(() => {
  while (stoppers.length) stoppers.pop()!();
  rmSync(dir, { recursive: true, force: true });
});

function track<T extends { stop(): void }>(w: T): T {
  stoppers.push(() => w.stop());
  return w;
}

function collect(t: Tailer) {
  const events: Array<{ kind: "lines"; text: string[] } | { kind: "reset"; reason: string }> = [];
  t.on("lines", (ls: FramedLine[]) => events.push({ kind: "lines", text: ls.map((l) => l.bytes.toString("utf8")) }));
  t.on("reset", (r: { reason: string }) => events.push({ kind: "reset", reason: r.reason }));
  return events;
}

const waitFor = async (cond: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
};

describe("Tailer", () => {
  it("AC-03 a truncated file resets the tailer without a crash or a duplicate", () => {
    const file = join(dir, "m.jsonl");
    writeFileSync(file, "aaaa\nbbbb\ncccc\n");
    const t = new Tailer(file);
    const ev = collect(t);
    t.readNow();
    expect(ev).toEqual([{ kind: "lines", text: ["aaaa", "bbbb", "cccc"] }]);
    writeFileSync(file, "xx\nyy\n"); // truncate to shorter content
    t.readNow();
    expect(ev.slice(1)).toEqual([
      { kind: "reset", reason: "truncated" },
      { kind: "lines", text: ["xx", "yy"] },
    ]);
    expect(ev.filter((e) => e.kind === "reset")).toHaveLength(1);
    t.readNow();
    expect(ev).toHaveLength(3); // nothing delivered twice
    appendFileSync(file, "zz\n");
    t.readNow();
    expect(ev[3]).toEqual({ kind: "lines", text: ["zz"] });
  });

  it("AC-03 a replaced file (new inode) resets the tailer", () => {
    const file = join(dir, "m.jsonl");
    writeFileSync(file, "one\n");
    const t = new Tailer(file);
    const ev = collect(t);
    t.readNow();
    const other = join(dir, "other");
    writeFileSync(other, "alpha\nbeta\ngamma\n"); // longer, so only the inode differs
    renameSync(other, file);
    t.readNow();
    expect(ev.slice(1)).toEqual([
      { kind: "reset", reason: "replaced" },
      { kind: "lines", text: ["alpha", "beta", "gamma"] },
    ]);
  });

  it("AC-03 a file rewritten in place resets the tailer, also when it grew or kept its size", () => {
    const file = join(dir, "w.jsonl");
    writeFileSync(file, "one\ntwo\n");
    const t = new Tailer(file);
    const ev = collect(t);
    t.readNow();
    writeFileSync(file, "ONE\nTWO\nthree\n"); // the same inode, longer
    t.readNow();
    writeFileSync(file, "uno\ndos\nthree\n".slice(0, 14).replace("three", "drei!"));
    utimesSync(file, new Date(), new Date(Date.now() + 5000)); // the same size
    t.readNow();
    appendFileSync(file, "end\n"); // a normal append is no reset
    t.readNow();
    expect(ev.slice(1)).toEqual([
      { kind: "reset", reason: "replaced" },
      { kind: "lines", text: ["ONE", "TWO", "three"] },
      { kind: "reset", reason: "replaced" },
      { kind: "lines", text: ["uno", "dos", "drei!"] },
      { kind: "lines", text: ["end"] },
    ]);
  });

  it("AC-03 a tailer that its reset listener stops during start() leaves no poll behind", async () => {
    const file = join(dir, "m.jsonl");
    writeFileSync(file, "new\n");
    const t = track(new Tailer(file, { startOffset: 4, startLine: 1, ino: -1, pollMs: 20 }));
    let resets = 0;
    t.on("reset", () => {
      resets += 1;
      t.stop();
    });
    t.start();
    await new Promise((r) => setTimeout(r, 120));
    expect(resets).toBe(1);
  });

  it("AC-02 keeps a partial line until its newline arrives and tolerates a missing file", () => {
    const file = join(dir, "late.jsonl");
    const t = new Tailer(file);
    const ev = collect(t);
    t.readNow(); // missing: no error, no event
    expect(ev).toEqual([]);
    writeFileSync(file, "ab");
    t.readNow();
    expect(ev).toEqual([]);
    appendFileSync(file, "c\nd");
    t.readNow();
    expect(ev).toEqual([{ kind: "lines", text: ["abc"] }]);
  });

  it("AC-02 a poll of a file that did not grow reads nothing", () => {
    const file = join(dir, "idle.jsonl");
    writeFileSync(file, "a\nb");
    const t = track(new Tailer(file));
    const ev = collect(t);
    t.readNow();
    const alloc = vi.spyOn(Buffer, "allocUnsafe");
    try {
      t.readNow();
      expect(alloc).not.toHaveBeenCalled();
      appendFileSync(file, "c\n");
      t.readNow();
      expect(alloc).toHaveBeenCalled();
    } finally {
      alloc.mockRestore();
    }
    expect(ev).toEqual([{ kind: "lines", text: ["a"] }, { kind: "lines", text: ["bc"] }]);
  });

  it("AC-02 live append reaches the listener", async () => {
    const file = join(dir, "live.jsonl");
    writeFileSync(file, "first\n");
    const t = track(new Tailer(file, { pollMs: 250 }));
    const got: string[] = [];
    t.on("lines", (ls: FramedLine[]) => got.push(...ls.map((l) => l.bytes.toString())));
    t.start();
    await waitFor(() => got.includes("first"), 1000);
    const t0 = Date.now();
    appendFileSync(file, "second\n");
    await waitFor(() => got.includes("second"), 1000);
    expect(got).toEqual(["first", "second"]);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
