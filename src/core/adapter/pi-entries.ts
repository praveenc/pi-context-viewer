// The lines of a pi session file in neutral terms. Only this file knows the field names of pi.
// Block types, sizes and texts: docs/ledger-contract.md sections 1, 3 and 4.
import { createHash } from "node:crypto";
import { basename } from "node:path/posix";
import { lazy, serverOf, toolMeta, type Decoded, type Entry, type EntryKind, type FileHeader, type Lazy, type Meta, type Piece, type Usage } from "../ledger/entry.js";
import { textFactsOf, wordNamesOf } from "../ledger/causes.js";
import { redactText } from "../redact/index.js";
import type { Cost, NestedCall } from "../types.js";
import type { RawContent } from "./adapter.js";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const optional = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const TITLE_MAX = 120;
const safe = (s: string): string => redactText(s).text;
/** The first line that is not blank. The whole text is redacted before the cut. */
function firstLine(s: string): string {
  return cut(linesOf(s)[0] ?? "");
}
const linesOf = (s: string): string[] => safe(s).split(/\r?\n/).filter((l) => l.trim());
const cut = (line: string): string => (line.length <= TITLE_MAX ? line : `${line.slice(0, TITLE_MAX - 1)}…`);

/** pi ends the text of a failed bash result with one of these lines. The lines before it are the output. */
const BASH_STATUS = /^Command (exited with code -?\d+$|timed out after |aborted$|terminated without an exit code$)/;
/** The exit code of a failed bash result with output. pi writes "(no output)" when there is none. */
function exitWithOutput(tool: unknown, s: string): number | undefined {
  if (tool !== "bash") return undefined;
  const lines = s.split(/\r?\n/).filter((l) => l.trim());
  const code = /^Command exited with code (-?\d+)$/.exec(lines.pop() ?? "")?.[1];
  const printed = lines.length > 1 || (lines.length === 1 && lines[0] !== "(no output)");
  return code !== undefined && printed ? Number(code) : undefined;
}
/** Why a call failed: the status line of bash, else the first line that is not blank. */
function failureOf(tool: unknown, s: string): string {
  const last = tool === "bash" ? linesOf(s).at(-1) : undefined;
  return last !== undefined && BASH_STATUS.test(last) ? cut(last) : firstLine(s);
}
const titleOf = (s: string): Lazy => lazy(() => firstLine(s));
const fixed = (s: string): Lazy => () => s;
const NO_TITLE = fixed("");

/** Reads pieces. With `keep`, each piece also gives its content. */
class Pieces {
  readonly list: Piece[] = [];
  constructor(private readonly keep: boolean) {}

  add(p: Omit<Piece, "meta" | "chars"> & { meta?: Meta; chars?: number }, content: () => RawContent, chars?: number): void {
    const piece: Piece = { meta: {}, chars: chars ?? 0, ...p };
    if (this.keep) piece.content = content;
    this.list.push(piece);
  }

  text(p: Omit<Piece, "meta" | "chars"> & { meta?: Meta }, t: string): void {
    this.add(p, () => ({ text: t }), t.length);
  }
}

const itemsOf = (content: unknown): unknown[] => (typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content : []);

const SKILL = /^<skill name="([^"]+)" location="([^"]+)">\n([\s\S]*?)\n<\/skill>(?:\n\n([\s\S]+))?$/;
const FILE = /^<file name="([^"]*)">[\s\S]*?<\/file>\n?/;

function userText(out: Pieces, k: number, t: string): void {
  const skill = SKILL.exec(t);
  let rest = t;
  if (skill) {
    rest = skill[4] ?? "";
    const name = safe(skill[1]!);
    out.text({ suffix: `${k}:skill`, event: "skill_body", item: k, meta: { skill: name }, title: fixed(name) }, t.slice(0, t.length - rest.length));
  } else {
    for (let i = 0; ; i++) {
      const m = FILE.exec(rest);
      if (!m) break;
      const path = safe(m[1]!);
      out.text({ suffix: `${k}:file:${i}`, event: "attached_file", item: k, meta: { path }, title: fixed(path) }, m[0]);
      rest = rest.slice(m[0].length);
    }
  }
  if (rest) out.text({ suffix: `${k}`, event: "user", item: k, title: titleOf(rest) }, rest);
}

/** The argument that says what a call works on. */
function targetOf(args: Obj): Lazy {
  const key = ["path", "file_path", "command", "query", "pattern", "url"].find((k) => typeof args[k] === "string");
  return key === undefined ? NO_TITLE : titleOf(args[key] as string);
}

