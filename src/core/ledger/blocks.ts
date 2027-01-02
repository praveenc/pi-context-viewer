// Every block that the active path makes, with its status and turn (contract sections 4 and 10).
import { matchType, type CompiledManifest } from "../manifest/index.js";
import type { Block, BlockTypeDef } from "../types.js";
import { causesOf, type Cause } from "./causes.js";
import { isFailed, isRequest, toolMeta, type Entry, type EntryKind, type Meta, type Piece } from "./entry.js";

/** A block and the requests that held it. */
export interface Held {
  id: string;
  piece: Piece;
  /** The entry that made the block. */
  entry: Entry;
  /** The entry that the block stands for: the target of an edit, else `entry`. */
  owner: Entry;
  def: BlockTypeDef;
  meta: Meta;
  /** Set for thinking: only the model that wrote it gets it back. Else "". */
  author: string;
  turn?: number;
  status?: Block["status"];
  /** The call block of a call or of its result. */
  call?: Held;
  nested?: Block["nested"];
  /** The first request of the open range, or 0 when the block is not in the window. */
  since: number;
  ranges: [number, number][];
  /** The first request without the block after an edit took it out. */
  editedOutAt?: number;
}

export interface PathBlocks {
  /** The blocks of each entry. Those of an edit are its replacement blocks. */
  of: Map<Entry, Held[]>;
  /** The turn of each entry of the path, by position. */
  turns: number[];
  /** The results of failed calls, by the call block, for the reason. */
  failures: Map<Held, Entry>;
  /** The first tool call after the result of a failed call, in the turn of that result. By the call block. */
  nextCalls: Map<Held, Held>;
  /** The cause of each failed call, by the call block. */
  causes: Map<Held, Cause>;
  /** The call blocks of the original reply of each request, in order. */
  callsOf: Map<Entry, Held[]>;
}

const REPLACEABLE: readonly EntryKind[] = ["user", "assistant", "result", "extension"];
export const isReplaceable = (e: Entry): boolean => REPLACEABLE.includes(e.kind);

export const authorOf = (e: Entry): string => JSON.stringify([e.provider, e.api, e.model]);

