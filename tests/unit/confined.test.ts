// The file port of the sessions folder. The decoy auth.json stands for the credential files next to it.
import { execFileSync } from "node:child_process";
import { closeSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { confinedFs, type SessionStore } from "../../src/core/store/confined.js";
import { DECOY, removeHome, tempHome, writeSession } from "../helpers/store.js";

let home = "";
let file = "";
let store: SessionStore;
const inRoot = (...p: string[]) => join(home, "sessions", ...p);

beforeEach(() => {
  home = tempHome();
  file = writeSession(home, "one", [{ k: "user", text: "hello" }]);
  store = confinedFs(inRoot());
});
afterEach(() => removeHome(home));

/** Every way to open `p` is refused. */
function expectNoOpen(p: string): void {
  expect(() => closeSync(store.open(p)), p).toThrow();
  expect(store.readFile(p), p).toBeNull();
  expect(store.readRange(p, 0, 10), p).toBeNull();
  expect(store.resolveFile(p), p).toBeNull();
}

describe("the confined file port", () => {
  it("AC-10 a .jsonl file in the sessions folder is listed and read", () => {
    expect(store.readdir(store.root)).toEqual(["work-demo"]);
    expect(store.readdir(inRoot("work-demo"))).toEqual(["one.jsonl"]);
    expect(store.stat(file)).toMatchObject({ isFile: true, isDirectory: false });
    expect(store.readFile(file)).toEqual(readFileSync(file));
    expect(store.readRange(file, 1, 3)!.toString()).toBe('"k"');
    expect(store.resolveFile(file)).toBe(file);
    closeSync(store.open(file));
  });

  it("AC-10 a path outside the sessions folder is not opened, listed or stat-ed", () => {
    writeFileSync(join(home, "outside.jsonl"), DECOY);
    mkdirSync(join(home, "sessions-old"));
    writeFileSync(join(home, "sessions-old", "x.jsonl"), DECOY);
    const outside = [
      join(home, "auth.json"),
      join(home, "outside.jsonl"),
      `${store.root}/../auth.json`,
      `${store.root}/work-demo/../../outside.jsonl`,
      join(home, "sessions-old", "x.jsonl"), // the same prefix, another folder
      "auth.json",
      "/etc/passwd",
    ];
    for (const p of outside) {
      expectNoOpen(p);
      expect(store.stat(p), p).toBeNull();
    }
    for (const d of [home, "/", `${store.root}/..`, join(home, "sessions-old")]) {
      expect(store.readdir(d), d).toEqual([]);
      expect(store.stat(d), d).toBeNull();
    }
  });

  it("AC-10 a file in the sessions folder that is not .jsonl is not opened", () => {
    writeFileSync(inRoot("auth.json"), DECOY);
    writeFileSync(inRoot("work-demo", "notes.jsonl.txt"), DECOY);
    mkdirSync(inRoot("folder.jsonl"));
    for (const p of [inRoot("auth.json"), inRoot("work-demo", "notes.jsonl.txt"), inRoot("folder.jsonl"), store.root]) expectNoOpen(p);
  });

  it("AC-10 a symbolic link that resolves outside is refused, for a file and for a folder", () => {
    writeFileSync(join(home, "outside.jsonl"), DECOY);
    symlinkSync(join(home, "auth.json"), inRoot("work-demo", "a.jsonl"));
    symlinkSync(join(home, "outside.jsonl"), inRoot("work-demo", "b.jsonl"));
    symlinkSync(home, inRoot("up"));
    for (const p of [inRoot("work-demo", "a.jsonl"), inRoot("work-demo", "b.jsonl"), inRoot("up", "outside.jsonl"), inRoot("up", "auth.json")]) {
      expectNoOpen(p);
      expect(store.stat(p), p).toBeNull();
    }
    expect(store.readdir(inRoot("up"))).toEqual([]);
    expect(store.stat(inRoot("up"))).toBeNull();
  });

  it("AC-10 a symbolic link inside the folder works for a .jsonl target only", () => {
    writeFileSync(inRoot("work-demo", "secret.txt"), DECOY);
    symlinkSync(inRoot("work-demo", "secret.txt"), inRoot("work-demo", "c.jsonl"));
    symlinkSync(file, inRoot("alias.jsonl"));
    expectNoOpen(inRoot("work-demo", "c.jsonl"));
    expect(store.resolveFile(inRoot("alias.jsonl"))).toBe(file);
    expect(store.readFile(inRoot("alias.jsonl"))).toEqual(readFileSync(file));
  });

  it("AC-10 the sessions folder itself may be a link, and a missing one is empty", () => {
    renameSync(inRoot(), join(home, "moved"));
    expect(store.readdir(store.root)).toEqual([]);
    expect(store.stat(store.root)).toBeNull();
    symlinkSync(join(home, "moved"), inRoot());
    expect(store.readFile(file)).toEqual(readFileSync(file));
    expectNoOpen(join(home, "auth.json"));
  });

  it("AC-10 a named pipe is refused and does not block", () => {
    execFileSync("mkfifo", [inRoot("pipe.jsonl")]);
    expectNoOpen(inRoot("pipe.jsonl"));
  });
});