/** The value of `make`, made on first use. */
function once<T>(make: () => T): () => T {
  let v: { value: T } | undefined;
  return () => (v ??= { value: make() }).value;
}
const pathOf = (args: Obj): { path?: string } => (typeof args.path === "string" ? { path: args.path } : {});
/** The string values of a JSON value, at any depth. Keys are not values. */
const stringsOf = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(stringsOf) : isObj(v) ? Object.values(v).flatMap(stringsOf) : []);

function skillOf(tool: string, args: Obj): string | undefined {
  const path = args.path === undefined ? args.file_path : args.path;
  return tool === "read" && typeof path === "string" && path.endsWith("/SKILL.md") ? safe(path.split("/").at(-2)!) : undefined;
}

/** JSON with the keys of each object in one order, so equal values give equal text. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join()}]`;
  return isObj(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join()}}` : JSON.stringify(v);
}
const digestOf = (tool: string, args: unknown): string => createHash("sha256").update(canonical([tool, args])).digest("base64");

function toolCall(out: Pieces, k: number, item: Obj): void {
  const tool = text(item.name);
  const args = item.arguments ?? {};
  const target = targetOf(obj(args));
  out.add(
    { suffix: `${k}`, event: "tool_call", item: k, title: NO_TITLE, meta: toolMeta(tool), call: { id: text(item.id), tool, target, digest: digestOf(tool, args), skill: skillOf(tool, obj(args)), ...pathOf(obj(args)), names: once(() => wordNamesOf(stringsOf(args))) } },
    () => ({ json: { name: tool, arguments: args } }),
    tool.length + JSON.stringify(args).length,
  );
}

function thinking(out: Pieces, k: number, item: Obj): void {
  const t = text(item.thinking);
  const p = { suffix: `${k}`, event: "assistant", kind: "reasoning", item: k };
  if (t.trim()) out.text({ ...p, title: titleOf(t) }, t);
  else if (item.redacted === true || text(item.thinkingSignature)) out.add({ ...p, meta: { opaque: true }, title: NO_TITLE }, () => ({ text: "" }), 0);
}

/** The pieces of a content array, for the kind of entry that holds it. */
function contentPieces(content: unknown, kind: EntryKind, keep: boolean): Piece[] {
  const out = new Pieces(keep);
  itemsOf(content).forEach((item, k) => {
    const type = isObj(item) ? item.type : undefined;
    const at = { suffix: `${k}`, item: k };
    if (isObj(item) && type === "text") {
      const t = text(item.text);
      if (!t) return;
      if (kind === "user") userText(out, k, t);
      else if (kind === "assistant") out.text({ ...at, event: "assistant", kind: "text", title: titleOf(t) }, t);
      else if (kind === "result") out.text({ ...at, event: "tool_result", title: NO_TITLE }, t);
      else out.text({ ...at, event: "extension_message", title: titleOf(t) }, t);
    } else if (isObj(item) && type === "image") {
      const { data, ...rest } = item;
      out.add({ ...at, event: "media", image: true, title: NO_TITLE }, () => ({ json: { ...rest, dataChars: text(data).length } }));
    } else if (isObj(item) && kind === "assistant" && type === "thinking") thinking(out, k, item);
    else if (isObj(item) && kind === "assistant" && type === "toolCall") toolCall(out, k, item);
    else out.add({ ...at, event: "unknown", title: fixed(`Unknown item: ${typeof type === "string" ? firstLine(type) : "no type"}`) }, () => ({ json: item }), JSON.stringify(item).length);
  });
  return out.list;
}

const PROMPT = new Set(["preamble", "rules", "docs", "addendum", "cwd", "model"]);
const GUIDE = new Set(["tools", "codemode", "mcp_servers"]);
const CONTEXT_FILE = /<project_instructions path="([^"]*)">\n[\s\S]*?\n<\/project_instructions>/g;

function section(out: Pieces, name: string, t: string): void {
  const slot = `s:${name}`;
  const p = { suffix: slot, slot, title: fixed(name) };
  if (name === "project_context") {
    let i = 0;
    const rest = t.replace(CONTEXT_FILE, (match, file: string) => {
      const path = safe(file);
      out.text({ suffix: `${slot}:${i++}`, slot, event: "context_file", meta: { section: name, path }, title: fixed(path) }, match);
      return "";
    });
    out.text({ ...p, event: "context_wrapper", meta: { section: name } }, rest);
  } else if (name === "skills") {
    out.text({ ...p, event: "skill_index", meta: { section: name, count: t.split("\n").filter((l) => l.trim() === "<skill>").length } }, t);
  } else out.text({ ...p, event: PROMPT.has(name) ? "system_section" : GUIDE.has(name) ? "tool_guide" : "extension_section", meta: { section: name } }, t);
}

