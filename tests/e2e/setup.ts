// Fail early, with the reason, when the browser or the build is missing.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { REPO } from "../helpers/store.js";

export default function setup(): void {
  const exe = chromium.executablePath();
  if (!existsSync(exe)) throw new Error(`Chromium is not installed (expected ${exe}). Install it yourself with: npx playwright install chromium`);
  for (const f of ["dist/cli/pcv.js", "dist/web/index.html"]) {
    if (!existsSync(join(REPO, f))) throw new Error(`${f} is missing. Run npm run build first.`);
  }
}
