// `pcv report` on invented sessions: the findings, the exit codes, the redaction (AC-26) and forks (AC-27).
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseArgs, UsageError } from "../../src/cli/pcv.js";
import { redactText } from "../../src/core/redact/index.js";
import { periodReport, sessionReport } from "../../src/core/report/index.js";
import type { SessionHeader } from "../../src/core/types.js";
import { call, chain, HEAD, reply, result, user, view } from "../helpers/pi.js";
import { SECRETS, SECRET_TEXTS } from "../helpers/secrets.js";
import { DECOY, REPO, removeHome, tempHome, writeSession } from "../helpers/store.js";

let home = "";
afterEach(() => removeHome(home));

const pcv = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "pcv.ts"), ...args], { encoding: "utf8", cwd: REPO });
const toolUse = { stopReason: "toolUse" };
const NOT_FOUND = "ENOENT: no such file or directory, access '/work/demo/out/notes.md'";

/** A race, its wasted retry, a file read twice, and secrets in a title, a target and a reason. */
function entries(secret: string): object[] {
  return [
    user(`Check ${secret}`),
    reply([call("w", "bash", { command: `cat > out/notes.md; echo ${secret}` }), call("r", "read", { path: "/work/demo/out/notes.md" })], toolUse),
    result("w", "done", { toolName: "bash" }),
    result("r", [{ type: "text", text: `${NOT_FOUND} ${secret}` }], { toolName: "read", isError: true }),
    reply([call("r2", "read", { path: "/work/demo/out/notes.md" })], toolUse),
    result("r2", "x".repeat(300), { toolName: "read" }),
    reply([call("r3", "read", { path: "/work/demo/out/notes.md" })], toolUse),
    result("r3", "x".repeat(300), { toolName: "read" }),
    reply("done"),
  ];
}
const header = (id: string, title = "demo"): SessionHeader => ({ id, title, model: "model-a", provider: "provider-x", thinkingLevel: "off", workspace: "/work/demo", live: "idle", lastActivity: "2026-03-01T10:00:00.000Z", contextTokens: null, contextPct: null, cost: null });

describe("pcv report", () => {
  it("AC-26 one session: wasted requests, failed calls with their cause, largest blocks and repeated reads", () => {
    const v = view(entries("plain"));
    const r = sessionReport(header("demo-1"), v, 10, "0.0.0");
    expect(r.schema).toBe(1);
    expect(r.wasted).toMatchObject({ requests: 1, list: [{ request: 2, turn: 1, repeats: ["e5:0"] }] });
    expect(r.failedCalls).toMatchObject({ total: 1, byCause: { race: 1 }, list: [{ block: "e2:1", request: 1, tool: "read", cause: "race", raceWith: { block: "e2:0", tool: "bash" }, next: { same: true } }] });
    expect(r.repeatedReads).toEqual([{ path: "/work/demo/out/notes.md", reads: 2, tokens: expect.closeTo(600 / 2.6, 2) as number, blocks: ["e5:0", "e7:0"] }]);
    expect(r.largestBlocks[0]!.tokens).toBeGreaterThanOrEqual(r.largestBlocks.at(-1)!.tokens);
    expect(JSON.stringify(r)).not.toMatch(/"content"|"text"/);
  });

  it("AC-26 the command prints JSON with no secret of the session, and exits 0, 2 or 3", () => {
    home = tempHome();
    const secrets = [...SECRETS.map((s) => s.value), ...SECRET_TEXTS];
    secrets.forEach((s, i) => writeSession(home, `demo-${i}`, [{ ...HEAD, id: `demo-${i}` }, ...chain(entries(s))]));
    for (const args of [["report", "demo-0"], ["report", "--since", "10000w"]]) {
      const r = pcv([...args, "--json", "--pi-home", home]);
      expect(r.status, r.stderr).toBe(0);
      expect(() => JSON.parse(r.stdout)).not.toThrow();
      expect(r.stdout).not.toContain(DECOY);
    }
    // The same redaction as the page. A value that it leaves alone on its own, such as a bare AWS secret key
    // with no key id near it, is not a finding of the page either, so it is not checked here.
    const values = SECRETS.map((x) => x.value).filter((x) => redactText(`v ${x} v`).text !== `v ${x} v`);
    const all = secrets.map((_, i) => pcv(["report", `demo-${i}`, "--json", "--pi-home", home, "--top", "100"]).stdout).join("\n");
    expect(all).toContain("[redacted: ");
    for (const x of values) expect(all, x.slice(0, 6)).not.toContain(x);
    expect(pcv(["report", "demo-0", "--pi-home", home]).status).toBe(2);
    expect(pcv(["report", "nobody", "--json", "--pi-home", home]).status).toBe(3);
  });

  it("AC-26 the arguments of pcv report are checked", () => {
    expect(parseArgs(["report", "demo-1", "--json"])).toMatchObject({ command: "report", report: { session: "demo-1" }, json: true });
    expect(parseArgs(["report", "--since", "7d", "--json", "--top", "5"])).toMatchObject({ report: { sinceMs: 7 * 86_400_000, since: "7d" }, top: 5 });
    for (const bad of [["report"], ["report", "demo-1"], ["report", "../x", "--json"], ["report", "--since", "7y", "--json"], ["report", "--since", "0d", "--json"], ["report", "a", "--since", "1d", "--json"], ["report", "a", "--json", "--top", "101"], ["report", "a", "--json", "--open"], ["--json"], ["--since", "1d"]]) {
      expect(() => parseArgs(bad), bad.join(" ")).toThrow(UsageError);
    }
  });

  it("AC-27 a period counts once an entry that a fork copies from its parent", () => {
    const parent = chain(entries("plain"));
    // The fork copies e1 to e6: the race, its retry and the result of the retry. Then it goes on alone.
    const fork = [...parent.slice(0, 6), { type: "message", id: "f1", parentId: "e6", timestamp: "2026-03-02T10:00:00.000Z", message: { role: "assistant", content: "the fork goes on", provider: "provider-x", api: "api-x", model: "model-a", stopReason: "stop", usage: { input: 500, output: 10, cacheRead: 0, cacheWrite: 0 } } }];
    home = tempHome();
    writeSession(home, "parent", [{ ...HEAD, id: "parent" }, ...parent]);
    writeSession(home, "fork", [{ ...HEAD, id: "fork", parentSession: "parent.jsonl" }, ...fork]);
    const one = (id: string) => JSON.parse(pcv(["report", id, "--json", "--pi-home", home]).stdout) as ReturnType<typeof sessionReport>;
    expect(one("parent").session.requests).toBe(4);
    expect(one("fork").session.requests).toBe(3);
    expect(one("fork").failedCalls.byCause).toEqual({ race: 1 });
    const period = JSON.parse(pcv(["report", "--since", "10000w", "--json", "--pi-home", home]).stdout) as ReturnType<typeof periodReport>;
    expect(period.sessions).toBe(2);
    // 4 requests of the parent, and 1 of the fork: its other 2 are copies.
    expect(period.requests).toBe(5);
    expect(period.wasted.requests).toBe(1);
    expect(period.failedCalls).toMatchObject({ total: 1, byCause: { race: 1 }, raceWriters: { bash: 1 } });
  });
});
