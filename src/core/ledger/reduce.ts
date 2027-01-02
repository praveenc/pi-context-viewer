// The ledger: a session log and a manifest in, the session view out. Pure: the same log gives the same
// view, however its lines arrived.
import type { CompiledManifest } from "../manifest/index.js";
import type { Block, SessionView } from "../types.js";
import { makeBlocks, type Held, type PathBlocks } from "./blocks.js";
import { sessionCost } from "./cost.js";
import type { Entry } from "./entry.js";
import type { SessionLog } from "./log.js";
import { GAP, gapGroup, noGroups, readRequest, type Request } from "./requests.js";
import { rawTokens } from "./sizes.js";
import { readTree } from "./tree.js";
import { isBusyAfter, readTurns } from "./turns.js";
import { markWasted } from "./wasted.js";
import { ContextWalk } from "./window.js";

interface Reduced {
  view: SessionView;
  /** The last message leaves work for the agent (contract section 12). */
  busy: boolean;
}

const share = (part: number, whole: number | null): number | null => (whole ? (part / whole) * 100 : null);

const emptyView = (log: SessionLog): SessionView => ({
  session: { title: log.header?.id ?? "", model: "", provider: "", thinkingLevel: "off", workspace: log.header?.workspace ?? "" },
  window: { sizeTokens: null, sizeProvenance: null, usedTokens: 0, usedProvenance: "estimated", usageKnown: false, usagePercentage: null, waitingTokens: 0, epoch: 0, groups: noGroups() },
  blocks: [],
  turns: [],
  usage: [],
  wasted: { requests: 0, tokens: 0, provenance: null, share: null, cost: 0, costProvenance: "reported" },
  cost: null,
  branches: { other: 0 },
  diagnostics: {
    lines: log.lines, malformedLines: log.malformed, extraHeaders: log.extraHeaders, duplicateIds: log.replaced.length,
    missingParents: 0, unknownTypes: {}, missingFields: Object.fromEntries(log.missingFields),
    ...(log.header && !log.supported ? { unsupportedVersion: log.header.version } : {}),
  },
});

/** The model, provider and thinking level at the end of the path, and the title (contract section 12). */
function sessionMeta(log: SessionLog, path: readonly Entry[], blocks: PathBlocks["of"]): SessionView["session"] {
  const model = path.findLast((e) => e.kind === "model" || e.kind === "assistant");
  const made = path.flatMap((e) => blocks.get(e) ?? []);
  const title =
    [...log.entries.values()].findLast((e) => e.kind === "name")?.name ||
    made.find((h) => h.piece.event === "user")?.piece.title() ||
    made.find((h) => h.piece.event === "skill_body" && h.owner.kind === "user")?.piece.title() ||
    log.header!.id;
  return {
    title,
    model: model?.model ?? "",
    provider: model?.provider ?? "",
    thinkingLevel: path.findLast((e) => e.kind === "thinking")?.thinkingLevel ?? "off",
    workspace: log.header!.workspace,
  };
}

