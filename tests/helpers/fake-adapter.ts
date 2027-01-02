// A small adapter for an invented session format, to exercise the server without the pi format.
import { basename, join } from "node:path";
import type { Adapter, SessionEntry, SessionReader } from "../../src/core/adapter/adapter.js";
import { headerFigures } from "../../src/core/header.js";
import { BUILTIN, matchType, type CompiledManifest, type MatchView } from "../../src/core/manifest/index.js";
import { redactText } from "../../src/core/redact/index.js";
import type { SessionStore } from "../../src/core/store/confined.js";
import { SESSION_ID_RE } from "../../src/core/store/ids.js";
import { LineFramer, type FramedLine } from "../../src/core/tail/framer.js";
import { DEFAULT_RATIO, estimatorFor } from "../../src/core/tokens/index.js";
import type { Block, Cost, SessionView } from "../../src/core/types.js";

export type FakeEntry =
  | { k: "meta"; title?: string; model?: string }
  | { k: "user"; text: string }
  /** One line with several items. It is also one model request. */
  | { k: "reply"; items: { kind: "reasoning" | "text"; text: string }[]; usd?: number }
  | { k: "result"; tool: string; output: unknown }
  /** Everything before this entry leaves the window; the summary comes first. */
  | { k: "compact"; summary: string }
  /** Go back to the end of turn `turn`: later turns, requests and blocks are gone. */
  | { k: "back"; turn: number };

const MODEL = "demo-model";
const noGroups = () => ({ "always-on": 0, "on-demand": 0, conversation: 0, "tool-io": 0, other: 0 });
const safe = (s: string): string => redactText(s).text;
const str = (v: unknown): string => (typeof v === "string" ? v : JSON.stringify(v));

class FakeReader implements SessionReader {
  private v!: SessionView;

  constructor(private readonly manifest: CompiledManifest) {
    this.reset();
  }

  reset(): void {
    this.v = {
      session: { title: "", model: MODEL, provider: "demo-provider", thinkingLevel: "high", workspace: "/work/demo" },
      window: { sizeTokens: 1000, sizeProvenance: "derived", usedTokens: 0, usedProvenance: "estimated", usageKnown: false, usagePercentage: null, waitingTokens: 0, epoch: 0, groups: noGroups() },
      blocks: [],
      turns: [],
      usage: [],
      wasted: { requests: 0, tokens: 0, provenance: null, share: null, cost: 0, costProvenance: "reported" },
      cost: null,
      branches: { other: 0 },
      diagnostics: { lines: 0, malformedLines: 0, extraHeaders: 0, duplicateIds: 0, missingParents: 0, unknownTypes: {}, missingFields: {} },
    };
  }

  view(): SessionView {
    return structuredClone(this.v);
  }

  activity(mtimeMs: number): ReturnType<SessionReader["activity"]> {
    return { live: Date.now() - mtimeMs < 60_000 ? "live" : "idle", lastActivity: new Date(mtimeMs).toISOString() };
  }

  apply(lines: readonly FramedLine[]): void {
    for (const l of lines) {
      this.v.diagnostics.lines += 1;
      let e: FakeEntry;
      try {
        e = JSON.parse(l.bytes.toString("utf8")) as FakeEntry;
      } catch {
        this.v.diagnostics.malformedLines += 1;
        continue;
      }
      this.entry(e, l);
    }
    this.sum();
  }

  private entry(e: FakeEntry, l: FramedLine): void {
    const { v } = this;
    const turn = v.turns.at(-1);
    if (e.k === "meta") {
      if (e.title !== undefined) v.session.title = safe(e.title);
      if (e.model !== undefined) v.session.model = e.model;
    } else if (e.k === "user") {
      v.turns.push({ index: (turn?.index ?? 0) + 1, prompt: safe(e.text), ended: false, requests: 0, failedAttempts: 0, nestedCalls: 0, model: v.session.model, thinkingLevel: "high", cost: null, contextPct: null, tools: { total: 0, ok: 0, failed: 0, missing: 0, pending: 0 } });
      this.block({ event: "user" }, e.text, l);
    } else if (e.k === "reply") {
      e.items.forEach((x, i) => this.block({ event: "assistant", kind: x.kind }, x.text, l, i));
      this.sum();
      const cost: Cost | null = e.usd === undefined ? null : { input: e.usd, output: 0, cacheRead: 0, cacheWrite: 0, total: e.usd, provenance: "estimated" };
      const request = (v.usage.at(-1)?.request ?? 0) + 1;
      v.usage.push({ request, entryId: `e${l.offset}`, turnIndex: turn?.index ?? 0, provider: "demo-provider", model: v.session.model, thinkingLevel: "high", epoch: v.window.epoch, used: v.window.usedTokens, promptTokens: v.window.usedTokens, promptProvenance: "estimated", outputTokens: 0, cacheRead: 0, cacheReadProvenance: "reported", cacheWrite: 0, sizeTokens: 1000, sizeProvenance: "derived", cost, groups: { ...v.window.groups }, byType: {}, promptRecorded: true });
      if (turn) turn.requests += 1;
    } else if (e.k === "result") {
      this.block({ event: "tool_result", tool: e.tool }, str(e.output), l);
    } else if (e.k === "compact") {
      for (const b of v.blocks) if (b.state === "in") Object.assign(b, { state: "out", reason: "compaction" });
      v.window.epoch += 1;
      this.block({ event: "compaction_summary" }, e.summary, l);
      v.blocks.unshift(v.blocks.pop()!);
    } else if (e.k === "back") {
      v.turns = v.turns.filter((t) => t.index <= e.turn);
      v.usage = v.usage.filter((u) => u.turnIndex <= e.turn);
      v.blocks = v.blocks.filter((b) => (b.turnIndex ?? 0) <= e.turn);
    } else {
      const kind = String((e as { k?: unknown }).k);
      v.diagnostics.unknownTypes[kind] = (v.diagnostics.unknownTypes[kind] ?? 0) + 1;
    }
  }

