// What the ledger reads: session entries in neutral terms. An adapter makes them from the lines of a file.
import type { RawContent } from "../adapter/adapter.js";
import type { Cost, NestedCall } from "../types.js";
import type { TextFacts } from "./causes.js";

/** A text that is redacted on first use. The source text is dropped after that. */
export type Lazy = () => string;

export function lazy(make: () => string): Lazy {
  let todo: (() => string) | null = make;
  let value = "";
  return () => {
    if (todo) {
      value = todo();
      todo = null;
    }
    return value;
  };
}

export type Meta = Record<string, string | number | boolean>;

/** One part of an entry that can be a block. */
export interface Piece {
  /** The block id without the entry id. */
  suffix: string;
  /** The manifest event, and the `kind` field of an assistant event. */
  event: string;
  kind?: string;
  chars: number;
  image?: boolean;
  meta: Meta;
  /** The index in the content array. */
  item?: number;
  title: Lazy;
  /** The prompt section or tool that this piece declares. A later piece of the same slot replaces it. */
  slot?: string;
  /** A tool call. */
  call?: {
    id: string;
    tool: string;
    target: Lazy;
    /** Equal for two calls with the same tool and equal arguments. It holds no content. */
    digest: string;
    /** The `path` argument, when it is a string. */
    path?: string;
    /** The names of the words in the string values of the arguments (contract section 10). Made on first use. */
    names: () => ReadonlySet<string>;
    /** The skill that a call reads. */
    skill?: string;
  };
  /** Only when the adapter decodes a line to read its content. */
  content?: () => RawContent;
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  /** The provider guessed `cacheRead`. */
  cacheEstimated?: boolean;
  cacheWrite: number;
  hasTokens: boolean;
  percent?: number;
  cost?: Cost;
}

export type EntryKind =
  | "system" | "user" | "assistant" | "result" | "bash" | "extension" | "compaction" | "branch"
  | "edit" | "model" | "thinking" | "name" | "usage" | "silent" | "unknown";

export interface Entry {
  id: string;
  parent: string | null;
  kind: EntryKind;
  /** A `message` entry. A message that is read as an extension message is not one. */
  message: boolean;
  offset: number;
  length: number;
  timestamp?: string;
  pieces: Piece[];
  /** The key in `diagnostics.unknownTypes`. */
  unknown?: string;
  usage?: Usage;
  provider?: string;
  model?: string;
  api?: string;
  stop?: string;
  thinkingLevel?: string;
  /** Tool result. */
  callId?: string;
  tool?: string;
  isError?: boolean;
  reason?: Lazy;
  exitWithOutput?: number;
  /** What the rules of the failure cause need from the text of a failed result. */
  failFacts?: TextFacts;
  durationMs?: number;
  nested?: { calls: NestedCall[]; complete?: boolean };
  /** User shell command. */
  bashFailed?: boolean;
  customType?: string;
  /** Compaction: the first entry that it keeps. */
  firstKept?: string;
  /** Slots that a system message removes. */
  clear?: string[];
  /** `make` is null when the edit leaves the target out. Else it gives the new pieces for a kind of target. */
  edit?: { target: string; make: ((kind: EntryKind) => Piece[]) | null };
  name?: string;
}

export interface FileHeader {
  id: string;
  version: number;
  timestamp?: string;
  workspace: string;
  parentSession?: string;
}

/** What one JSON object of the file is. */
export type Decoded = { header: FileHeader } | { entry: Entry } | { noId: string };

export const isFailed = (e: Entry): boolean => e.kind === "assistant" && (e.stop === "error" || e.stop === "aborted");
export const isRequest = (e: Entry): boolean => e.kind === "assistant" && !isFailed(e);

/** The server in a tool name like `mcp__<server>__<tool>`. */
export const serverOf = (tool: string): string | undefined => /^mcp__(.+?)__(.+)$/.exec(tool)?.[1];
export function toolMeta(tool: string): Meta {
  const server = serverOf(tool);
  return server === undefined ? { tool } : { tool, server };
}
