// The cause of a failed call (contract section 10, D-50 to D-52). The adapter keeps only the facts that
// these rules need, made by the functions below.
import type { FailureCause } from "../types.js";
import type { Held } from "./blocks.js";
import type { Entry } from "./entry.js";

/** What the rules need from the text of a failed result. */
export interface TextFacts {
  /** The first line that is not empty, trimmed and cut. Only its start is tested. */
  first: string;
  dependency: boolean;
}

const FIRST_MAX = 200;
const DEPENDENCY = /ModuleNotFoundError|No module named |Cannot find module |ERR_MODULE_NOT_FOUND|Cannot find package |command not found/;

export function textFactsOf(text: string): TextFacts {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  return { first: (lines.find((l) => l !== "") ?? "").slice(0, FIRST_MAX), dependency: lines.some((l) => DEPENDENCY.test(l)) };
}

/** The text after the last `/`, once the `/` characters at the end are removed. */
export const nameOf = (path: string): string => path.replace(/\/+$/, "").split("/").at(-1)!;

const WORD_BREAK = /[ \t\n'"`;&|<>()=,]+/;

/** The names of the words of string values. */
export function wordNamesOf(strings: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const s of strings) for (const w of s.split(WORD_BREAK)) if (w) out.add(nameOf(w));
  return out;
}

const READ_LIKE = new Set(["read", "grep", "find", "ls"]);
const NOT_FOUND = /^(ENOENT|Path not found: )/;

export interface Cause {
  cause: FailureCause;
  /** The writer of a race. */
  raceWith?: Held;
}

/**
 * The cause of each failed call, by the call block. `siblings` are the calls of the reply of each call, in
 * order. `retries` are the calls of the reply of the next request, when it is in the same turn.
 */
export function causesOf(failures: ReadonlyMap<Held, Entry>, siblings: ReadonlyMap<Held, readonly Held[]>, retries: ReadonlyMap<Held, readonly Held[]>, resultOf: ReadonlyMap<Held, Entry>): Map<Held, Cause> {
  const out = new Map<Held, Cause>();
  for (const [h, result] of failures) {
    const c = h.piece.call!;
    const facts = result.failFacts;
    let cause: Cause = { cause: "other" };
    if (facts?.first.startsWith('Validation failed for tool "')) cause = { cause: "schema" };
    else if (facts && READ_LIKE.has(c.tool) && NOT_FOUND.test(facts.first) && c.path !== undefined && nameOf(c.path) !== "") {
      const name = nameOf(c.path);
      const ran = result.durationMs;
      const writer = siblings.get(h)?.find((s) => {
        if (s === h || !s.piece.call!.names().has(name)) return false;
        const took = resultOf.get(s)?.durationMs;
        return ran === undefined || took === undefined || ran < took;
      });
      const retried = retries.get(h)?.some((r) => r.piece.call!.tool === c.tool && r.piece.call!.digest === c.digest && r.status === "ok");
      if (writer && retried) cause = { cause: "race", raceWith: writer };
    }
    if (cause.cause === "other" && facts?.dependency) cause = { cause: "dependency" };
    else if (cause.cause === "other" && result.exitWithOutput !== undefined) cause = { cause: "exit-output" };
    out.set(h, cause);
  }
  return out;
}
