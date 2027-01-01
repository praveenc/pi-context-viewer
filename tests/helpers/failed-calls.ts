// An invented pi session with one failed call of each common shape, for the ledger tests and the browser tests.
import { call, chain, HEAD, reply, result, user } from "./pi.js";

export const FAILED_ID = "failed-calls";

const FAILED: { tool: string; args: object; output: string; reason: string }[] = [
  { tool: "bash", args: { command: "npm test; grep -c nothing notes.md" }, output: "12 checks pass\nreport is ready\n\n0\n\n\nCommand exited with code 1", reason: "Command exited with code 1" },
  { tool: "bash", args: { command: "false" }, output: "(no output)\n\nCommand exited with code 1", reason: "Command exited with code 1" },
  { tool: "bash", args: { command: "sleep 90" }, output: "waiting\n\nCommand timed out after 60 seconds", reason: "Command timed out after 60 seconds" },
  { tool: "bash", args: { command: "tail -f demo.log" }, output: "first event\n\nCommand aborted", reason: "Command aborted" },
  { tool: "bash", args: { command: "serve demo" }, output: "\nThe shell did not start\nsecond line", reason: "The shell did not start" },
  { tool: "read", args: { path: "/work/demo/gone.md" }, output: "ENOENT: no such file or directory, access '/work/demo/gone.md'", reason: "ENOENT: no such file or directory, access '/work/demo/gone.md'" },
  { tool: "edit", args: { path: "/work/demo/a.md" }, output: 'Validation failed for tool "edit":\n  - edits: must have required property\n\nReceived arguments:\n{}', reason: 'Validation failed for tool "edit":' },
  { tool: "edit", args: { path: "/work/demo/b.md" }, output: "Could not find the exact text in /work/demo/b.md.\nCommand exited with code 1", reason: "Could not find the exact text in /work/demo/b.md." },
];

/** The reasons in the order of the calls. Call `i` is block `e${2 * i + 2}:0` and its result is in the entry after it. */
export const FAILED_REASONS = FAILED.map((f) => f.reason);

export const FAILED_ENTRIES: object[] = [
  user("Find the failures"),
  ...FAILED.flatMap((f, i) => [
    reply([call(`c${i}`, f.tool, f.args)], { stopReason: "toolUse" }),
    result(`c${i}`, [{ type: "text", text: f.output }], { toolName: f.tool, isError: true }),
  ]),
  // The last failed call again. This time it works.
  reply([call("again", "edit", { path: "/work/demo/b.md" })], { stopReason: "toolUse" }),
  result("again", "Changed 1 line", { toolName: "edit" }),
  reply("Done"),
];

export const failedSession = (): object[] => [{ ...HEAD, id: FAILED_ID }, ...chain(FAILED_ENTRIES)];
