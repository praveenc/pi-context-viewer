import { createHash } from "node:crypto";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { piAdapter } from "../../src/core/adapter/pi.js";
import { BUILTIN, tryManifest } from "../../src/core/manifest/index.js";
import { confinedFs, type SessionStore } from "../../src/core/store/confined.js";
import { LineFramer } from "../../src/core/tail/framer.js";
import type { SessionHeader } from "../../src/core/types.js";
import { call, chain, HEAD, reply, result, system, usage, user } from "../helpers/pi.js";
import { append, removeHome, tempHome, toText } from "../helpers/store.js";

let home = "";
let store: SessionStore;
beforeEach(() => {
  home = tempHome();
  store = confinedFs(join(home, "sessions"));
});
afterEach(() => {
  vi.restoreAllMocks();
  removeHome(home);
});

function write(path: string, id: string, entries: object[], head: object = {}, ageMs = 0): string {
  const file = join(home, "sessions", path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, toText([{ ...HEAD, id, ...head }, ...chain(entries)]));
  const at = new Date(Date.now() - ageMs);
  utimesSync(file, at, at);
  return file;
}
const headers = () => piAdapter.list(store, BUILTIN).map((e) => e.header);
const TALK = [user("Hello"), reply("Hi")];

describe("child sessions", () => {
  it("AC-17 a session in the folder of another is its child, comes after it and changes nothing of it", () => {
    write("--work-demo--/a.jsonl", "parent", TALK);
    write("--work-demo--/b.jsonl", "other", TALK);
    const alone = headers();
    write("--work-demo--/a/run/run-1/session.jsonl", "child", [user("Sub"), reply("Done", { usage: usage(9000) })]);
    write("--work-demo--/a/run/run-1/session/x/deep.jsonl", "grandchild", TALK);
    write("--work-demo--/gone/run/session.jsonl", "orphan", TALK);
    const all = headers();
    expect(all.map((h) => [h.id, h.childOf])).toEqual([["parent", undefined], ["child", "parent"], ["grandchild", "child"], ["other", undefined], ["orphan", undefined]]);
    expect(all.filter((h) => ["parent", "other"].includes(h.id))).toEqual(alone);
  });

  it("AC-17 equal header ids: the first in path order keeps the id", () => {
    write("--work-demo--/a.jsonl", "same", TALK);
    write("--work-demo--/b.jsonl", "same", TALK, { parentSession: "C:\\old\\place\\a.jsonl" });
    write("--work-demo--/b/run.jsonl", "bad/id", TALK);
    const hash = (p: string) => createHash("sha256").update(p).digest("hex").slice(0, 8);
    const second = `same-${hash("--work-demo--/b.jsonl")}`;
    expect(headers()).toMatchObject([{ id: "same" }, { id: second, parentSession: "a.jsonl" }, { id: `session-${hash("--work-demo--/b/run.jsonl")}`, childOf: second }]);
    expect(piAdapter.find(store, second, BUILTIN)?.path).toMatch(/b\.jsonl$/);
    expect(piAdapter.find(store, "no-such-id", BUILTIN)).toBeNull();
  });
});

describe("a line that cannot be read", () => {
  // JSON.parse reads this depth, but a recursive walk and JSON.stringify do not. So the text goes in at a mark.
  const DEEP = `${'{"a":'.repeat(50_000)}1${"}".repeat(50_000)}`;
  const text = (entries: object[]): string => toText([{ ...HEAD, id: "odd" }, ...chain(entries)]).replace('"DEEP"', DEEP);

  it("AC-19 arguments nested too deep are counted, and every session stays in the list", () => {
    write("--work-demo--/a.jsonl", "good", TALK);
    const file = write("--work-demo--/b.jsonl", "odd", TALK);
    const odd = call("c1", "bash", "DEEP" as unknown as object);
    for (const bad of [reply([odd]), { type: "context_edit", targetId: "e2", replacement: { content: [odd] } }]) {
      writeFileSync(file, text([...TALK, bad]));
      expect(headers().map((h) => h.id)).toEqual(["good", "odd"]);
      const reader = piAdapter.open({ header: headers()[1]!, path: file }, BUILTIN);
      reader.apply(new LineFramer().push(Buffer.from(text([...TALK, bad]))));
      expect(reader.view().diagnostics.malformedLines).toBe(1);
      expect(reader.view().usage).toHaveLength(1);
    }
  });

  it("AC-19 a later session line with no id is an extra header", () => {
    const reader = piAdapter.open({ header: {} as SessionHeader, path: "" }, BUILTIN);
    reader.apply(new LineFramer().push(Buffer.from(toText([HEAD, ...chain(TALK), { type: "session", version: 3 }]))));
    expect(reader.view().diagnostics).toMatchObject({ extraHeaders: 1, missingFields: {} });
  });
});