function toBlock(h: Held, walk: ContextWalk, last: Request | undefined, model: string, { failures, nextCalls, causes }: PathBlocks): Block {
  const spans = walk.spans(h);
  const held = last !== undefined && spans.at(-1)?.[1] === last.point.request;
  const next = walk.isNext(h);
  const state = held ? (next ? "in" : "leaving") : next ? "waiting" : "out";
  const tokens = state === "out" ? 0 : rawTokens(h, model) * (held ? last.scale : 1);
  const c = h.call?.piece.call;
  const target = c?.target() ?? "";
  const b: Block = {
    id: h.id,
    type: h.def.id,
    group: h.def.group,
    aspect: h.def.aspect,
    title: h.piece.title() || (c && target ? `${c.tool}: ${target}` : String(h.meta.tool ?? h.def.label)),
    chars: h.piece.chars,
    tokens,
    pctOfWindow: state === "out" ? 0 : held ? share(tokens, last.point.sizeTokens) : null,
    pctOfUsed: state === "out" ? 0 : held ? share(tokens, last.point.used) : null,
    provenance: { chars: "derived", tokens: "estimated" },
    state,
    spans,
    ref: { byteOffset: h.entry.offset, byteLength: h.entry.length, ...(h.piece.item === undefined ? {} : { item: h.piece.item }) },
    meta: h.meta,
  };
  if (h.status) b.status = h.status;
  if (h.turn !== undefined) b.turnIndex = h.turn;
  if (h.entry.timestamp !== undefined) b.timestamp = h.entry.timestamp;
  if (state === "leaving" || state === "out") b.reason = walk.reason(h);
  // Thinking can be absent from the last request before the edit, and a block can come back at once.
  if (h.editedOutAt !== undefined && spans.some(([, to]) => to === h.editedOutAt! - 1)) b.editedOutAt = h.editedOutAt;
  if (c && h.call) {
    b.call = { id: h.call.id, tool: c.tool, target };
    const failure = failures.get(h.call);
    const reason = failure?.reason?.();
    if (reason) b.call.reason = reason;
    if (failure?.exitWithOutput !== undefined) b.call.exitWithOutput = failure.exitWithOutput;
    const following = nextCalls.get(h);
    if (following) b.call.next = { id: following.id, same: following.piece.call!.digest === c.digest };
    const cause = causes.get(h.call);
    if (cause) b.call.cause = cause.cause;
    if (cause?.raceWith) b.call.raceWith = cause.raceWith.id;
  }
  if (h.nested) b.nested = h.nested;
  return b;
}

function gapBlock(r: Request, manifest: CompiledManifest): Block {
  const def = manifest.byId.get(GAP)!;
  return {
    id: GAP, type: def.id, group: gapGroup(r.point.promptRecorded), aspect: def.aspect, title: def.label,
    chars: 0, tokens: r.gap, pctOfWindow: share(r.gap, r.point.sizeTokens), pctOfUsed: share(r.gap, r.point.used),
    provenance: { chars: "derived", tokens: "estimated" }, state: "in", spans: [], meta: { promptRecorded: r.point.promptRecorded },
  };
}

/** `withBlocks: false` leaves the block list and the waiting tokens out: the session list needs neither. */
export function reduce(log: SessionLog, manifest: CompiledManifest, withBlocks = true): Reduced {
  const view = emptyView(log);
  if (!log.header || !log.supported) return { view, busy: false };
  const { path, missingParents, otherBranches } = readTree(log.entries);
  const made = makeBlocks(path, manifest);
  const walk = new ContextWalk(path, made.of, new Set(manifest.manifest.lastCopyOnly ?? []));

  const levels: string[] = [];
  let level = "off";
  for (const e of path) {
    if (e.kind === "thinking") level = e.thinkingLevel ?? level;
    levels.push(level);
  }
  const requests = walk.requests.map((s, i) => readRequest(s, i + 1, made.turns[s.at]!, levels[s.at]!, manifest));
  const last = requests.at(-1);

  view.session = sessionMeta(log, path, made.of);
  view.wasted = markWasted(requests, made);
  view.usage = requests.map((r) => r.point);
  view.turns = readTurns(path, made, requests);
  view.cost = sessionCost(log.entries.values(), log.replaced, new Set(path));
  view.branches.other = otherBranches;
  view.diagnostics.missingParents = missingParents;
  view.diagnostics.unknownTypes = log.unknownTypes();
  if (last) {
    const p = last.point;
    Object.assign(view.window, {
      sizeTokens: p.sizeTokens, sizeProvenance: p.sizeProvenance, usedTokens: p.used, usedProvenance: p.promptProvenance,
      usageKnown: p.promptTokens !== null, usagePercentage: last.percent, epoch: p.epoch, groups: { ...p.groups },
    });
  }
  if (withBlocks) {
    const model = last?.point.model ?? view.session.model;
    view.blocks = walk.ordered().map((h) => toBlock(h, walk, last, model, made));
    view.window.waitingTokens = view.blocks.reduce((n, b) => n + (b.state === "waiting" ? b.tokens : 0), 0);
    if (last && last.gap > 0) view.blocks.unshift(gapBlock(last, manifest));
  }
  const message = path.findLast((e) => e.message && e.kind !== "system");
  return { view, busy: message !== undefined && isBusyAfter(message) };
}
