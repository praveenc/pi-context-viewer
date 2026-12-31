// The version, the changelog and the checkpoint agree about the last release.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/store.js";

const read = (...p: string[]): string => readFileSync(join(REPO, ...p), "utf8");
const changelog = read("CHANGELOG.md");
const sections = [...changelog.matchAll(/^## \[([^\]]+)\](?: - (\S+))?$/gm)].map((m) => ({ name: m[1]!, date: m[2] }));
const released = sections.slice(1);

it("the changelog starts with [Unreleased], and each release has a date and a link", () => {
  expect(sections[0]).toEqual({ name: "Unreleased", date: undefined });
  expect(released).not.toEqual([]);
  for (const { name, date } of released) {
    expect(name).toMatch(/^\d+\.\d+\.\d+$/);
    expect(date, name).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(changelog).toContain(`\n[${name}]: https://github.com/praveenc/pi-context-viewer/releases/tag/v${name}\n`);
  }
  expect(changelog).toContain(`\n[Unreleased]: https://github.com/praveenc/pi-context-viewer/compare/v${released[0]!.name}...main\n`);
});

it("package.json and package-lock.json have the version of the last release", () => {
  const lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version: string }> };
  const pkg = JSON.parse(read("package.json")) as { version: string };
  expect([pkg.version, lock.version, lock.packages[""]!.version]).toEqual(Array(3).fill(released[0]!.name));
});

it("the next step in the checkpoint is not a release that the changelog already has", () => {
  const next = /^## Next step\n([\s\S]*?)^## /m.exec(read("docs", "checkpoint.md"))?.[1] ?? "";
  expect(next.trim()).not.toBe("");
  expect(released.filter(({ name }) => next.includes(name))).toEqual([]);
});
