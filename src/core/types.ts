// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Core types, shared by every layer. This file holds types and the list of harness parts only.

export type Provenance = "reported" | "derived" | "estimated";

export type GroupId = "always-on" | "on-demand" | "conversation" | "tool-io" | "other";

/** Block type id from the manifest, for example "tool.result". */
type BlockTypeId = string;

/**
 * The parts of the agent harness that put tokens in the window. This list is the only place that
 * spells the names: other modules take them from here, so a rename is one edit.
 */
export const ASPECTS = [
  "System prompt",
  "Tool schemas",
  "Skills",
  "Context files",
  "Files",
  "Conversation",
  "Tool calls",
  "Tool output",
  "Extensions",
  "Other",
] as const;

export type Aspect = (typeof ASPECTS)[number];

type BlockStatus = "ok" | "failed" | "missing" | "pending";

type BlockState = "in" | "leaving" | "waiting" | "out";

type MetaValue = string | number | boolean;

/** The tool call a block belongs to. The call block and its result block carry the same values. */
interface CallInfo {
  /** The shared id of a call and its result: the block id of the call. */
  id: string;
  tool: string;
  /** The main argument: a path, a command, a query. Redacted. */
  target: string;
  /** Why the call failed. Redacted. */
  reason?: string;
  /** The exit code of a failed bash call that printed something. Its output can still be useful. */
  exitWithOutput?: number;
  /** Only on the block of a failed call: the first tool call after its result in the turn. `same` when tool and arguments are equal. */
  next?: { id: string; same: boolean };
  /** Only for a failed call: what kind of failure it is (contract section 10). A hint, not a status. */
  cause?: FailureCause;
  /** Only for the cause `race`: the block id of the call in the same reply that wrote the file. */
  raceWith?: string;
}

export type FailureCause = "race" | "schema" | "dependency" | "exit-output" | "other";

export interface NestedCall {
  name: string;
  server?: string;
  status: "ok" | "failed" | "missing";
  argumentsBytes: number;
  durationMs?: number;
}

/** Where the content of a block is in the session file: one line, and one item when a line holds several. */
interface ContentRef {
  byteOffset: number;
  byteLength: number;
  item?: number;
}

export interface Block {
  id: string;
  type: BlockTypeId;
  group: GroupId;
  aspect: Aspect;
  /** Redacted. */
  title: string;
  chars: number;
  tokens: number;
  /** Null when the window size is not known, and for a waiting block. Always 0 for a block that is out. */
  pctOfWindow: number | null;
  /** Null for a waiting block, and when nothing is used. Always 0 for a block that is out. */
  pctOfUsed: number | null;
  provenance: { chars: Provenance; tokens: Provenance };
  status?: BlockStatus;
  turnIndex?: number;
  timestamp?: string;
  /**
   * Where the block is (contract section 9). "in": in the last request and the next one. "leaving": in
   * the last request only. "waiting": in the next request only. "out": in neither.
   */
  state: BlockState;
  /** The requests that held the block: closed ranges, ascending. */
  spans: [number, number][];
  /** Why a leaving or out block is not in the next request. */
  reason?: "compaction" | "edit" | "replaced" | "model";
  /** The first request without the block after an edit took it out. It stays when a later compaction gives the reason. */
  editedOutAt?: number;
  ref?: ContentRef;
  call?: CallInfo;
  /** Tools that a script called inside this tool result (code mode). They take no tokens in the window. */
  nested?: NestedCall[];
  meta: Record<string, MetaValue>;
}

/** Tokens per group. */
type GroupTokens = Record<GroupId, number>;

/** Whether the provider reported a cost, or pi worked it out from list prices. */
export type CostProvenance = "reported" | "estimated";

/** US dollars. */
export interface Cost {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
  /** It is about the total, not about its parts. */
  provenance: CostProvenance;
}

/** US dollars over every branch of the file. A part is null when a cost is not recorded and no other entry in it has tokens. */
interface SessionCost {
  activePath: number | null;
  otherBranches: number | null;
  /** Usage outside assistant replies: tool results, summaries and usage entries. */
  extra: number | null;
  total: number | null;
  /** Null for a sum that is null. */
  provenance: Record<"activePath" | "otherBranches" | "extra" | "total", CostProvenance | null>;
  /** Some usage has no recorded cost, so the total is too low. */
  partial: boolean;
}

/** The window of the last request. */
interface WindowState {
  /** Null when the session file does not say and no manifest names it. */
  sizeTokens: number | null;
  sizeProvenance: Provenance | null;
  usedTokens: number;
  usedProvenance: Provenance;
  /** False before the first request, and when the last request has no recorded total. */
  usageKnown: boolean;
  usagePercentage: number | null;
  /** Estimated tokens of the blocks that wait for the next request. Not in `usedTokens`. */
  waitingTokens: number;
  /** Rises each time a compaction rebuilds the window. */
  epoch: number;
  /** Tokens per group: the sum of the blocks of the last request. */
  groups: GroupTokens;
}

