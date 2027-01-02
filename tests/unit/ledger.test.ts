// The ledger on small invented sessions. The golden tests cover the contract as a whole.
import { describe, expect, it } from "vitest";
import { piAdapter } from "../../src/core/adapter/pi.js";
import { registerEstimator, unregisterEstimator } from "../../src/core/tokens/index.js";
import { FAILED_ENTRIES, FAILED_REASONS } from "../helpers/failed-calls.js";
import { block, call, chain, edit, HEAD, linesOf, open, reply, result, system, usage, user, view } from "../helpers/pi.js";
import { toText } from "../helpers/store.js";

const compaction = (firstKeptEntryId: string, more: object = {}) => ({ type: "compaction", summary: "Short.", firstKeptEntryId, ...more });

describe("the context", () => {
  it("AC-11 a compaction keeps its range, puts blocks back and gives the reason", () => {
    const v = view([
      system({ sections: { rules: "Be kind." } }), user("one"), reply("two"), user("three"), // e1 to e4
      compaction("e4"), reply("four"), compaction("e3", { systemMessage: { role: "system", content: "Prompt" } }), reply("five"), user("six"), // e5 to e9
    ]);
    const seen = v.blocks.filter((b) => b.id !== "unattributed").map((b) => [b.id, b.state, b.spans, b.reason]);
    expect(seen).toEqual([
      ["e1:s:rules", "out", [[1, 1]], "compaction"],
      ["e7:c", "in", [[3, 3]], undefined],
      ["e2:0", "out", [[1, 1]], "compaction"],
      ["e7:0", "in", [[3, 3]], undefined],
      ["e3:0", "in", [[3, 3]], undefined],
      ["e4:0", "in", [[2, 3]], undefined],
      ["e5:0", "out", [[2, 2]], "compaction"],
      ["e6:0", "in", [[3, 3]], undefined],
      ["e8:0", "waiting", [], undefined],
      ["e9:0", "waiting", [], undefined],
    ]);
    expect(v.usage.map((u) => u.epoch)).toEqual([0, 1, 2]);
  });

  it("AC-11 the last edit wins, and an edit that pi ignores keeps the blocks", () => {
    const bash = { type: "message", message: { role: "bashExecution", command: "ls", output: "" } };
    const v = view([user("one"), bash, edit("e1", "ONE"), edit("e2", null), reply("x"), edit("e1", "uno"), edit("e2", "text"), edit("none", "y")]);
    expect(v.blocks.filter((b) => b.id !== "unattributed").map((b) => [b.id, b.state, b.reason])).toEqual([
      ["e1:0", "out", "edit"], ["e2:0", "waiting", undefined], ["e3:0", "leaving", "edit"], ["e5:0", "waiting", undefined], ["e6:0", "waiting", undefined],
    ]);
    expect(block(v, "e6:0")).toMatchObject({ type: "user.prompt", turnIndex: 1 });
  });

  it("AC-11 only the last copy counts, and the one before it returns when an edit removes the last", () => {
    const copy = (content: string) => ({ type: "custom_message", customType: "kiro-steering", content });
    const v = view([copy("a"), copy("b"), user("go"), reply("x"), edit("e2", null)]);
    expect(block(v, "e1:0")).toMatchObject({ state: "waiting", spans: [] });
    expect(block(v, "e2:0")).toMatchObject({ state: "leaving", spans: [[1, 1]], reason: "edit", meta: { customType: "kiro-steering" } });
  });

  it("AC-11 a block keeps the request where an edit took it out, also when a compaction gives the reason", () => {
    const start = [user("go"), reply("one"), user("more"), reply("two"), edit("e1", null)];
    const compact = (kept: string) => ({ type: "compaction", summary: "s", firstKeptEntryId: kept });
    const first = (...more: object[]) => block(view([...start, ...more]), "e1:0");
    expect(first()).toMatchObject({ reason: "edit", spans: [[1, 2]], editedOutAt: 3 });
    expect(first(reply("three"), compact("e6"), reply("four"))).toMatchObject({ reason: "compaction", spans: [[1, 2]], editedOutAt: 3 });
    // No request between the edit and the compaction.
    expect(first(compact("e4"), reply("three"))).toMatchObject({ reason: "compaction", editedOutAt: 3 });
    // The compaction keeps the target and its edit, at once or after another request.
    expect(first(compact("e1"), reply("three"))).toMatchObject({ reason: "edit", spans: [[1, 2]], editedOutAt: 3 });
    expect(first(reply("three"), compact("e1"), reply("four"))).toMatchObject({ reason: "edit", spans: [[1, 2]], editedOutAt: 3 });
  });

  it("AC-11 a compaction does not move the request where an edit took a block out", () => {
    const bash = { type: "message", message: { role: "bashExecution", command: "ls", output: "" } };
    // pi cannot replace a bashExecution, so the second edit puts the block back.
    const entries = [bash, reply("one"), edit("e1", null), reply("two"), edit("e1", "text"), reply("three")];
    const want = { spans: [[1, 1], [3, 3]], editedOutAt: 2 };
    expect(block(view(entries), "e1:0")).toMatchObject(want);
    expect(block(view([...entries, compaction("e1")]), "e1:0")).toMatchObject(want);
  });

  it("AC-11 only an edit that took a block out of a request gives editedOutAt", () => {
    const at = (v: ReturnType<typeof view>, id: string) => block(v, id).editedOutAt;
    expect(at(view([user("go"), reply("one"), { type: "compaction", summary: "s", firstKeptEntryId: "e2" }, edit("e1", null), reply("two")]), "e1:0")).toBeUndefined();
    expect(at(view([user("go"), edit("e1", "GO"), reply("one")]), "e1:0")).toBeUndefined();
    const twice = view([user("go"), edit("e1", "GO"), reply("one"), edit("e1", "Go"), reply("two")]);
    expect([at(twice, "e1:0"), at(twice, "e2:0"), at(twice, "e4:0")]).toEqual([undefined, 2, undefined]);
    // Thinking of another model was not in the last request before the edit.
    const b = { model: "model-b" };
    const thinking = view([user("go"), reply([{ type: "thinking", thinking: "hm" }, { type: "text", text: "t" }]), reply("x"), reply("y", b), edit("e2", null), reply("z", b)]);
    expect([at(thinking, "e2:0"), at(thinking, "e2:1")]).toEqual([undefined, 4]);
  });

  it("AC-11 thinking leaves for another model and returns", () => {
    const b = { model: "model-b" };
    const v = view([user("go"), reply([{ type: "thinking", thinking: "hm" }]), reply("x"), reply("y", b), reply("z"), reply("w", b)]);
    expect(block(v, "e2:0")).toMatchObject({ spans: [[2, 2], [4, 4]], state: "out", reason: "model" });
  });
});

