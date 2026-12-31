// The file port for session files. The agent folder also holds credential files, so this port reaches
// the sessions folder only, opens .jsonl files only, and refuses a symbolic link that leads elsewhere.
import { constants, realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import { portOver, type FsPort } from "./fsport.js";

export interface SessionStore extends FsPort {
  /** The sessions folder. Every path that this port accepts is in it. */
  readonly root: string;
  /** The real path of a session file, or null when the port refuses the path or there is no such file. */
  resolveFile(p: string): string | null;
}

const within = (p: string, root: string): boolean => p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);

export function confinedFs(sessionsDir: string): SessionStore {
  const root = resolve(sessionsDir);
  /** The real path of `p`. Throws when `p` is missing or not allowed. */
  const allow = (p: string, isOpen: boolean): string => {
    const abs = resolve(p);
    const realRoot = realpathSync(root); // the sessions folder itself may be a link that the user made
    if (!within(abs, root) && !within(abs, realRoot)) throw new Error("outside the sessions folder");
    const real = realpathSync(abs);
    if (!within(real, realRoot)) throw new Error("a link that leaves the sessions folder");
    if (isOpen && !(abs.endsWith(".jsonl") && real.endsWith(".jsonl"))) throw new Error("not a session file");
    return real;
  };
  // The path is resolved, so a link at its end is new since the check: O_NOFOLLOW refuses it.
  const port = portOver((p, use) => allow(p, use === "open"), constants.O_NOFOLLOW ?? 0);
  return {
    ...port,
    root,
    resolveFile(p) {
      try {
        const real = allow(p, true);
        return port.stat(real)?.isFile ? real : null;
      } catch {
        return null;
      }
    },
  };
}
