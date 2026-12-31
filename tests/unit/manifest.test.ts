// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { mkdtempSync, rmSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BUILTIN, loadManifest, tryManifest } from "../../src/core/manifest/index.js";
import { BUILTIN_MANIFEST, ICONS } from "../../src/core/manifest/builtin.js";
import { ManifestWatcher } from "../../src/core/manifest/watch.js";
import { nodeFs } from "../../src/core/store/fsport.js";
import { viewOf } from "../helpers/fake-adapter.js";
import { toText } from "../helpers/store.js";

let dir = "";
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = "";
});

const shellResults = {
  schema: 1,
  types: [
    {
      id: "tool.result.shell",
      group: "tool-io",
      aspect: "Tool output",
      label: "Shell output",
      icon: "terminal",
      color: "#123456",
      match: { event: "tool_result", where: { tool: "demo_shell" } },
    },
  ],
};

function withFile(content: string): string {
  dir = mkdtempSync(join(tmpdir(), "pcv-manifest-"));
  const p = join(dir, "block-types.json");
  writeFileSync(p, content);
  return p;
}

describe("manifest", () => {
  it("AC-07 a user manifest adds a block type with no code change", () => {
    const m = loadManifest(withFile(JSON.stringify(shellResults)), nodeFs);
    expect(m.userError).toBeUndefined();
    expect(m.userTypes).toBe(1);
    const text = toText([{ k: "result", tool: "demo_shell", output: "a" }, { k: "result", tool: "demo_read", output: "b" }]);
    expect(viewOf(text).blocks.map((b) => b.type)).toEqual(["tool.result", "tool.result"]);
    const after = viewOf(text, m);
    expect(after.blocks.map((b) => b.type)).toEqual(["tool.result.shell", "tool.result"]);
    // The new type only relabels a block of the same group.
    expect(after.window).toEqual(viewOf(text).window);
  });

  it("AC-07 a user entry with a built-in id overrides only the fields it names", () => {
    const r = tryManifest({ schema: 1, types: [{ id: "tool.result", color: "#abcdef" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = r.compiled.byId.get("tool.result")!;
    expect(t.color).toBe("#abcdef");
    expect(t.label).toBe("Tool result");
    expect(r.compiled.manifest.types.length).toBe(BUILTIN_MANIFEST.types.length);
  });

  const bad: [string, unknown, RegExp][] = [
    ["wrong schema", { schema: 2, types: [] }, /schema: must be 1/],
    ["types not an array", { schema: 1, types: {} }, /types: must be an array/],
    ["bad color", { schema: 1, types: [{ ...shellResults.types[0], color: "red" }] }, /types\[0\]\.color/],
    ["unknown icon", { schema: 1, types: [{ ...shellResults.types[0], icon: "rocket" }] }, /types\[0\]\.icon/],
    ["unknown group", { schema: 1, types: [{ ...shellResults.types[0], group: "misc" }] }, /types\[0\]\.group/],
    ["unknown harness part", { schema: 1, types: [{ ...shellResults.types[0], aspect: "Cache" }] }, /types\[0\]\.aspect: must be one of/],
    ["no harness part", { schema: 1, types: [{ ...shellResults.types[0], aspect: undefined }] }, /types\[0\]\.aspect/],
    ["bad window size", { schema: 1, types: [], windowSizes: { "demo-model": -5 } }, /windowSizes\.demo-model/],
    ["bad id", { schema: 1, types: [{ ...shellResults.types[0], id: "Bad Id" }] }, /types\[0\]\.id/],
    ["duplicate id", { schema: 1, types: [shellResults.types[0], shellResults.types[0]] }, /duplicates tool\.result\.shell/],
    ["unknown match event", { schema: 1, types: [{ ...shellResults.types[0], match: { event: "nope" } }] }, /match\.event/],
    ["object in where", { schema: 1, types: [{ ...shellResults.types[0], match: { event: "tool_result", where: { tool: {} } } }] }, /where\.tool/],
    ["unknown key", { schema: 1, types: [{ ...shellResults.types[0], script: "x" }] }, /types\[0\]\.script: unknown key/],
  ];
  for (const [name, raw, reason] of bad) {
    it(`AC-07 a bad manifest is rejected with a reason: ${name}`, () => {
      const r = tryManifest(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(reason);
      const loaded = loadManifest(withFile(JSON.stringify(raw)), nodeFs);
      expect(loaded.userError).toMatch(/user manifest rejected/);
      expect(loaded.version).toBe(BUILTIN.version);
    });
  }

  it("AC-07 a user manifest names the window size of a model", () => {
    const r = tryManifest({ schema: 1, types: [], windowSizes: { "demo-model": 1000 } });
    expect(r.ok && r.compiled.manifest.windowSizes).toMatchObject({ "demo-model": 1000 });
  });

  it("AC-07 the built-in manifest has window sizes, and a user size wins for the same key", () => {
    const sizes = BUILTIN.manifest.windowSizes ?? {};
    const key = Object.keys(sizes)[0]!;
    expect(Object.values(sizes).every((v) => Number.isInteger(v) && v > 0)).toBe(true);
    const r = tryManifest({ schema: 1, types: [], windowSizes: { [key]: 1234 } });
    expect(r.ok && r.compiled.manifest.windowSizes).toEqual({ ...sizes, [key]: 1234 });
  });

  it("AC-07 a user list of last-copy types replaces the built-in one, and a bad one is rejected", () => {
    const names = (raw: object) => {
      const r = tryManifest({ schema: 1, types: [], ...raw });
      return r.ok ? r.compiled.manifest.lastCopyOnly : r.error;
    };
    expect(names({})).toContain("kiro-steering");
    expect(names({ lastCopyOnly: ["my-ext"] })).toEqual(["my-ext"]);
    expect(names({ lastCopyOnly: [1] })).toMatch(/lastCopyOnly\[0\]/);
  });

  it("AC-07 a key named like an Object.prototype member is rejected as an unknown key", () => {
    const r = tryManifest({ schema: 1, types: [{ ...shellResults.types[0], constructor: "x" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("types[0].constructor: unknown key");
  });

  it("AC-07 invalid JSON and a missing file keep the built-in manifest", () => {
    const m = loadManifest(withFile("{ not json"), nodeFs);
    expect(m.userError).toMatch(/not valid JSON/);
    expect(m.version).toBe(BUILTIN.version);
    expect(loadManifest(join(tmpdir(), "pcv-no-such-dir", "x.json"), nodeFs)).toBe(BUILTIN);
  });

  it("AC-07 the watcher reloads a changed user manifest without a restart", () => {
    const p = withFile(JSON.stringify({ schema: 1, types: [] }));
    const w = new ManifestWatcher(p);
    const seen: string[] = [];
    w.on("change", (m: { version: string }) => seen.push(m.version));
    writeFileSync(p, JSON.stringify(shellResults));
    const later = new Date(Date.now() + 5000);
    utimesSync(p, later, later);
    w.check();
    expect(seen).toHaveLength(1);
    expect(w.current.byId.has("tool.result.shell")).toBe(true);
    writeFileSync(p, "{ broken");
    utimesSync(p, new Date(Date.now() + 9000), new Date(Date.now() + 9000));
    w.check();
    expect(w.current.userError).toMatch(/not valid JSON/);
    expect(w.current.byId.has("tool.result.shell")).toBe(false);
  });

  it("AC-07 every built-in type has a distinct color and a known icon with a label", () => {
    const colors = new Set(BUILTIN_MANIFEST.types.map((t) => t.color.toLowerCase()));
    expect(colors.size).toBe(BUILTIN_MANIFEST.types.length);
    for (const t of BUILTIN_MANIFEST.types) {
      expect((ICONS as readonly string[]).includes(t.icon)).toBe(true);
      expect(t.label.length).toBeGreaterThan(0);
    }
  });
});
