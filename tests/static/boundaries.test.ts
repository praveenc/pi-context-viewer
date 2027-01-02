// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { filesIn, REPO } from "../helpers/store.js";

/** Run-time import specifiers of a file: type-only imports are erased and do not count. */
function runtimeImports(src: string): string[] {
  const out: string[] = [];
  const re = /^\s*(import|export)\s+(?!type\s)(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/gm;
  for (const m of src.matchAll(re)) out.push((m[2] ?? m[3])!);
  return out;
}

describe("static boundaries", () => {
  it("AC-01 dependency rule: src/core imports neither src/server nor src/web", () => {
    const bad: string[] = [];
    for (const f of filesIn(join(REPO, "src", "core"))) {
      for (const spec of runtimeImports(readFileSync(f, "utf8"))) {
        if (/(^|\/)(server|web|cli)(\/|$)/.test(spec)) bad.push(`${relative(REPO, f)} -> ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("AC-01 core and server use the Node standard library only at run time", () => {
    const bad: string[] = [];
    for (const area of ["core", "server"]) {
      for (const f of filesIn(join(REPO, "src", area))) {
        for (const spec of runtimeImports(readFileSync(f, "utf8"))) {
          if (!spec.startsWith("node:") && !spec.startsWith(".")) bad.push(`${relative(REPO, f)} -> ${spec}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("AC-01 the server and the core know the adapter interface, not an adapter", () => {
    const bad: string[] = [];
    for (const area of ["core", "server"]) {
      for (const f of filesIn(join(REPO, "src", area))) {
        const rel = relative(REPO, f);
        if (rel.startsWith(join("src", "core", "adapter"))) continue;
        for (const m of readFileSync(f, "utf8").matchAll(/["']([^"']*\/adapter\/[^"']*)["']/g)) if (!m[1]!.endsWith("/adapter/adapter.js")) bad.push(`${rel} -> ${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("AC-01 package.json declares no run-time dependencies", () => {
    const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });
});
