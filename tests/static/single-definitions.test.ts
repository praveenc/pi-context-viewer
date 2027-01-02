// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ASPECTS } from "../../src/core/types.js";
import { GAP_LABEL } from "../../src/web/lib/moment.js";
import { REPO } from "../helpers/store.js";

const IDS_MODULE = join("src", "core", "store", "ids.ts");

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}

describe("single definitions", () => {
  /** The files under `dir` that match, one entry per match. */
  const hits = (dir: string, re: RegExp): string[] => files(join(REPO, dir)).flatMap((f) => [...readFileSync(f, "utf8").matchAll(re)].map(() => relative(REPO, f)));

  it("AC-01 the session id pattern has one definition", () => {
    expect(hits("src", /A-Za-z0-9\._-/g)).toEqual([IDS_MODULE]);
    expect(hits("src", /\bSESSION_ID_RE\s*=/g)).toEqual([IDS_MODULE]);
  });

  it("AC-01 the names of the harness parts are spelled in one core module", () => {
    for (const name of ASPECTS.filter((a) => a.includes(" "))) expect(hits(join("src", "core"), new RegExp(`"${name}"`, "g")), name).toEqual([join("src", "core", "types.ts")]);
  });

  it("AC-01 the page spells the type and the label of the gap in one module, and the docs use that label", () => {
    const moment = join("src", "web", "lib", "moment.ts");
    expect(hits(join("src", "web"), /"unattributed"/g)).toEqual([moment]);
    expect(hits(join("src", "web"), new RegExp(`"${GAP_LABEL}"`, "g"))).toEqual([moment]);
    for (const f of ["README.md", join("docs", "spec.md")]) expect(readFileSync(join(REPO, f), "utf8"), f).toContain(`"${GAP_LABEL}"`);
  });

  it("AC-01 each hook under src/web has one definition", () => {
    const names = files(join(REPO, "src", "web")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\bfunction (use[A-Z]\w*)/g)].map((m) => m[1]!));
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it("AC-01 the server checks the reveal header in one place", () => {
    expect(hits(join("src", "server"), /(?<!function )\brevealAllowed\(/g)).toEqual([join("src", "server", "app.ts")]);
  });
});