export function makeBlocks(path: readonly Entry[], manifest: CompiledManifest): PathBlocks {
  const of = new Map<Entry, Held[]>();
  const turns: number[] = [];
  const at = new Map<string, number>();
  let turn = 0;
  let lastSpeaker = -1; // the last user or assistant entry
  path.forEach((e, i) => {
    if (e.kind === "user") turn += 1;
    turns.push(turn);
    at.set(e.id, i);
    if (e.kind === "user" || e.kind === "assistant") lastSpeaker = i;
  });
  const fallback = manifest.byId.get("unknown")!;

  const make = (entry: Entry, owner: Entry, piece: Piece, more: Partial<Held> = {}): Held => {
    const meta = more.meta ?? { ...piece.meta };
    const event = more.meta?.skill !== undefined && piece.event === "tool_result" ? "skill_body" : piece.event;
    const def = matchType(manifest, { ...meta, event, kind: piece.kind }) ?? fallback;
    const h: Held = { id: `${entry.id}:${piece.suffix}`, piece, entry, owner, def, author: piece.kind === "reasoning" ? authorOf(owner) : "", since: 0, ranges: [], ...more, meta };
    if (piece.slot === undefined && piece.event !== "system_content") h.turn = turns[at.get(owner.id)!];
    if (owner.kind === "bash") h.status = owner.bashFailed ? "failed" : "ok";
    return h;
  };

  // A provider can use a call id again. A result belongs to the last call with its id before it, and
  // the first such result decides the status of the call.
  const calls = new Map<string, Held>(); // the last call of each id so far
  const callOf = new Map<Entry, Held>(); // by result
  const resultOf = new Map<Held, Entry>(); // by call
  const callsIn = new Map<Entry, Map<string, Held>>(); // by reply
  for (const e of path) {
    if (isFailed(e) || e.kind === "result" || e.kind === "edit") {
      if (e.kind !== "result" || e.callId === undefined) continue;
      const call = calls.get(e.callId);
      if (call) {
        callOf.set(e, call);
        if (!resultOf.has(call)) resultOf.set(call, e);
      }
      continue;
    }
    const own = e.pieces.map((p) => make(e, e, p));
    for (const h of own) {
      const c = h.piece.call;
      if (!c) continue;
      h.call = h;
      calls.set(c.id, h);
      if (!callsIn.has(e)) callsIn.set(e, new Map());
      callsIn.get(e)!.set(c.id, h);
    }
    of.set(e, own);
  }

  const failures: PathBlocks["failures"] = new Map();
  const statusOf = (reply: Entry, call: Held): Block["status"] => {
    const result = resultOf.get(call);
    if (result) return result.isError ? "failed" : "ok";
    return at.get(reply.id)! < lastSpeaker ? "missing" : "pending";
  };
  for (const reply of callsIn.keys()) {
    for (const h of of.get(reply)!) {
      if (!h.piece.call) continue;
      h.status = statusOf(reply, h);
      if (h.status === "failed") failures.set(h, resultOf.get(h)!);
    }
  }

  const nextCalls: PathBlocks["nextCalls"] = new Map();
  const after: (Held | undefined)[] = []; // by position: the first call of the entries after it
  let first: Held | undefined;
  for (let i = path.length - 1; i >= 0; i--) {
    after[i] = first;
    if (callsIn.has(path[i]!)) first = of.get(path[i]!)!.find((h) => h.piece.call);
  }
  for (const [h, result] of failures) {
    const i = at.get(result.id)!;
    const next = after[i];
    if (next && next.turn === turns[i]) nextCalls.set(h, next);
  }

  // The calls of each request, and the next request in the same turn, for the rules of the failure cause.
  const callsOf = new Map<Entry, Held[]>();
  const replies = path.filter(isRequest);
  for (const r of replies) callsOf.set(r, (of.get(r) ?? []).filter((h) => h.piece.call));
  const siblings = new Map<Held, Held[]>();
  const retries = new Map<Held, Held[]>();
  replies.forEach((r, i) => {
    const next = replies[i + 1];
    const later = next && turns[at.get(next.id)!] === turns[at.get(r.id)!] ? callsOf.get(next)! : [];
    for (const h of callsOf.get(r)!) {
      siblings.set(h, callsOf.get(r)!);
      retries.set(h, later);
    }
  });
  const causes = causesOf(failures, siblings, retries, resultOf);

  const fromResult = (entry: Entry, owner: Entry, pieces: readonly Piece[]): Held[] => {
    const call = callOf.get(owner);
    const c = call?.piece.call;
    const status = call ? call.status : owner.isError ? "failed" : "ok";
    const tool = c?.tool ?? owner.tool;
    const skill = owner.isError ? undefined : c?.skill;
    return pieces.map((p) => {
      const meta: Meta = { ...p.meta, ...(tool === undefined ? {} : toolMeta(tool)) };
      if (skill !== undefined && p.event === "tool_result") meta.skill = skill;
      return make(entry, owner, p, { meta, status, call });
    });
  };
  for (const e of path) {
    if (e.kind === "result") {
      const own = fromResult(e, e, e.pieces);
      of.set(e, own);
      const carrier = own[0] ?? callOf.get(e);
      if (e.nested && carrier && !carrier.nested) {
        carrier.nested = e.nested.calls;
        if (e.nested.complete !== undefined) carrier.meta.nestedComplete = e.nested.complete;
      }
    } else if (e.edit?.make) {
      const i = at.get(e.edit.target);
      const owner = i === undefined ? undefined : path[i]!;
      if (!owner || !isReplaceable(owner) || isFailed(owner)) continue;
      const pieces = e.edit.make(owner.kind);
      if (owner.kind === "result") of.set(e, fromResult(e, owner, pieces));
      else {
        of.set(e, pieces.map((p) => {
          const h = make(e, owner, owner.customType === undefined ? p : { ...p, meta: { ...p.meta, customType: owner.customType } });
          if (p.call) {
            h.call = callsIn.get(owner)?.get(p.call.id) ?? h;
            h.status = statusOf(owner, h.call);
          }
          return h;
        }));
      }
    }
  }
  return { of, turns, failures, nextCalls, causes, callsOf };
}