describe("liveness", () => {
  it("AC-18 follows the last message on the active path and the age of the file", () => {
    const tool = reply([call("c1")], { stopReason: "toolUse" });
    const cases: [string, object[], string][] = [
      ["user", [user("a")], "live"],
      ["call", [user("a"), tool], "live"],
      ["result", [user("a"), tool, result("c1", "x")], "live"],
      ["deferred", [user("a"), reply("b", { stopReason: "deferred" })], "live"],
      ["done", TALK, "recent"],
      ["error", [user("a"), reply("", { stopReason: "error" })], "recent"],
      ["system-last", [...TALK, system({ sections: { rules: "x" } })], "recent"],
      ["info-last", [user("a"), { type: "session_info", name: "n" }], "live"],
      ["branch", [...TALK, { ...user("c"), id: "u" }, { ...reply("d"), parentId: "u" }], "recent"],
      ["empty", [], "recent"],
    ];
    for (const [id, entries] of cases) {
      write(`d/${id}.jsonl`, id, entries);
      write(`old/${id}.jsonl`, `old-${id}`, entries, {}, 11 * 60_000);
    }
    const live = Object.fromEntries(headers().map((h) => [h.id, h.live]));
    expect(live).toEqual(Object.fromEntries(cases.flatMap(([id, , want]) => [[id, want], [`old-${id}`, "idle"]])));
  });

  it("AC-18 the state changes with time, although the file does not change", () => {
    write("d/a.jsonl", "a", [user("a")]);
    expect(headers()[0]!.live).toBe("live");
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60_000);
    expect(headers()[0]!.live).toBe("idle");
  });
});

describe("the header", () => {
  it("has the title from the name, the first prompt, the skill or the id", () => {
    const skill = '<skill name="plan" location="/work/demo/plan/SKILL.md">\nSteps\n</skill>';
    write("d/a.jsonl", "name", [user("Hello"), { type: "session_info", name: " Old " }, { type: "session_info", name: " New name " }]);
    write("d/b.jsonl", "cleared", [user("\n\nHello\nyou"), { type: "session_info", name: "Old" }, { type: "session_info", name: " " }]);
    write("d/c.jsonl", "skill", [user(skill)]);
    write("d/d.jsonl", "none", []);
    write("d/e.jsonl", "long", [user("y".repeat(300))]);
    write("d/f.jsonl", "masked", [user("password=hunter2hunter2")]);
    const titles = headers().map((h) => h.title);
    expect(titles.slice(0, 4)).toEqual(["New name", "Hello", "plan", "none"]);
    expect(titles[4]).toHaveLength(120);
    write("e/a.jsonl", "two-lines", [{ type: "session_info", name: " Fix the\n\n  login page " }]);
    expect(headers().find((h) => h.id === "two-lines")?.title).toBe("Fix the login page");
    expect(titles[5]).not.toContain("hunter2");
  });

  it("has the times, the folder, the model and the figures", () => {
    write("d/a.jsonl", "a", [...TALK, { type: "model_change", provider: "provider-y", modelId: "model-b" }, { type: "thinking_level_change", thinkingLevel: "high" }]);
    expect(headers()[0]).toMatchObject({
      createdAt: HEAD.timestamp, lastActivity: "2026-03-01T10:00:04.000Z", workspace: "/work/demo", provider: "provider-y", model: "model-b", thinkingLevel: "high",
      contextTokens: 1000, contextPct: null, cost: { total: 0.2 },
    });
  });

  it("lists a session of format version 1, and no file that is not a session", () => {
    write("d/a.jsonl", "v1", TALK, { version: 1 });
    writeFileSync(join(home, "sessions", "d", "b.jsonl"), toText([{ type: "session_info", id: "x", name: "n" }, { ...HEAD, id: "late" }]));
    writeFileSync(join(home, "sessions", "d", "c.jsonl"), "");
    expect(headers()).toMatchObject([{ id: "v1", title: "v1", contextTokens: null, cost: null }]);
  });
});

describe("the cache", () => {
  it("AC-07 the list uses the window sizes of the given manifest, also for a file that did not change", () => {
    write("d/a.jsonl", "a", TALK);
    const sized = (size: number) => {
      const m = tryManifest({ schema: 1, types: [], windowSizes: { "model-a": size } });
      if (!m.ok) throw new Error(m.error);
      return m.compiled;
    };
    const pct = (m: typeof BUILTIN) => [piAdapter.list(store, m)[0]?.header.contextPct, piAdapter.find(store, "a", m)?.header.contextPct];
    expect(pct(BUILTIN)).toEqual([null, null]);
    const [small] = pct(sized(10_000));
    expect(small).toBeGreaterThan(0);
    expect(pct(sized(20_000))).toEqual([small! / 2, small! / 2]);
    expect(pct(BUILTIN)).toEqual([null, null]);
  });

  it("reads a file again only when it changed", () => {
    const file = write("d/a.jsonl", "a", TALK);
    write("d/b.jsonl", "b", TALK);
    const read = vi.fn(store.readFile);
    const spied: SessionStore = { ...store, readFile: read };
    piAdapter.list(spied, BUILTIN);
    expect(read).toHaveBeenCalledTimes(2);
    piAdapter.list(spied, BUILTIN);
    piAdapter.find(spied, "b", BUILTIN);
    expect(read).toHaveBeenCalledTimes(2);
    append(file, { ...user("more"), id: "z", parentId: "e2", timestamp: "2026-03-01T11:00:00.000Z" });
    expect(piAdapter.find(spied, "a", BUILTIN)?.header.lastActivity).toBe("2026-03-01T11:00:00.000Z");
    expect(read).toHaveBeenCalledTimes(3);
  });
});