describe("sizes", () => {
  it("AC-13 the blocks shrink to the total, or a gap fills it", () => {
    const small = view([user("x".repeat(260)), reply("ok", { usage: usage(50) })]);
    expect(block(small, "e1:0").tokens).toBeCloseTo(50);
    const big = view([user("x".repeat(260)), reply("ok", { usage: usage(150) })]);
    expect(block(big, "e1:0").tokens).toBeCloseTo(100);
    expect(block(big, "unattributed")).toMatchObject({ group: "always-on", meta: { promptRecorded: false } });
    expect(block(big, "unattributed").tokens).toBeCloseTo(50);
  });

  it("AC-13 each request says if the file records its prompt", () => {
    const v = view([user("a"), reply("one"), system({ sections: { base: "be brief" } }), user("b"), reply("two")]);
    expect(v.usage.map((u) => u.promptRecorded)).toEqual([false, true]);
    expect(block(v, "unattributed").meta.promptRecorded).toBe(true);
  });

  it("AC-13 a percentage that fits a round size gives the size", () => {
    const v = view([user("x"), reply("a", { usage: usage(20_000, { cacheRead: 5000, contextPercent: 12.5 }) }), reply("b", { usage: usage(20_100, { contextPercent: 7.77 }) })]);
    expect(v.usage.map((u) => [u.sizeTokens, u.promptProvenance])).toEqual([[200_000, "derived"], [200_000, "reported"]]);
  });

  it("AC-13 a cache read count is an estimate only when the provider says so", () => {
    const v = view([
      user("x"),
      reply("a", { usage: usage(100, { cacheRead: 50, cacheEstimated: true }) }),
      reply("b", { usage: usage(100, { cacheRead: 50, cacheEstimated: false }) }),
      reply("c", { usage: usage(100, { cacheRead: 50 }) }),
    ]);
    expect(v.usage.map((u) => [u.cacheRead, u.cacheReadProvenance])).toEqual([[50, "estimated"], [50, "reported"], [50, "reported"]]);
  });

  it("AC-13 a registered estimator sizes the requests of its own model only", () => {
    registerEstimator("model-b", { id: "one", estimate: (c) => c });
    try {
      const v = view([user("x".repeat(26)), reply("a"), reply("b", { model: "model-b" })]);
      expect(v.usage[0]!.byType["user.prompt"]).toBeCloseTo(10);
      expect(v.usage[1]!.byType["user.prompt"]).toBeCloseTo(26);
    } finally {
      unregisterEstimator("model-b");
    }
  });
});

