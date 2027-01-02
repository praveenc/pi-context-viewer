// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// Browser tests against the built CLI. They use the installed Chromium and download nothing.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/setup.ts",
  timeout: 30_000,
  globalTimeout: 180_000,
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  workers: process.env.CI ? 1 : "50%",
  reporter: [["list"], ["json", { outputFile: "evidence/playwright.json" }]],
  // "chromium" is the full build, so the check in setup.ts looks at the program that runs.
  use: { channel: "chromium", headless: true, trace: "retain-on-failure", screenshot: "only-on-failure" },
  outputDir: "evidence/test-results",
});
