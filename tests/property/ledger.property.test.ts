// The ledger on generated sessions. A plain version of contract section 5, which works out each
// context from nothing, checks the ledger, which keeps one running set.
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { HEAD, linesOf, open, usage } from "../helpers/pi.js";
import { assertWithCoverage } from "../helpers/property.js";

type Json = Record<string, unknown>;
interface Line extends Json {
  id: string;
  parentId: string | null;
  type: string;
}

const word = fc.string({ minLength: 1, maxLength: 40 }).map((s) => `w${s}`);
const pick = fc.nat(1000);
const model = fc.constantFrom("model-a", "model-b");
const COPIES = ["kiro-steering", "brazil-workspace", "other"];

/** One step makes one line. `n` chooses among the ids so far, for a parent, a target or a kept entry. */
const step = fc.record({
  n: pick,
  // Mostly the last entry; else a jump to another branch.
  jump: fc.constantFrom(false, false, false, false, false, false, true),
  again: fc.constantFrom(false, false, false, false, false, false, false, true),
  body: fc.oneof(
    { weight: 3, arbitrary: fc.record({ k: fc.constant("user"), text: word }) },
    { weight: 6, arbitrary: fc.record({ k: fc.constant("reply"), text: word, thinking: fc.boolean(), model, total: fc.constantFrom(0, 1, 7, 40, 300, 5000), stop: fc.constantFrom("stop", "stop", "stop", "toolUse", "error") }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("copy"), text: word, custom: fc.constantFrom(...COPIES) }) },
    { weight: 3, arbitrary: fc.record({ k: fc.constant("edit"), text: fc.option(word) }) },
    { weight: 1, arbitrary: fc.record({ k: fc.constant("compaction"), text: word, prompt: fc.boolean() }) },
    { weight: 2, arbitrary: fc.record({ k: fc.constant("system"), section: fc.constantFrom("rules", "docs"), text: fc.option(word), tool: fc.option(fc.constantFrom("t1", "t2")), drop: fc.option(fc.constantFrom("t1", "t2")) }) },
  ),
});
type Step = typeof step extends fc.Arbitrary<infer T> ? T : never;

function build(steps: Step[]): Line[] {
  const out: Line[] = [];
  steps.forEach(({ n, jump, again, body: b }, i) => {
    const ids = out.map((l) => l.id);
    const some = ids[n % Math.max(1, ids.length)] ?? null;
    const base = { id: again && some ? some : `i${i}`, parentId: jump ? some : (ids.at(-1) ?? null) };
    const message = (m: Json): Line => ({ ...base, type: "message", message: m });
    if (b.k === "user") out.push(message({ role: "user", content: b.text }));
    else if (b.k === "reply") {
      const r = b as { text: string; thinking: boolean; model: string; total: number; stop: string };
      const content = [...(r.thinking ? [{ type: "thinking", thinking: r.text }] : []), { type: "text", text: r.text }];
      out.push(message({ role: "assistant", content, provider: "p", api: "a", model: r.model, stopReason: r.stop, usage: usage(r.total) }));
    } else if (b.k === "copy") out.push({ ...base, type: "custom_message", customType: (b as { custom: string }).custom, content: b.text });
    else if (b.k === "edit") out.push({ ...base, type: "context_edit", targetId: some ?? "none", replacement: b.text === null ? null : { content: b.text } });
    else if (b.k === "compaction") {
      const systemMessage = (b as { prompt: boolean }).prompt ? { role: "system", content: "Prompt", sections: { rules: b.text } } : undefined;
      out.push({ ...base, type: "compaction", summary: b.text, firstKeptEntryId: some ?? base.id, systemMessage });
    } else {
      const s = b as { section: string; text: string | null; tool: string | null; drop: string | null };
      out.push(message({ role: "system", sections: { [s.section]: s.text }, toolsAdded: s.tool ? [{ name: s.tool }] : [], toolsRemoved: s.drop ? [{ name: s.drop }] : [] }));
    }
  });
  return out;
}

const text = (lines: Json[]): string => [HEAD, ...lines].map((l) => JSON.stringify(l) + "\n").join("");
function load(lines: Json[]) {
  const r = open();
  r.apply(linesOf(text(lines)));
  return r.view();
}

// ---------- the plain version ----------

const msg = (l: Line): Json => (l.message ?? {}) as Json;
const roleOf = (l: Line): string => (l.type === "message" ? String(msg(l).role) : l.type);
const failed = (l: Line): boolean => roleOf(l) === "assistant" && msg(l).stopReason === "error";
const replaceable = (l: Line): boolean => ["user", "assistant", "custom_message"].includes(roleOf(l));

function activePath(lines: Line[]): Line[] {
  const last = new Map(lines.map((l) => [l.id, l]));
  const path: Line[] = [];
  for (let l = lines.at(-1); l && !path.includes(l); l = l.parentId === null ? undefined : last.get(l.parentId)) path.unshift(l);
  return path;
}