describe("tools, turns and cost", () => {
  it("AC-16 the status of a call follows its result and what comes after it", () => {
    const v = view([
      user("go"), reply([call("c1"), call("c2"), call("c3")], { stopReason: "toolUse" }), result("c1", "ok"), result("c2", "No such file\nmore", { isError: true }),
      reply([call("c4", "mcp__docs__search", { query: "q" })], { stopReason: "toolUse" }), result("zz", "alone"),
    ]);
    expect(["e2:0", "e2:1", "e2:2", "e5:0", "e6:0"].map((id) => block(v, id).status)).toEqual(["ok", "failed", "missing", "pending", "ok"]);
    expect(block(v, "e4:0").call).toEqual({ id: "e2:1", tool: "bash", target: "ls", reason: "No such file", cause: "other" });
    expect(block(v, "e5:0").meta).toEqual({ tool: "mcp__docs__search", server: "docs" });
    expect(v.turns).toMatchObject([{ index: 1, ended: false, requests: 2, tools: { total: 4, ok: 1, failed: 1, missing: 1, pending: 1 } }]);
  });

  it("AC-16 a call id that is used again pairs each call with the next result", () => {
    const again = reply([call("c1")], { stopReason: "toolUse" });
    const v = view([user("go"), again, result("c1", "ok"), again, result("c1", "bad", { isError: true })]);
    expect(["e2:0", "e3:0", "e4:0", "e5:0"].map((id) => block(v, id).status)).toEqual(["ok", "ok", "failed", "failed"]);
  });

  it("AC-16 a second result for one call has the status of the call", () => {
    const v = view([user("go"), reply([call("c1")], { stopReason: "toolUse" }), result("c1", "ok"), result("c1", "bad", { isError: true })]);
    expect(["e2:0", "e3:0", "e4:0"].map((id) => block(v, id).status)).toEqual(["ok", "ok", "ok"]);
  });

  it("AC-16 nested calls go on the call when the result makes no block", () => {
    const nestedCalls = { calls: [{ name: "read", status: "ok", arguments: { path: "é" } }, { name: "x", status: "unfinished", argumentsBytes: 7 }], complete: false };
    const v = view([user("go"), reply([call("c1", "codemode", {})], { stopReason: "toolUse" }), result("c1", [], { nestedCalls })]);
    expect(block(v, "e2:0")).toMatchObject({
      meta: { tool: "codemode", nestedComplete: false },
      nested: [{ name: "read", status: "ok", argumentsBytes: 13 }, { name: "x", status: "missing", argumentsBytes: 7 }],
    });
    expect(v.turns[0]!.nestedCalls).toBe(2);
  });

  it("AC-16 an empty usage is not recorded, and a usage with zeros costs 0", () => {
    const cost = (u: object) => { const v = view([user("a"), reply("b", { usage: u })]); return [v.usage[0]!.cost?.total ?? null, v.turns[0]!.cost?.total ?? null, v.cost!.total]; };
    expect(cost({})).toEqual([null, null, null]);
    expect(cost({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: { total: 0 } })).toEqual([0, 0, 0]);
    // The cost of one reply is known, so the sum is there and is marked as partial.
    expect(view([user("a"), reply("b", { usage: {} }), reply("c")]).cost).toMatchObject({ total: 0.2, partial: true });
  });

  it("AC-16 a cost that is not recorded is null, and a sum without entries is 0", () => {
    const free = usage(100, { cost: { total: 0 } });
    expect(view([user("a"), reply("b", { usage: free })]).cost).toEqual({ activePath: null, otherBranches: 0, extra: 0, total: null, provenance: { activePath: null, otherBranches: "reported", extra: "reported", total: null }, partial: true });
    expect(view([user("a"), reply("b", { usage: free }), reply("c")]).cost).toMatchObject({ activePath: 0.2, total: 0.2, partial: true });
    expect(view([user("a")]).cost).toEqual({ activePath: 0, otherBranches: 0, extra: 0, total: 0, provenance: { activePath: "reported", otherBranches: "reported", extra: "reported", total: "reported" }, partial: false });
  });

  const priced = (total: number, fromProvider = false) => reply("r", { usage: usage(100, { cost: { total, ...(fromProvider ? { totalFromProvider: true } : {}) } }) });
  const provenances = (...replies: object[]) => {
    const v = view([user("a"), ...replies]);
    return [v.usage.map((u) => u.cost?.provenance ?? null), v.turns[0]!.cost?.provenance ?? null, v.cost!.provenance.total];
  };

  it("AC-16 a cost from the provider is reported, and one from list prices is estimated", () => {
    expect(provenances(priced(0.1, true))).toEqual([["reported"], "reported", "reported"]);
    expect(provenances(priced(0.1))).toEqual([["estimated"], "estimated", "estimated"]);
  });

  it("AC-16 a sum with one estimated cost above 0 is estimated", () => {
    expect(provenances(priced(0.1, true), priced(0.2))).toEqual([["reported", "estimated"], "estimated", "estimated"]);
  });

  it("AC-16 a sum of 0 is reported, and the entry of 0 keeps its own provenance", () => {
    const none = reply("r", { usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } });
    expect(provenances(none)).toEqual([["estimated"], "reported", "reported"]);
  });

  it("AC-16 a null entry does not change a sum, and a null sum has no provenance", () => {
    expect(provenances(priced(0), priced(0.1, true))).toEqual([[null, "reported"], "reported", "reported"]);
    expect(provenances(priced(0))).toEqual([[null], null, null]);
  });
});