/** What a system message declares, and the slots that it removes. */
function systemPieces(m: Obj, keep: boolean): Pick<Entry, "pieces" | "clear"> {
  const out = new Pieces(keep);
  const clear: string[] = [];
  const content = itemsOf(m.content).flatMap((i) => (isObj(i) && i.type === "text" ? [text(i.text)] : [])).join("\n");
  if (content) out.text({ suffix: "c", event: "system_content", title: titleOf(content) }, content);
  for (const [name, value] of Object.entries(obj(m.sections))) {
    if (value === null) clear.push(`s:${name}`);
    else if (typeof value === "string") section(out, name, value);
  }
  for (const t of Array.isArray(m.toolsRemoved) ? (m.toolsRemoved as unknown[]) : []) {
    const name = isObj(t) ? t.name : t;
    if (typeof name === "string") clear.push(`t:${name}`);
  }
  const added = new Map<string, Obj>();
  for (const t of Array.isArray(m.toolsAdded) ? (m.toolsAdded as unknown[]) : []) if (isObj(t) && typeof t.name === "string") added.set(t.name, t);
  for (const [name, tool] of added) {
    const slot = `t:${name}`;
    out.add({ suffix: slot, slot, event: "tool_spec", title: fixed(name) }, () => ({ json: tool }), JSON.stringify(tool).length);
  }
  return { pieces: out.list, clear };
}

