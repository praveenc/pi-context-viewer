// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { start } from "../helpers/http.js";
import { REPO, removeHome, tempHome } from "../helpers/store.js";

// Search the project for wide binds and prove that the running server listens on 127.0.0.1 only.

const PATTERN = /0\.0\.0\.0|\[::\]|listen\(|--host|--bind/;

/** Why a hit is safe. A hit with no reason fails the sweep. */
function classify(file: string, line: string): string | null {
  if (file.startsWith("tests/")) return "a test input that must be refused, or a test assertion";
  if (file === "src/server/app.ts" && /server\.listen\(\{ host: BIND_ADDRESS/.test(line)) return "binds BIND_ADDRESS (127.0.0.1)";
  if (file === "src/server/app.ts" && /^\s*listen\(p(ort)?: number\)/.test(line)) return "App.listen, the wrapper that calls server.listen with BIND_ADDRESS";
  if (file === "src/server/serve.ts" && /app\.listen\(o\.port\)/.test(line)) return "calls App.listen, which binds 127.0.0.1";
  if (file === "src/web/lib/api.ts" && /listen\(es/.test(line)) return "an EventSource listener helper in the browser, not a socket";
  return null;
}

/** The code and the configuration files of the project. */
function files(): string[] {
  const code = /\.(ts|tsx|js|mjs|json|html|css)$/;
  const nested = ["src", "tests", "scripts"].flatMap((d) => readdirSync(join(REPO, d), { recursive: true, encoding: "utf8" }).map((f) => join(REPO, d, f)));
  return [...nested, ...readdirSync(REPO).map((f) => join(REPO, f))].filter((f) => code.test(f) && !f.endsWith("package-lock.json") && statSync(f).isFile());
}

/** Listening addresses of this process on `port`: /proc on Linux, lsof on macOS. */
function listeners(port: number): string[] {
  if (process.platform === "darwin") {
    const r = spawnSync("lsof", ["-nP", "-a", `-iTCP:${port}`, "-sTCP:LISTEN", "-p", String(process.pid), "-F", "n"], { encoding: "utf8" });
    if (r.error) throw new Error(`lsof is needed for the bind check on macOS: ${r.error.message}`);
    return r.stdout
      .split("\n")
      .filter((l) => l.startsWith("n"))
      .map((l) => l.slice(1, l.lastIndexOf(":")).replace(/^\[(.*)\]$/, "ipv6:$1"));
  }
  if (process.platform !== "linux") throw new Error(`the bind check supports Linux and macOS, not ${process.platform}`);
  const out: string[] = [];
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let text: string;
    try {
      text = readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const l of text.split("\n").slice(1)) {
      const c = l.trim().split(/\s+/);
      if (c.length < 4 || c[3] !== "0A") continue; // 0A = LISTEN
      const [addr, p] = c[1]!.split(":");
      if (parseInt(p!, 16) !== port) continue;
      out.push(addr!.length === 8 ? addr!.match(/../g)!.reverse().map((h) => parseInt(h, 16)).join(".") : `ipv6:${addr}`);
    }
  }
  return out;
}

describe("exposure sweep", () => {
  it("AC-05 every wide-bind pattern in the project is safe", () => {
    const bad: string[] = [];
    let hits = 0;
    for (const f of files()) {
      const rel = relative(REPO, f);
      for (const [i, t] of readFileSync(f, "utf8").split("\n").entries()) {
        if (!PATTERN.test(t)) continue;
        hits += 1;
        if (!classify(rel, t)) bad.push(`${rel}:${i + 1}: ${t.trim()}`);
      }
    }
    expect(hits).toBeGreaterThan(3);
    expect(bad).toEqual([]);
    expect(readFileSync(join(REPO, "vite.config.ts"), "utf8")).toContain('server: { host: "127.0.0.1"');
  });

  it("AC-05 the socket table shows the running server on 127.0.0.1 only", async () => {
    const home = tempHome();
    const s = await start(home);
    const found = listeners(s.port);
    await s.app.close();
    removeHome(home);
    expect(found).toEqual(["127.0.0.1"]);
  });
});