describe("turns and titles of blocks", () => {
  it("AC-16 a turn has its times, thinking level and first line", () => {
    const v = view([{ type: "thinking_level_change", thinkingLevel: "high" }, user("\n  First line\nsecond"), reply("a"), user("next"), reply("b", { thinkingLevel: "low", stopReason: "toolUse" })]);
    expect(v.turns).toMatchObject([
      { index: 1, prompt: "  First line", startedAt: "2026-03-01T10:00:02.000Z", endedAt: "2026-03-01T10:00:03.000Z", thinkingLevel: "high" },
      { index: 2, thinkingLevel: "low", ended: false },
    ]);
    expect(v.turns[1]!.endedAt).toBeUndefined();
  });

  it("AC-16 the reason of a failed call is the status line of bash, else the first line", () => {
    const v = view(FAILED_ENTRIES);
    const calls = FAILED_REASONS.map((_, i) => block(v, `e${2 * i + 2}:0`));
    expect(calls.map((b) => b.call?.reason)).toEqual(FAILED_REASONS);
    expect(new Set(calls.map((b) => b.status))).toEqual(new Set(["failed"]));
    // The result carries the same reason, and its text stays whole.
    expect(block(v, "e3:0")).toMatchObject({ chars: 62, call: { reason: FAILED_REASONS[0] } });
  });

  it("AC-16 a failed bash call with output has its exit code, and stays failed", () => {
    const shape = (output: string, toolName = "bash") => block(view([user("go"), reply([call("a", toolName)], { stopReason: "toolUse" }), result("a", output, { toolName, isError: true })]), "e2:0");
    const code = (output: string, tool?: string) => shape(output, tool).call!.exitWithOutput;
    expect(shape("x\n\nCommand exited with code 2")).toMatchObject({ status: "failed", call: { exitWithOutput: 2 } });
    expect(code("(no output)\nmore\n\nCommand exited with code 1")).toBe(1);
    for (const none of ["Command exited with code 1", "\n \nCommand exited with code 1", "(no output)\n\nCommand exited with code 1", "x\n\nCommand aborted", "x\n\nCommand timed out after 5 seconds", "x"]) expect(code(none), none).toBeUndefined();
    expect(code("x\n\nCommand exited with code 1", "edit")).toBeUndefined();
    expect(block(view(FAILED_ENTRIES), "e3:0").call?.exitWithOutput).toBe(1);
  });

  it("AC-16 a failed call names the next tool call of the turn, and says when it is the same call", () => {
    const fail = (id: string) => result(id, "bad", { isError: true });
    const v = view([
      user("go"), reply([call("a", "t", { x: 1, y: [1, 2] }), call("b", "t", { x: 2 })], { stopReason: "toolUse" }), fail("a"), fail("b"),
      reply([call("z")], { stopReason: "error" }), // a failed attempt
      reply([call("c", "t", { y: [1, 2], x: 1 }), call("d")], { stopReason: "toolUse" }), fail("c"), result("d", "fine"),
      reply([call("e", "t", { y: [2, 1], x: 1 })], { stopReason: "toolUse" }), fail("e"),
      user("more"), reply([call("f", "t", { y: [2, 1], x: 1 })], { stopReason: "toolUse" }), edit("e2", [call("a", "t", {})]),
    ]);
    const next = Object.fromEntries(v.blocks.filter((b) => b.call?.next).map((b) => [b.id, b.call!.next]));
    expect(next).toEqual({ "e2:0": { id: "e6:0", same: true }, "e2:1": { id: "e6:0", same: false }, "e6:0": { id: "e9:0", same: false } });
  });

  it("AC-04 titles, targets and reasons are masked before they are cut", () => {
    const key = `AKIA${"A1B2C3D4".repeat(2)}`;
    const v = view([user(`${"x".repeat(110)} ${key}`), reply([call("c1", "bash", { command: `use ${key}` })]), result("c1", `bad ${key}`, { isError: true })]);
    const { blocks, turns, session } = v;
    expect(JSON.stringify({ blocks, turns, session })).not.toContain("AKIA");
  });
});