  private block(view: MatchView, text: string, l: FramedLine, item?: number): void {
    const def = matchType(this.manifest, view)!;
    const model = this.v.session.model;
    this.v.blocks.push({
      id: item === undefined ? `${l.offset}` : `${l.offset}.${item}`,
      type: def.id,
      group: def.group,
      aspect: def.aspect,
      title: safe(text),
      chars: text.length,
      tokens: estimatorFor(model).estimate(text.length, { model, ratio: DEFAULT_RATIO }),
      pctOfWindow: null,
      pctOfUsed: 0,
      provenance: { chars: "derived", tokens: "estimated" },
      turnIndex: this.v.turns.at(-1)?.index ?? 0,
      state: "in",
      spans: [],
      ref: { byteOffset: l.offset, byteLength: l.length, ...(item === undefined ? {} : { item }) },
      meta: {},
    });
  }

  private sum(): void {
    const { window: w, blocks, usage } = this.v;
    w.groups = noGroups();
    for (const b of blocks) if (b.state === "in") w.groups[b.group] += b.tokens;
    w.usedTokens = Object.values(w.groups).reduce((a, b) => a + b, 0);
    w.usageKnown = usage.length > 0;
    w.usagePercentage = usage.length ? w.usedTokens / 10 : null;
    const total = usage.reduce((n, u) => n + (u.cost?.total ?? 0), 0);
    this.v.cost = usage.some((u) => u.cost) ? { activePath: total, otherBranches: 0, extra: 0, total, provenance: { activePath: "estimated", otherBranches: "reported", extra: "reported", total: "estimated" }, partial: false } : null;
  }
}

/** The view of a whole file, read in one go. */
export function viewOf(text: string, manifest = BUILTIN): SessionView {
  const r = new FakeReader(manifest);
  r.apply(new LineFramer().push(Buffer.from(text)));
  return r.view();
}

export const fakeAdapter: Adapter = {
  list(store: SessionStore): SessionEntry[] {
    const out: SessionEntry[] = [];
    for (const dir of store.readdir(store.root)) {
      for (const name of store.readdir(join(store.root, dir))) {
        const path = join(store.root, dir, name);
        const id = basename(name, ".jsonl");
        const st = store.stat(path);
        if (!name.endsWith(".jsonl") || !st?.isFile || !SESSION_ID_RE.test(id)) continue;
        const v = viewOf(store.readFile(path)?.toString("utf8") ?? "");
        const live = Date.now() - st.mtimeMs < 60_000 ? "live" : "idle";
        out.push({ path, header: { id, live, lastActivity: new Date(st.mtimeMs).toISOString(), ...v.session, ...headerFigures(v) } });
      }
    }
    return out;
  },
  find(store, id, manifest) {
    return this.list(store, manifest).find((e) => e.header.id === id) ?? null;
  },
  open: (_entry, manifest) => new FakeReader(manifest),
  readBlock(line: Buffer, block: Block) {
    let e: FakeEntry;
    try {
      e = JSON.parse(line.toString("utf8")) as FakeEntry;
    } catch {
      return null;
    }
    if (e.k === "user") return { text: e.text };
    if (e.k === "compact") return { text: e.summary };
    if (e.k === "result") return typeof e.output === "string" ? { text: e.output } : { json: e.output };
    const item = e.k === "reply" ? e.items[block.ref?.item ?? 0] : undefined;
    return item ? { text: item.text } : null;
  },
};
