// The cause of a failed call and the wasted requests, on small invented sessions (contract sections 6 and 10).
import { describe, expect, it } from "vitest";
import { nameOf, textFactsOf, wordNamesOf } from "../../src/core/ledger/causes.js";
import { block, call, reply, result, user, view } from "../helpers/pi.js";

const toolUse = { stopReason: "toolUse" };
const fail = (id: string, tool: string, text: string, more: object = {}) => result(id, [{ type: "text", text }], { toolName: tool, isError: true, ...more });
const pass = (id: string, tool: string, more: object = {}) => result(id, "ok", { toolName: tool, ...more });
const writer = call("w", "bash", { command: "mkdir -p out && cat > out/notes.md <<'EOF'\nhello\nEOF" });
const reader = call("r", "read", { path: "/work/demo/out/notes.md" });
const NOT_FOUND = "ENOENT: no such file or directory, access '/work/demo/out/notes.md'";

/** A reply with a writer and a read of its file, the results, and then the next reply with `next` calls. */
function race(next: object[], more: { read?: object; write?: object } = {}) {
  return [
    user("go"),
    reply([writer, reader], toolUse),
    pass("w", "bash", more.write),
    fail("r", "read", NOT_FOUND, more.read),
    reply(next, toolUse),
    ...next.map((c) => pass((c as { id: string }).id, (c as { name: string }).name)),
    reply("done"),
  ];
}
const again = (id: string) => ({ ...reader, id });

describe("the cause of a failed call", () => {
  it("AC-21 a read of a file that a sibling call writes is a race, when the next reply repeats it and it passes", () => {
    const v = view(race([again("r2")], { read: { durationMs: 2 }, write: { durationMs: 300 } }));
    expect(block(v, "e2:1").call).toMatchObject({ cause: "race", raceWith: "e2:0" });
    expect(block(v, "e4:0").call).toMatchObject({ cause: "race", raceWith: "e2:0" });
    expect(block(v, "e2:0").call?.cause).toBeUndefined();
  });
  it("AC-21 the retry can be a later call of the next reply, and a missing duration does not rule a race out", () => {
    const v = view(race([call("x", "bash", { command: "ls" }), again("r2")], { write: { durationMs: 300 } }));
    expect(block(v, "e2:1").call?.cause).toBe("race");
  });
  it("AC-21 no race when the read took as long as the writer, when there is no retry, or when it fails again", () => {
    expect(block(view(race([again("r2")], { read: { durationMs: 300 }, write: { durationMs: 300 } })), "e2:1").call?.cause).toBe("other");
    expect(block(view(race([call("x", "bash", { command: "ls" })])), "e2:1").call?.cause).toBe("other");
    const failsAgain = [user("go"), reply([writer, reader], toolUse), pass("w", "bash"), fail("r", "read", NOT_FOUND), reply([again("r2")], toolUse), fail("r2", "read", NOT_FOUND), reply("done")];
    expect(block(view(failsAgain), "e2:1").call?.cause).toBe("other");
  });
  it("AC-21 no race when the retry is in the next turn", () => {
    const v = view([user("go"), reply([writer, reader], toolUse), pass("w", "bash"), fail("r", "read", NOT_FOUND), reply("stopped"), user("again"), reply([again("r2")], toolUse), pass("r2", "read"), reply("done")]);
    expect(block(v, "e2:1").call?.cause).toBe("other");
  });
  it("AC-21 schema, dependency before exit-output, exit-output and other", () => {
    const v = view([
      user("go"),
      reply([call("a", "edit", { path: "a.md" }), call("b", "bash", { command: "python3 x.py" }), call("c", "bash", { command: "npm test" }), call("d", "bash", { command: "false" }), call("e", "edit", { path: "b.md" })], toolUse),
      fail("a", "edit", 'Validation failed for tool "edit":\n  - edits: required'),
      fail("b", "bash", "Traceback\nModuleNotFoundError: No module named 'yaml'\n\nCommand exited with code 1"),
      fail("c", "bash", "2 tests fail\n\nCommand exited with code 1"),
      fail("d", "bash", "(no output)\n\nCommand exited with code 1"),
      result("e", [], { toolName: "edit", isError: true }),
      reply("done"),
    ]);
    expect(["e2:0", "e2:1", "e2:2", "e2:3", "e2:4"].map((id) => block(v, id).call?.cause)).toEqual(["schema", "dependency", "exit-output", "other", "other"]);
  });
  it("AC-21 names of paths and words", () => {
    expect(nameOf("/work/demo/out/")).toBe("out");
    expect(nameOf("notes.md")).toBe("notes.md");
    expect(nameOf("/")).toBe("");
    expect([...wordNamesOf(["cat > out/notes.md", "x='a/b.md'", "notes.md.bak"])]).toEqual(["cat", "notes.md", "x", "b.md", "notes.md.bak"]);
    expect(textFactsOf("\n  ENOENT: x\nCommand exited").first).toBe("ENOENT: x");
  });
});

describe("wasted requests", () => {
  it("AC-23 a reply that only repeats the failed calls of the request before is wasted", () => {
    const v = view(race([again("r2")]));
    expect(v.usage.map((u) => u.wasted ?? false)).toEqual([false, true, false]);
    expect(v.wasted).toMatchObject({ requests: 1, tokens: 1000, provenance: "reported", cost: 0.2, costProvenance: "estimated" });
    expect(v.wasted.share).toBeCloseTo(100 / 3, 6);
  });
  it("AC-23 a repeat with a new call, a reply with text only, and a repeat in the next turn are not wasted", () => {
    expect(view(race([again("r2"), call("x", "bash", { command: "ls" })])).wasted.requests).toBe(0);
    const text = [user("go"), reply([reader], toolUse), fail("r", "read", NOT_FOUND), reply("I stop"), user("again"), reply([again("r2")], toolUse), pass("r2", "read"), reply("done")];
    expect(view(text).wasted).toEqual({ requests: 0, tokens: 0, provenance: null, share: null, cost: 0, costProvenance: "reported" });
  });
});
