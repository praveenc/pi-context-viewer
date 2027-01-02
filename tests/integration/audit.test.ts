// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionHeader, Snapshot } from "../../src/core/types.js";
import { get, SseClient } from "../helpers/http.js";
import { call, chain, HEAD, reply, result, user } from "../helpers/pi.js";
import { SECRET_TEXTS, SECRETS } from "../helpers/secrets.js";
import { DECOY, removeHome, REPO, sleep, tempHome, until, writeSession } from "../helpers/store.js";

// A run over a store changes no byte and no mtime in it, and the tool writes no file that holds
// session content. The server runs as its own process with HOME, TMPDIR, XDG_CONFIG_HOME and the
// working directory pointed at empty folders that are checked afterwards.

type Stamps = Record<string, { sha: string; mtimeMs: number }>;

/** Every file and folder under `dir`. */
function stamps(dir: string): Stamps {
  const out: Stamps = {};
  for (const e of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    const st = statSync(join(dir, e));
    out[e] = { sha: st.isFile() ? createHash("sha256").update(readFileSync(join(dir, e))).digest("hex") : "folder", mtimeMs: st.mtimeMs };
  }
  return out;
}

const DIRS = ["home", "tmp", "cwd", "config"];
let home = "";
let sandbox = "";
let build = "";
let before: Stamps;
const children: ChildProcess[] = [];

/** Run a script of the build in the sandbox and wait for its port. */
async function run(script: string, args: string[]): Promise<{ child: ChildProcess; port: number; out: () => string }> {
  const at = (d: string) => join(sandbox, d);
  const child = spawn(process.execPath, [script, ...args], {
    cwd: at("cwd"),
    env: { PATH: process.env.PATH, HOME: at("home"), TMPDIR: at("tmp"), XDG_CONFIG_HOME: at("config") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  let out = "";
  child.stdout.on("data", (c: Buffer) => (out += c.toString()));
  child.stderr.on("data", (c: Buffer) => (out += c.toString()));
  const re = /listening on 127\.0\.0\.1:(\d+)/;
  await until(() => re.test(out) || child.exitCode !== null, 15_000);
  expect(out).toMatch(re);
  return { child, port: Number(re.exec(out)![1]), out: () => out };
}

async function stop(child: ChildProcess): Promise<void> {
  const done = new Promise((r) => child.once("exit", r));
  child.kill("SIGTERM");
  await done;
  expect(child.exitCode).toBe(0);
}

function expectUntouched(): void {
  expect(stamps(home)).toEqual(before);
  for (const d of DIRS) expect([d, stamps(join(sandbox, d))]).toEqual([d, {}]);
}

beforeAll(() => {
  home = tempHome();
  const session = (id: string, entries: object[]) => writeSession(home, id, [{ ...HEAD, id }, ...chain(entries)]);
  session("first", [{ type: "session_info", name: "A private title" }, user("hello"), reply("hi")]);
  session("second", SECRET_TEXTS.flatMap((t, i) => [user(t), reply([call(`c${i}`)], { stopReason: "toolUse" }), result(`c${i}`, t)]));
  writeSession(home, "other-format", [{ k: "user", text: "hello" }]);
  before = stamps(home);
  sandbox = mkdtempSync(join(tmpdir(), "pcv-audit-env-"));
  for (const d of DIRS) mkdirSync(join(sandbox, d));
  // Compile the production code into a folder outside the sandbox.
  build = mkdtempSync(join(tmpdir(), "pcv-audit-build-"));
  const config = join(build, "tsconfig.json");
  writeFileSync(config, JSON.stringify({ extends: join(REPO, "tsconfig.build.json"), compilerOptions: { outDir: build, rootDir: REPO, typeRoots: [join(REPO, "node_modules", "@types")] }, include: [], files: [join(REPO, "src/cli/pcv.ts")] }));
  const tsc = spawnSync(process.execPath, [join(REPO, "node_modules", "typescript", "bin", "tsc"), "-p", config], { encoding: "utf8" });
  if (tsc.status !== 0) throw new Error(tsc.stdout + tsc.stderr);
  writeFileSync(join(build, "package.json"), JSON.stringify({ type: "module" }));
}, 60_000);

afterAll(() => {
  for (const c of children) if (c.exitCode === null) c.kill("SIGKILL");
  removeHome(home);
  rmSync(sandbox, { recursive: true, force: true });
  rmSync(build, { recursive: true, force: true });
});

describe("read-only audit", () => {
  it("AC-06 serving every session and block changes no byte and no mtime, and writes no file", async () => {
    const { child, port, out } = await run(join(build, "src", "cli", "pcv.js"), ["--port", "0", "--pi-home", home]);
    const { sessions } = JSON.parse((await get(port, "/api/sessions")).body) as { sessions: SessionHeader[] };
    expect(sessions.map((s) => s.id).sort()).toEqual(["first", "second"]); // not the file of another format
    let bodies = "";
    for (const s of sessions) {
      const c = new SseClient(port, `/api/sessions/${s.id}/stream`);
      const snap = (await c.first((e) => e.event === "snapshot")).data as Snapshot;
      expect(snap.blocks.length).toBeGreaterThan(0);
      for (const b of snap.blocks) {
        const url = `/api/sessions/${s.id}/blocks/${encodeURIComponent(b.id)}`;
        bodies += (await get(port, url)).body;
        bodies += (await get(port, `${url}?reveal=1`, { "x-pcv-reveal": "1", "sec-fetch-site": "same-origin" })).body;
      }
      await sleep(600); // at least one heartbeat and one poll
      c.close();
    }
    await get(port, "/api/manifest");
    await stop(child);
    expectUntouched();
    expect(bodies).not.toContain(DECOY);
    for (const { value } of SECRETS) expect(bodies, "the blocks hold the secrets").toContain(JSON.stringify(value).slice(1, -1));
    for (const text of ["A private title", DECOY, ...SECRETS.map((s) => s.value)]) expect(out()).not.toContain(text);
  }, 60_000);
});
