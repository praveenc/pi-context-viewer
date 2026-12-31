// The tree of entries (contract section 2).
import type { Entry } from "./entry.js";

interface Tree {
  /** The active path, from its root to the last entry of the file. */
  path: Entry[];
  missingParents: number;
  /** Ends of other branches that hold a message. */
  otherBranches: number;
}

export function readTree(entries: ReadonlyMap<string, Entry>): Tree {
  let leaf: Entry | undefined;
  let missingParents = 0;
  const parents = new Set<string>();
  for (const e of entries.values()) {
    leaf = e;
    if (e.parent === null) continue;
    if (entries.has(e.parent)) parents.add(e.parent);
    else missingParents += 1;
  }
  const up = (e: Entry): Entry | undefined => (e.parent === null ? undefined : entries.get(e.parent));

  const active = new Set<Entry>();
  for (let e = leaf; e && !active.has(e); e = up(e)) active.add(e);

  // For each entry off the active path: is there a message on its own path, off the active path?
  const known = new Map<Entry, boolean>();
  const hasMessage = (from: Entry): boolean => {
    const walk = new Set<Entry>();
    let e: Entry | undefined = from;
    while (e && !active.has(e) && !known.has(e) && !walk.has(e)) {
      walk.add(e);
      e = up(e);
    }
    let found = e !== undefined && known.get(e) === true;
    if (e && walk.has(e)) {
      const loop = [...walk];
      found = loop.slice(loop.indexOf(e)).some((x) => x.message);
    }
    for (const x of [...walk].reverse()) {
      found ||= x.message;
      known.set(x, found);
    }
    return found;
  };
  let otherBranches = 0;
  for (const e of entries.values()) if (!active.has(e) && !parents.has(e.id) && hasMessage(e)) otherBranches += 1;
  return { path: [...active].reverse(), missingParents, otherBranches };
}