/** The ids of the blocks of `context(last entry of path)` for a request by `by`. */
function contextOf(path: Line[], by: string | undefined): Set<string> {
  let range = path;
  const c = path.findLastIndex((l) => l.type === "compaction");
  if (c >= 0) {
    const from = path.findIndex((l) => l.id === path[c]!.firstKeptEntryId);
    const kept = from >= 0 && from < c ? path.slice(from, c).filter((l) => l.type !== "compaction" && roleOf(l) !== "system") : [];
    range = [path[c]!, ...kept, ...path.slice(c + 1)];
  }
  const edits = new Map<unknown, Line>();
  for (const l of range) if (l.type === "context_edit") edits.set(l.targetId, l);
  const gone = (l: Line): boolean => edits.get(l.id)?.replacement === null;

  const prompt = new Map<string, Line>();
  const contents: Line[] = [];
  for (const l of range) {
    const s = (roleOf(l) === "system" ? msg(l) : l.type === "compaction" ? l.systemMessage : undefined) as Json | undefined;
    if (!s) continue;
    if (s.content) contents.push(l);
    for (const [k, v] of Object.entries((s.sections ?? {}) as Json)) if (v === null) prompt.delete(`s:${k}`); else prompt.set(`s:${k}`, l);
    for (const t of (s.toolsRemoved ?? []) as Json[]) prompt.delete(`t:${String(t.name)}`);
    for (const t of (s.toolsAdded ?? []) as Json[]) prompt.set(`t:${String(t.name)}`, l);
  }
  const out = new Set<string>();
  for (const l of contents) if (!gone(l)) out.add(`${l.id}:c`);
  for (const [k, l] of prompt) if (!gone(l)) out.add(`${l.id}:${k}`);

  for (const l of range) {
    if (l.type === "context_edit" || roleOf(l) === "system" || failed(l) || gone(l)) continue;
    const custom = l.customType;
    if (custom !== undefined && custom !== "other" && range.findLast((x) => x.customType === custom && !gone(x)) !== l) continue;
    const e = edits.get(l.id);
    if (e && replaceable(l)) out.add(`${e.id}:0`);
    else if (roleOf(l) === "assistant") {
      (msg(l).content as Json[]).forEach((item, k) => {
        if (item.type === "text" || by === undefined || msg(l).model === by) out.add(`${l.id}:${k}`);
      });
    } else out.add(`${l.id}:0`);
  }
  return out;
}

const sorted = (ids: Iterable<string>): string[] => [...ids].sort();

it("AC-14 the blocks of each request add up to its total, no size is negative, and each context follows the rules", async () => {
  const seen = { requests: 0, gaps: 0, compacted: 0, edited: 0, returned: 0 };
  await assertWithCoverage(
    fc.property(fc.array(step, { minLength: 1, maxLength: 40, size: "max" }), (steps) => {
      const lines = build(steps);
      const v = load(lines);
      for (const u of v.usage) {
        const parts = Object.values(u.byType);
        expect(Math.abs(parts.reduce((a, b) => a + b, 0) - u.used)).toBeLessThan(1);
        expect(Math.abs(Object.values(u.groups).reduce((a, b) => a + b, 0) - u.used)).toBeLessThan(1);
        expect(Math.min(0, ...parts)).toBe(0);
        if (u.promptTokens !== null) expect(u.used).toBe(u.promptTokens);
        if (u.byType.unattributed) seen.gaps += 1;
      }
      const inWindow = v.blocks.filter((b) => b.state === "in" || b.state === "leaving");
      expect(Math.abs(inWindow.reduce((n, b) => n + b.tokens, 0) - v.window.usedTokens)).toBeLessThan(1);
      for (const b of v.blocks) expect(b.tokens).toBeGreaterThanOrEqual(0);
      expect(new Set(v.blocks.map((b) => b.id)).size).toBe(v.blocks.length);

      const path = activePath(lines);
      const requests = path.filter((l) => roleOf(l) === "assistant" && !failed(l));
      expect(v.usage.map((u) => u.entryId)).toEqual(requests.map((l) => l.id));
      const own = v.blocks.filter((b) => b.id !== "unattributed");
      requests.forEach((l, i) => {
        const held = own.filter((b) => b.spans.some(([a, z]) => a <= i + 1 && i + 1 <= z)).map((b) => b.id);
        expect(sorted(held)).toEqual(sorted(contextOf(path.slice(0, path.indexOf(l)), String(msg(l).model))));
      });
      const last = requests.at(-1);
      const next = own.filter((b) => b.state === "in" || b.state === "waiting").map((b) => b.id);
      expect(sorted(next)).toEqual(sorted(contextOf(path, last && String(msg(last).model))));
      for (const b of own) expect(b.reason !== undefined).toBe(b.state === "leaving" || b.state === "out");

      seen.requests += requests.length;
      seen.compacted += Number(own.some((b) => b.reason === "compaction"));
      seen.edited += Number(own.some((b) => b.reason === "edit"));
      seen.returned += Number(own.some((b) => b.spans.length > 1));
    }),
    1000,
    // The generator must reach the cases, or the test shows little.
    () => {
      expect(seen.requests).toBeGreaterThan(2000);
      for (const k of ["gaps", "compacted", "edited", "returned"] as const) expect(seen[k], k).toBeGreaterThan(20);
    },
  );
});

it("AC-15 appending line by line equals a fresh load, also when the leaf moves to another branch", async () => {
  let moves = 0;
  await assertWithCoverage(
    fc.property(fc.array(step, { minLength: 1, maxLength: 25, size: "max" }), (steps) => {
      const lines = build(steps);
      const all = linesOf(text(lines));
      const live = open();
      live.apply(all.slice(0, 1));
      let before: string[] = [];
      for (let n = 1; n <= lines.length; n++) {
        live.apply(all.slice(n, n + 1));
        const v = live.view();
        const fresh = open();
        fresh.apply(all.slice(0, n + 1));
        expect(v).toEqual(fresh.view());
        const path = activePath(lines.slice(0, n)).map((l) => l.id);
        if (before.some((id) => !path.includes(id))) moves += 1;
        before = path;
      }
    }),
    200,
    () => expect(moves).toBeGreaterThan(100),
  );
});
