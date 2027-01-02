// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Throwaway agent folders for the tests. Every value is invented, and nothing reads a real store.
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The real path: on macOS the temporary folder is below a link. */
const TMP = realpathSync(tmpdir());

export const REPO = resolve(fileURLToPath(import.meta.url), "../../..");

/** The content of the decoy credential file next to the sessions folder. */
export const DECOY = "decoy-credential-0123456789";

/** An agent folder with an empty sessions folder and a decoy auth.json. */
export function tempHome(): string {
  const home = mkdtempSync(join(TMP, "pcv-home-"));
  mkdirSync(join(home, "sessions"));
  writeFileSync(join(home, "auth.json"), JSON.stringify({ access: DECOY }));
  return home;
}

export function removeHome(dir: string): void {
  if (dir.startsWith(TMP)) rmSync(dir, { recursive: true, force: true });
}

export const sessionFile = (home: string, id: string): string => join(home, "sessions", "work-demo", `${id}.jsonl`);

export const toText = (entries: object[]): string => entries.map((e) => JSON.stringify(e) + "\n").join("");

/** Write a session file and return its path. */
export function writeSession(home: string, id: string, entries: object[]): string {
  const file = sessionFile(home, id);
  mkdirSync(join(home, "sessions", "work-demo"), { recursive: true });
  writeFileSync(file, toText(entries));
  return file;
}

export function append(file: string, ...entries: object[]): void {
  appendFileSync(file, toText(entries));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function until(cond: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`the condition did not hold in ${ms} ms`);
    await sleep(10);
  }
}
