// The lines of one session file: parsed, counted, and with the later of two equal ids kept.
import type { FramedLine } from "../tail/framer.js";
import type { Decoded, Entry, FileHeader } from "./entry.js";

const bump = (m: Map<string, number>, k: string): void => {
  m.set(k, (m.get(k) ?? 0) + 1);
};

/** The JSON object of a line, null for a line that is not one, or undefined for a blank line. */
export function parseLine(bytes: Buffer): Record<string, unknown> | null | undefined {
  const text = bytes.toString("utf8");
  if (!text.trim()) return undefined;
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export class SessionLog {
  header: FileHeader | undefined;
  /** By id, in file order. A repeated id has the place of its later line. */
  readonly entries = new Map<string, Entry>();
  /** Entries that a later line replaced. Only their cost counts. */
  readonly replaced: Entry[] = [];
  readonly missingFields = new Map<string, number>();
  lines = 0;
  malformed = 0;
  extraHeaders = 0;
  /** The first valid line is not a session header. */
  private foreign = false;

  constructor(private readonly decode: (o: Record<string, unknown>, offset: number, length: number) => Decoded) {}

  get supported(): boolean {
    return this.header?.version === 2 || this.header?.version === 3;
  }

  add(lines: readonly FramedLine[]): void {
    for (const l of lines) {
      this.lines += 1;
      const o = parseLine(l.bytes);
      if (o === undefined) continue;
      if (o === null) this.malformed += 1;
      else if (!this.foreign && (!this.header || this.supported)) {
        let d: Decoded;
        try {
          d = this.decode(o, l.offset, l.length);
        } catch {
          this.malformed += 1; // nested too deep to walk: one line must not stop the view or the listing
          continue;
        }
        this.take(d);
      }
    }
  }

  private take(d: Decoded): void {
    if ("header" in d) {
      if (this.header) this.extraHeaders += 1;
      else this.header = d.header;
    } else if (!this.header) {
      this.foreign = true;
    } else if ("noId" in d) {
      if (d.noId === "session") this.extraHeaders += 1;
      else bump(this.missingFields, `${d.noId}.id`);
    } else {
      const old = this.entries.get(d.entry.id);
      if (old) {
        this.replaced.push(old);
        this.entries.delete(old.id);
      }
      this.entries.set(d.entry.id, d.entry);
    }
  }

  unknownTypes(): Record<string, number> {
    const m = new Map<string, number>();
    for (const e of this.entries.values()) if (e.unknown !== undefined) bump(m, e.unknown);
    return Object.fromEntries(m);
  }
}