describe("malformed input", () => {
  it("AC-19 counts what it does not know, and goes on", () => {
    const r = open();
    const odd = [{ type: "message", id: "a", parentId: "gone", message: { role: "robot" } }, { type: "novel", id: "b", parentId: "a" }, { type: "label" }, { ...HEAD, id: "again" }, { type: "message", id: "c", parentId: "b", message: { role: "user", content: [null, 3, { type: "text" }, "x"] } }];
    r.apply(linesOf(`${toText([HEAD])}{broken\n\n[1]\n${toText(odd)}{"type":"message"`));
    const v = r.view();
    expect(v.diagnostics).toEqual({ lines: 9, malformedLines: 2, extraHeaders: 1, duplicateIds: 0, missingParents: 1, unknownTypes: { "message.robot": 1, novel: 1 }, missingFields: { "label.id": 1 } });
    expect(v.blocks.map((b) => [b.id, b.type, b.chars])).toEqual([["c:0", "unknown", 4], ["c:1", "unknown", 1], ["c:3", "unknown", 3]]);
  });

  it("AC-19 format version 1, or none, gives an empty ledger", () => {
    for (const version of [1, undefined]) {
      const v = view([user("a"), reply("b")], { ...HEAD, version });
      expect(v).toMatchObject({ blocks: [], turns: [], usage: [], cost: null, diagnostics: { unsupportedVersion: 1 } });
    }
    expect(view([user("a")], { ...HEAD, version: 2 }).blocks).toHaveLength(1);
  });
});

describe("block content", () => {
  it("AC-12 every block with a line gives a content of its size", () => {
    const entries = [
      system({ content: "Hi", sections: { skills: "<skill>\n</skill>", project_context: 'A <project_instructions path="/work/demo/AGENTS.md">\nBe brief.\n</project_instructions> B' }, toolsAdded: [{ name: "read", description: "d" }] }),
      user('<file name="/work/demo/a.txt">\nabc\n</file>\nExplain it'),
      user('<skill name="plan" location="/work/demo/plan/SKILL.md">\nSteps\n</skill>\n\nPlan it'),
      reply([{ type: "text", text: "ok" }, { type: "thinking", thinking: "", thinkingSignature: "sig" }, call("c1", "read", { path: "/work/demo/plan/SKILL.md" })]),
      result("c1", [{ type: "text", text: "Steps" }, { type: "image", data: "AAAA", mimeType: "image/png" }]),
      { type: "message", message: { role: "bashExecution", command: "ls", output: "a", exitCode: 2, truncated: true } },
      edit("e2", "Shorter"), edit("e4", [{ type: "text", text: "yes" }]),
    ];
    const text = toText([HEAD, ...chain(entries)]);
    const bytes = Buffer.from(text);
    const r = open();
    r.apply(linesOf(text));
    const { blocks } = r.view();
    expect(blocks.map((b) => b.id)).toEqual(expect.arrayContaining(["e1:c", "e1:s:skills", "e1:s:project_context", "e1:s:project_context:0", "e1:t:read", "e2:0", "e2:0:file:0", "e3:0:skill", "e3:0", "e4:1", "e5:1", "e6:0", "e7:0", "e8:0"]));
    expect(block({ blocks } as never, "e5:0")).toMatchObject({ type: "skill.body", meta: { tool: "read", skill: "plan" } });
    for (const b of blocks.filter((x) => x.id !== "unattributed")) {
      const { byteOffset, byteLength } = b.ref!;
      const line = bytes.subarray(byteOffset, byteOffset + byteLength);
      const c = piAdapter.readBlock(line, b);
      expect(c, b.id).not.toBeNull();
      if (c && "text" in c) expect(c.text.length, b.id).toBe(b.chars);
      expect(piAdapter.readBlock(line, { ...b, chars: b.chars + 1 }), b.id).toBeNull();
      expect(piAdapter.readBlock(Buffer.from("{}"), b), b.id).toBeNull();
    }
  });
});
