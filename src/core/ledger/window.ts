// The context at each point of the active path (contract section 5). One walk keeps the set of blocks
// that pi would send now, and each block keeps the ranges of requests that held it.
import type { Block, BlockTypeDef } from "../types.js";
import { authorOf, isReplaceable, type Held, type PathBlocks } from "./blocks.js";
import { isFailed, isRequest, type Entry } from "./entry.js";
import { Tally } from "./sizes.js";

/** The state just before a reply: what its request held. */
export interface RequestState {
  entry: Entry;
  /** Position on the path. */
  at: number;
  epoch: number;
  /** False when no system message is in force, so the file does not hold the prompt. */
  promptRecorded: boolean;
  /** Estimated tokens per type, before scaling. */
  raw: Map<BlockTypeDef, number>;
}

const isPrompt = (h: Held): boolean => h.piece.slot !== undefined || h.piece.event === "system_content";

export class ContextWalk {
  readonly requests: RequestState[] = [];
  /** Position of the last compaction, or -1. */
  private compactedAt = -1;
  /** Position of the first entry that it keeps. */
  private keptFrom = 0;
  private epoch = 0;
  /** True while a compaction adds the entries that it keeps again. */
  private replaying = false;
  private readonly tally = new Tally();
  private readonly pos = new Map<string, number>();
  /** The entries in the range so far, and their blocks in the window. */
  private shown = new Map<Entry, Held[]>();
  /** The last edit in the range, by target id. */
  private edits = new Map<string, Entry>();
  /** The prompt state: the blocks of each section and tool, and the `content` blocks. */
  private slots = new Map<string, Held[]>();
  private prompt = new Set<Held>();
  /** Entries in the range by custom type, for the types of which only the last copy counts. */
  private copies = new Map<string, Entry[]>();
  private lastCopy = new Map<string, Entry | undefined>();
  /** The request ranges of each author of thinking. */
  private readonly runs = new Map<string, [number, number][]>();

  constructor(
    private readonly path: readonly Entry[],
    private readonly blocks: PathBlocks["of"],
    private readonly lastCopyOnly: ReadonlySet<string>,
  ) {
    path.forEach((e, i) => this.pos.set(e.id, i));
    path.forEach((e, i) => {
      if (isRequest(e)) this.request(e, i);
      if (e.kind === "compaction") this.compact(e, i);
      else this.include(e);
    });
  }

  private request(entry: Entry, at: number): void {
    const author = authorOf(entry);
    this.requests.push({ entry, at, epoch: this.epoch, promptRecorded: this.prompt.size > 0, raw: this.tally.read(author, entry.model ?? "") });
    const r = this.requests.length;
    let runs = this.runs.get(author);
    if (!runs) this.runs.set(author, (runs = []));
    const last = runs.at(-1);
    if (last?.[1] === r - 1) last[1] = r;
    else runs.push([r, r]);
  }

  private compact(c: Entry, at: number): void {
    for (const held of this.shown.values()) for (const h of held) this.leave(h);
    this.tally.clear();
    this.shown = new Map();
    this.edits = new Map();
    this.slots = new Map();
    this.prompt = new Set();
    this.copies = new Map();
    this.lastCopy = new Map();
    const kept = c.firstKept === undefined ? undefined : this.pos.get(c.firstKept);
    this.compactedAt = at;
    this.keptFrom = kept !== undefined && kept < at ? kept : at;
    this.epoch += 1;
    this.include(c);
    this.replaying = true;
    for (const e of this.path.slice(this.keptFrom, at)) if (e.kind !== "system" && e.kind !== "compaction") this.include(e);
    this.replaying = false;
  }

  /** Add an entry to the range. */
  private include(e: Entry): void {
    if (isFailed(e)) return;
    this.shown.set(e, []);
    const changed = new Set<Entry>([e]);
    if (e.edit) {
      this.edits.set(e.edit.target, e);
      const i = this.pos.get(e.edit.target);
      const target = i === undefined ? undefined : this.path[i]!;
      if (target && this.shown.has(target)) {
        changed.add(target);
        this.pickCopy(target, changed);
      }
    }
    if (e.kind === "system" || e.kind === "compaction") this.replay(e, changed);
    if (e.customType !== undefined && this.lastCopyOnly.has(e.customType)) {
      const list = this.copies.get(e.customType);
      if (list) list.push(e);
      else this.copies.set(e.customType, [e]);
      this.pickCopy(e, changed);
    }
    for (const x of changed) this.refresh(x);
  }