/** One model request. */
interface UsagePoint {
  /** Session-wide request number, from 1. */
  request: number;
  entryId: string;
  timestamp?: string;
  turnIndex: number;
  provider: string;
  model: string;
  thinkingLevel: string;
  epoch: number;
  /** Input plus cache read plus cache write. Null when the provider returned no usage. */
  promptTokens: number | null;
  promptProvenance: Provenance;
  /** This and the cache counts are null when the reply has no `usage`. */
  outputTokens: number | null;
  cacheRead: number | null;
  /** `estimated` when the provider guessed how much came from the cache. */
  cacheReadProvenance: "reported" | "estimated";
  cacheWrite: number | null;
  sizeTokens: number | null;
  sizeProvenance: Provenance | null;
  /** Tokens of the blocks of this request, the gap included. */
  used: number;
  cost: Cost | null;
  groups: GroupTokens;
  /** Tokens per block type at this request. A type with no tokens is absent. */
  byType: Record<BlockTypeId, number>;
  /** False when the file has no system prompt and no tools at this request. They are then a part of the gap. */
  promptRecorded: boolean;
  /** True when the calls of this reply only repeat calls that failed in the request before (contract section 6). */
  wasted?: true;
}

/** The sum of the wasted requests. */
export interface WastedSummary {
  requests: number;
  tokens: number;
  provenance: Provenance | null;
  /** Percent of the `used` tokens of all requests. Null when they are 0. */
  share: number | null;
  cost: number | null;
  costProvenance: CostProvenance | null;
}

interface ToolCounts {
  total: number;
  ok: number;
  failed: number;
  missing: number;
  pending: number;
}

interface TurnSummary {
  index: number;
  /** The first line of the prompt that opened the turn. Redacted. */
  prompt: string;
  startedAt?: string;
  endedAt?: string;
  stopReason?: string;
  /** False while the agent works on the turn. */
  ended: boolean;
  requests: number;
  /** Replies that ended with an error or an abort. */
  failedAttempts: number;
  /** Tool calls made by code mode scripts. */
  nestedCalls: number;
  model?: string;
  thinkingLevel?: string;
  cost: Cost | null;
  contextPct: number | null;
  tools: ToolCounts;
}

interface Diagnostics {
  lines: number;
  malformedLines: number;
  extraHeaders: number;
  duplicateIds: number;
  missingParents: number;
  unknownTypes: Record<string, number>;
  missingFields: Record<string, number>;
  unsupportedVersion?: number;
}

export type LiveState = "live" | "recent" | "idle";

export interface SessionHeader {
  id: string;
  /** Redacted. */
  title: string;
  model: string;
  provider: string;
  thinkingLevel: string;
  workspace: string;
  live: LiveState;
  lastActivity: string;
  createdAt?: string;
  contextTokens: number | null;
  contextPct: number | null;
  cost: SessionCost | null;
  /** The file name of the session that this one was forked or cloned from. */
  parentSession?: string;
  /** The id of the session whose folder holds this one. */
  childOf?: string;
}

/** The header fields that lines of the session file set. They can change while the session is open. */
type HeaderMeta = Pick<SessionHeader, "title" | "model" | "provider" | "thinkingLevel" | "workspace">;

/** What the lines of a session add up to. Turns are in index order and usage points in request order. */
export interface SessionView {
  session: HeaderMeta;
  window: WindowState;
  /** In window order. */
  blocks: Block[];
  turns: TurnSummary[];
  usage: UsagePoint[];
  wasted: WastedSummary;
  cost: SessionCost | null;
  /** Branches that the page does not show. */
  branches: { other: number };
  diagnostics: Diagnostics;
}

export interface Snapshot extends Omit<SessionView, "session"> {
  session: SessionHeader;
  seq: number;
}

/** What changed since the previous event. An absent field did not change. */
export interface Delta {
  seq: number;
  added: Block[];
  /** Whole blocks. */
  updated: Block[];
  removed: string[];
  session?: HeaderMeta;
  window?: WindowState;
  turns?: TurnSummary[];
  usage?: UsagePoint[];
  wasted?: WastedSummary;
  cost?: SessionCost | null;
  branches?: { other: number };
  diagnostics?: Diagnostics;
}

// ---------- manifest ----------

export interface ManifestMatch {
  /** Event kind from the adapter, for example "tool_result" (listed in manifest/builtin.ts). */
  event: string;
  /** Flat fields of the event; every entry must equal. */
  where?: Record<string, MetaValue>;
}

export interface BlockTypeDef {
  id: BlockTypeId;
  group: GroupId;
  /** The harness part that the UI counts this type in. */
  aspect: Aspect;
  label: string;
  icon: string;
  color: string;
  match?: ManifestMatch | ManifestMatch[];
  description?: string;
}

export interface Manifest {
  schema: 1;
  version?: string;
  types: BlockTypeDef[];
  /** Window size in tokens by "<provider>/<model>" or "<model>". The session file does not hold it. */
  windowSizes?: Record<string, number>;
  /** Extension message types of which only the last copy reaches the model. */
  lastCopyOnly?: string[];
}

/** The response of a block content read. */
export interface BlockContent {
  id: string;
  type: string;
  title: string;
  contentType: "json" | "markdown" | "text";
  content: string;
  redacted: boolean;
  findings: { kind: string; length: number }[];
  revealed: boolean;
  chars: number;
  note?: string;
}
