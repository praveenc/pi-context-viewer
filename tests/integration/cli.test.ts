// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseArgs, UsageError } from "../../src/cli/pcv.js";
import { REPO, removeHome, sleep, tempHome } from "../helpers/store.js";

let home = "";
afterEach(() => removeHome(home));

const pcv = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "pcv.ts"), ...args], { encoding: "utf8", cwd: REPO });

describe("command line", () => {
  it("AC-05 there is no option that binds another address", () => {
    for (const f of [["--host", "0.0.0.0"], ["--bind", "0.0.0.0"], ["--address", "::"], ["--listen", "0.0.0.0:4681"]]) {
      expect(() => parseArgs(f)).toThrow(UsageError);
      const r = pcv(f);
      expect(r.status).toBe(2);
      expect(r.stderr).toMatch(/unknown option/);
    }
  });

  it("AC-05 serve prints the URL and the loopback address it bound", async () => {
    home = tempHome();
    const child = spawn(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "pcv.ts"), "--port", "0", "--pi-home", home, "--session", "demo.session-1"], { cwd: REPO });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    const deadline = Date.now() + 15_000;
    while (!/#\/s\//.test(out) && Date.now() < deadline) await sleep(50);
    child.kill("SIGTERM");
    expect(out).toMatch(/^pcv listening on 127\.0\.0\.1:\d+$/m);
    expect(out).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#\/s\/demo.session-1$/m);
  });

  it("AC-05 flags are validated", () => {
    for (const bad of [["--port="], ["--port", ""], ["--pi-home="]]) expect(() => parseArgs(bad), bad.join(" ")).toThrow(/needs a value/);
    for (const bad of [["--open=no"], ["--help=x"], ["--version=1"]]) expect(() => parseArgs(bad), bad.join(" ")).toThrow(/takes no value/);
    expect(parseArgs([]).command).toBe("serve");
    expect(parseArgs(["--port", "5000"]).port).toBe(5000);
    expect(parseArgs(["--port=0"]).port).toBe(0);
    expect(() => parseArgs(["--port", "70000"])).toThrow(/--port/);
    expect(() => parseArgs(["--session", "../../etc"])).toThrow(/--session/);
    expect(() => parseArgs(["--port", "--open"])).toThrow(/needs a value/);
    expect(() => parseArgs(["status"])).toThrow(/unknown command/);
    expect(parseArgs(["serve", "--open", "--pi-home", "/tmp/demo", "--session=demo.session-1"])).toEqual({ command: "serve", open: true, port: 4681, piHome: "/tmp/demo", session: "demo.session-1" });
    expect(pcv(["--help"]).stdout).toMatch(/Usage:/);
    expect(pcv(["--version"]).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("AC-05 a session id has the id pattern, so it cannot name a path", () => {
    for (const ok of ["a", "A1", "0197-ab.cd_ef", "a..b"]) expect(parseArgs(["--session", ok]).session).toBe(ok);
    for (const bad of [".", "..", "../x", "a/b", "a\\b", ".hidden", "-x", "x-", "a b", "a\n", "%2e"]) expect(() => parseArgs([`--session=${bad}`]), bad).toThrow(UsageError);
  });
});