  private replay(e: Entry, changed: Set<Entry>): void {
    const drop = (slot: string): void => {
      for (const h of this.slots.get(slot) ?? []) {
        this.prompt.delete(h);
        changed.add(h.entry);
      }
      this.slots.delete(slot);
    };
    for (const slot of e.clear ?? []) drop(slot);
    const fresh = new Map<string, Held[]>();
    for (const h of this.blocks.get(e) ?? []) {
      if (!isPrompt(h)) continue;
      const slot = h.piece.slot;
      if (slot !== undefined) fresh.set(slot, [...(fresh.get(slot) ?? []), h]);
      else this.prompt.add(h);
    }
    for (const [slot, held] of fresh) {
      drop(slot);
      this.slots.set(slot, held);
      for (const h of held) this.prompt.add(h);
    }
  }

  /** Find the copy that counts for the custom type of `e`. */
  private pickCopy(e: Entry, changed: Set<Entry>): void {
    const type = e.customType;
    const list = type === undefined ? undefined : this.copies.get(type);
    if (type === undefined || !list) return;
    const before = this.lastCopy.get(type);
    const now = list.findLast((x) => this.edits.get(x.id)?.edit?.make !== null);
    this.lastCopy.set(type, now);
    for (const x of [before, now]) if (x) changed.add(x);
  }

  /** The edit that decides the blocks of `e`, when there is one that pi applies. */
  private editOf(e: Entry): Entry | undefined {
    const edit = this.edits.get(e.id);
    return edit && (edit.edit!.make === null || isReplaceable(e)) ? edit : undefined;
  }

  private wanted(e: Entry): Held[] {
    if (e.kind === "edit") return [];
    const edit = this.editOf(e);
    if (edit?.edit?.make === null) return [];
    if (e.customType !== undefined && this.copies.has(e.customType) && this.lastCopy.get(e.customType) !== e) return [];
    return (this.blocks.get(edit ?? e) ?? []).filter((h) => !isPrompt(h) || this.prompt.has(h));
  }

  private refresh(e: Entry): void {
    const before = this.shown.get(e);
    if (!before) return;
    const now = this.wanted(e);
    if (!before.length && !now.length) return;
    const keep = new Set(now);
    const edit = this.editOf(e);
    for (const h of before) {
      if (keep.has(h)) continue;
      // Only a block that a request held counts. A compaction adds old edits again: they have their request already.
      if (!this.replaying && edit && edit !== h.entry && h.since <= this.requests.length) h.editedOutAt = this.requests.length + 1;
      this.leave(h);
    }
    for (const h of now) if (h.since === 0) this.enter(h);
    this.shown.set(e, now);
  }

  private enter(h: Held): void {
    const next = this.requests.length + 1;
    h.since = h.ranges.at(-1)?.[1] === next - 1 ? h.ranges.pop()![0] : next;
    this.tally.add(h);
  }

  private leave(h: Held): void {
    if (h.since <= this.requests.length) h.ranges.push([h.since, this.requests.length]);
    h.since = 0;
    this.tally.remove(h);
  }

  /** The requests that held a block. */
  spans(h: Held): [number, number][] {
    const last = this.requests.length;
    const ranges: [number, number][] = h.since > 0 && h.since <= last ? [...h.ranges, [h.since, last]] : [...h.ranges];
    if (h.author === "") return ranges;
    // Both lists ascend, so one walk finds the overlaps.
    const runs = this.runs.get(h.author) ?? [];
    const out: [number, number][] = [];
    for (let i = 0, j = 0; i < ranges.length && j < runs.length; ) {
      const from = Math.max(ranges[i]![0], runs[j]![0]);
      const to = Math.min(ranges[i]![1], runs[j]![1]);
      if (from <= to) out.push([from, to]);
      if (ranges[i]![1] < runs[j]![1]) i += 1;
      else j += 1;
    }
    return out;
  }

  /** Is the block in the next request? The model is that of the last request. */
  isNext(h: Held): boolean {
    const last = this.requests.at(-1);
    return h.since > 0 && (h.author === "" || !last || h.author === authorOf(last.entry));
  }

  /** Why a block is not in the next request (contract section 9). */
  reason(h: Held): Block["reason"] {
    const c = this.compactedAt;
    const at = this.pos.get(h.entry.id)!;
    const lost = (i: number): boolean => i < this.keptFrom;
    if (c >= 0 && (lost(at) || lost(this.pos.get(h.owner.id)!) || (at < c && (isPrompt(h) || h.entry.kind === "compaction")))) return "compaction";
    const edit = this.editOf(h.owner);
    if (edit && edit !== h.entry) return "edit";
    return h.since > 0 ? "model" : "replaced";
  }

  /** The blocks in window order: the prompt, then the path with the last summary before what it keeps. */
  ordered(): Held[] {
    const summary = this.compactedAt >= 0 ? this.path[this.compactedAt]! : undefined;
    const order = summary ? [...this.path.slice(0, this.keptFrom), summary, ...this.path.slice(this.keptFrom).filter((e) => e !== summary)] : this.path;
    const all = order.flatMap((e) => this.blocks.get(e) ?? []);
    return [...all.filter(isPrompt), ...all.filter((h) => !isPrompt(h))];
  }
}
