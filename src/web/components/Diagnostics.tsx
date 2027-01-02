// What the reader of the session file could not use. Hidden when every count is 0.
import { memo, type JSX } from "react";
import type { SessionView } from "../../core/types.js";
import { plural } from "../lib/format.js";

export const Diagnostics = memo(function Diagnostics({ d }: { d: SessionView["diagnostics"] }): JSX.Element | null {
  const items: string[] = [];
  const add = (n: number, one: string, many?: string): void => {
    if (n > 0) items.push(plural(n, one, many));
  };
  if (d.unsupportedVersion !== undefined) items.push(`Session format version ${d.unsupportedVersion} is not supported, so numbers can be wrong`);
  add(d.malformedLines, "line that pcv could not read", "lines that pcv could not read");
  add(d.extraHeaders, "extra session header");
  add(d.duplicateIds, "entry id that is used again", "entry ids that are used again");
  add(d.missingParents, "entry whose parent is missing", "entries whose parent is missing");
  for (const [type, n] of Object.entries(d.unknownTypes)) add(n, `entry of the unknown type ${type}`, `entries of the unknown type ${type}`);
  for (const [field, n] of Object.entries(d.missingFields)) add(n, `entry without the field ${field}`, `entries without the field ${field}`);
  if (!items.length) return null;
  return (
    <section className="card diag" aria-labelledby="h-diag" data-testid="diagnostics">
      <h2 id="h-diag">Problems in the session file</h2>
      <ul>{items.map((t) => <li key={t}>{t}</li>)}</ul>
    </section>
  );
});