/** The text that pi sends for a shell command of the user. */
function bashText(m: Obj): string {
  const output = text(m.output);
  let t = `Ran \`${text(m.command)}\`\n${output ? `\`\`\`\n${output}\n\`\`\`` : "(no output)"}`;
  if (m.cancelled === true) t += "\n\n(command cancelled)";
  else if (isNumber(m.exitCode) && m.exitCode !== 0) t += `\n\nCommand exited with code ${m.exitCode}`;
  if (m.truncated === true) {
    const path = text(m.fullOutputPath);
    const error = text(m.fullOutputError);
    t += `\n\n[Output truncated${path ? `. Full output: ${path}` : error ? `. Could not save the full output: ${error}` : ""}]`;
  }
  return t;
}

function usageOf(v: unknown): Usage | undefined {
  if (!isObj(v) || !Object.keys(v).length) return undefined; // an empty one says nothing, and 0 would look free
  const u: Usage = { input: count(v.input), output: count(v.output), cacheRead: count(v.cacheRead), cacheWrite: count(v.cacheWrite), hasTokens: false };
  u.hasTokens = u.input + u.output + u.cacheRead + u.cacheWrite + count(v.totalTokens) > 0;
  if (v.cacheEstimated === true) u.cacheEstimated = true;
  if (isNumber(v.contextPercent) && v.contextPercent > 0) u.percent = v.contextPercent;
  if (isObj(v.cost)) {
    const c = v.cost;
    const usd = (k: Exclude<keyof Cost, "provenance">): number => (isNumber(c[k]) ? c[k] : 0);
    u.cost = { input: usd("input"), output: usd("output"), cacheRead: usd("cacheRead"), cacheWrite: usd("cacheWrite"), total: usd("total"), provenance: c.totalFromProvider === true ? "reported" : "estimated" };
  }
  return u;
}

const NESTED: Record<string, NestedCall["status"]> = { ok: "ok", error: "failed", unfinished: "missing" };

function nestedOf(v: unknown): Entry["nested"] {
  if (!isObj(v)) return undefined;
  const calls = (Array.isArray(v.calls) ? (v.calls as unknown[]) : []).filter(isObj).map((c): NestedCall => {
    const name = text(c.name);
    const server = serverOf(name);
    const call: NestedCall = {
      name,
      status: NESTED[text(c.status)] ?? "missing",
      argumentsBytes: isNumber(c.argumentsBytes) ? c.argumentsBytes : c.arguments === undefined ? 0 : Buffer.byteLength(JSON.stringify(c.arguments)),
    };
    if (server !== undefined) call.server = server;
    if (isNumber(c.durationMs)) call.durationMs = c.durationMs;
    return call;
  });
  return { calls, ...(typeof v.complete === "boolean" ? { complete: v.complete } : {}) };
}

function summary(event: string, t: string, wrapper: number, title: string, keep: boolean): Piece[] {
  const out = new Pieces(keep);
  out.add({ suffix: "0", item: 0, event, title: fixed(title) }, () => ({ text: t }), t.length + wrapper);
  return out.list;
}

/** The fields of a `message` entry. */
function message(m: Obj, keep: boolean): Partial<Entry> & Pick<Entry, "kind"> {
  switch (m.role) {
    case "system":
      return { kind: "system", ...systemPieces(m, keep) };
    case "user":
      return { kind: "user", pieces: contentPieces(m.content, "user", keep) };
    case "assistant":
      return {
        kind: "assistant", pieces: contentPieces(m.content, "assistant", keep), usage: usageOf(m.usage), stop: optional(m.stopReason),
        provider: text(m.provider), model: text(m.model), api: text(m.api), thinkingLevel: optional(m.thinkingLevel),
      };
    case "toolResult": {
      const isError = m.isError === true;
      const pieces = contentPieces(m.content, "result", keep);
      const said = isError ? itemsOf(m.content).find((i): i is Obj => isObj(i) && i.type === "text" && text(i.text) !== "") : undefined;
      const exit = said && exitWithOutput(m.toolName, text(said.text));
      return {
        kind: "result", pieces, usage: usageOf(m.usage), callId: optional(m.toolCallId), tool: optional(m.toolName), isError,
        nested: nestedOf(m.nestedCalls), ...(said ? { reason: lazy(() => failureOf(m.toolName, text(said.text))), failFacts: textFactsOf(text(said.text)) } : {}), ...(exit === undefined ? {} : { exitWithOutput: exit }),
        ...(isNumber(m.durationMs) ? { durationMs: m.durationMs } : {}),
      };
    }
    case "bashExecution": {
      const out = new Pieces(keep);
      if (m.excludeFromContext !== true) out.text({ suffix: "0", item: 0, event: "user_bash", title: titleOf(text(m.command)) }, bashText(m));
      return { kind: "bash", pieces: out.list, bashFailed: m.cancelled === true || (isNumber(m.exitCode) && m.exitCode !== 0) };
    }
    case "custom":
    case "hookMessage":
      return { ...extension(m, keep), message: false };
    default:
      return { kind: "unknown", unknown: `message.${String(m.role)}` };
  }
}

function extension(m: Obj, keep: boolean): Pick<Entry, "kind" | "pieces" | "customType"> {
  const customType = text(m.customType);
  return { kind: "extension", customType, pieces: contentPieces(m.content, "extension", keep).map((p) => ({ ...p, meta: { ...p.meta, customType } })) };
}

/** The fields that depend on the type of the entry. */
function body(o: Obj, keep: boolean): Partial<Entry> & Pick<Entry, "kind"> {
  switch (o.type) {
    case "message":
      return { message: true, ...message(obj(o.message), keep) };
    case "custom_message":
      return extension(o, keep);
    case "compaction": {
      const system: Pick<Entry, "pieces" | "clear"> = isObj(o.systemMessage) ? systemPieces(o.systemMessage, keep) : { pieces: [] };
      const pieces = [...system.pieces, ...summary("compaction_summary", text(o.summary), 107, "Compaction summary", keep)];
      return { kind: "compaction", pieces, firstKept: optional(o.firstKeptEntryId), usage: usageOf(o.usage) };
    }
    case "branch_summary":
      return { kind: "branch", pieces: text(o.summary) ? summary("branch_summary", text(o.summary), 99, "Branch summary", keep) : [], usage: usageOf(o.usage) };
    case "context_edit": {
      const { replacement } = o;
      const make = (kind: EntryKind): Piece[] => contentPieces(obj(replacement).content, kind, keep);
      if (replacement !== null) make("assistant"); // content that cannot be read fails here, where its line is counted
      return { kind: "edit", edit: { target: text(o.targetId), make: replacement === null ? null : make } };
    }
    case "model_change":
      return { kind: "model", provider: text(o.provider), model: text(o.modelId) };
    case "thinking_level_change":
      return { kind: "thinking", thinkingLevel: optional(o.thinkingLevel) };
    case "session_info":
      return { kind: "name", name: cut(linesOf(text(o.name)).map((l) => l.trim()).join(" ")) };
    case "usage":
      return { kind: "usage", usage: usageOf(o.usage) };
    case "custom":
    case "label":
      return { kind: "silent" };
    default:
      return { kind: "unknown", unknown: String(o.type) };
  }
}

/** The file name of a path that can be from another system. */
const fileName = (p: string): string => basename(p.replaceAll("\\", "/"));

function headerOf(o: Obj, id: string): FileHeader {
  const h: FileHeader = { id, version: isNumber(o.version) ? o.version : 1, workspace: text(o.cwd) };
  if (typeof o.timestamp === "string") h.timestamp = o.timestamp;
  if (typeof o.parentSession === "string" && o.parentSession) h.parentSession = fileName(o.parentSession);
  return h;
}

/** One JSON object of a session file. With `keep`, its pieces also give their content. */
export function decode(o: Obj, offset: number, length: number, keep = false): Decoded {
  if (o.type === "session" && typeof o.id === "string") return { header: headerOf(o, o.id) };
  if (typeof o.id !== "string") return { noId: String(o.type) };
  const e: Entry = { id: o.id, parent: optional(o.parentId) ?? null, message: false, offset, length, pieces: [], ...body(o, keep) };
  if (typeof o.timestamp === "string") e.timestamp = o.timestamp;
  return { entry: e };
}
