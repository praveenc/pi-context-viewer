// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/{unit,property,integration,static,component,golden}/**/*.test.{ts,tsx}"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 60_000,
    pool: "forks",
  },
});
