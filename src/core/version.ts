// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The viewer version, read once from package.json. `pcv --version` and /api/manifest share it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

let cached: string | undefined;

export function viewerVersion(): string {
  if (cached !== undefined) return cached;
  try {
    // The same depth from src/core and from dist/core.
    const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../../package.json", import.meta.url)), "utf8")) as { version?: string };
    cached = pkg.version;
  } catch {
    /* no readable package.json */
  }
  return (cached ??= "0.0.0");
}
