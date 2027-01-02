// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The built pcv on a free loopback port, over a temporary pi home with every fixture session.
// It never reads the real pi home: HOME and XDG_CONFIG_HOME point into the temporary folder too.
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { FAILED_ID, failedSession } from "../helpers/failed-calls.js";
import { REPO, removeHome, tempHome, writeSession } from "../helpers/store.js";

const STORE = join(REPO, "fixtures", "store");
export const FIXTURES = readdirSync(STORE).sort();

interface Golden {
  session: { title: string };
  window: {
    usedTokens: number;
    sizeTokens: number | null;
    usagePercentage: number | null;
    usageKnown: boolean;
    waitingTokens: number;
  };
  blocks: { id: string; type: string; state: string; tokens: number; spans: [number, number][]; cause?: string; raceWith?: string }[];
  requests: { request: number; cacheRead: number | null; wasted?: boolean }[];
  wasted: { requests: number; tokens: number; share: number | null };
  turns: { index: number; cost: number | null }[];
  cost: { total: number | null; partial: boolean };
}

export const golden = (fixture: string): Golden => JSON.parse(readFileSync(join(REPO, "fixtures", "golden", `${fixture}.json`), "utf8")) as Golden;

/** The session files below a fixture's sessions folder, as relative paths in path order. */
const files = (fixture: string): string[] =>
  readdirSync(join(STORE, fixture, "sessions"), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".jsonl"))
    .sort();

/** The header id of a fixture session: its top file, or the file at `path`. */
export function sessionId(fixture: string, path = files(fixture)[0]!): string {
  const head = readFileSync(join(STORE, fixture, "sessions", path), "utf8").split("\n", 1)[0]!;
  return (JSON.parse(head) as { id: string }).id;
}

interface Pcv {
  home: string;
  url: string;
  /** The session file of a fixture in the temporary home. */
  file(fixture: string): string;
  /** Open a fixture session, or the one of `FAILED_ID`, and wait for its view. */
  open(page: Page, fixture: string): Promise<void>;
}

async function start(): Promise<Pcv & { stop(): Promise<void> }> {
  const home = tempHome();
  for (const f of FIXTURES) cpSync(join(STORE, f, "sessions"), join(home, "sessions"), { recursive: true });
  writeSession(home, FAILED_ID, failedSession());
  // The manifest of the golden files (contract section 14).
  const config = join(home, "config");
  mkdirSync(join(config, "pi-context-viewer"), { recursive: true });
  writeFileSync(join(config, "pi-context-viewer", "block-types.json"), JSON.stringify({ schema: 1, types: [], windowSizes: { "model-a": 200_000, "model-b": 1_000_000 } }));
  const child = spawn(process.execPath, [join(REPO, "dist", "cli", "pcv.js"), "--port", "0", "--pi-home", home], {
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: config },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = new Promise<void>((done) => child.once("exit", () => done()));
  const stop = async () => {
    child.kill("SIGTERM");
    const hard = setTimeout(() => child.kill("SIGKILL"), 3000);
    await exited;
    clearTimeout(hard);
    removeHome(home);
  };
  let out = "";
  const url = await new Promise<string>((ok, fail) => {
    const timer = setTimeout(() => fail(new Error(`pcv did not start: ${out}`)), 10_000);
    const read = (chunk: Buffer) => {
      out += chunk.toString();
      const port = /listening on 127\.0\.0\.1:(\d+)/.exec(out)?.[1];
      if (port) {
        clearTimeout(timer);
        ok(`http://127.0.0.1:${port}/`);
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", (code) => fail(new Error(`pcv stopped with code ${code}: ${out}`)));
  }).catch(async (e: unknown) => {
    await stop();
    throw e;
  });
  return {
    home,
    url,
    stop,
    file: (f) => join(home, "sessions", files(f)[0]!),
    async open(page, fixture) {
      await page.goto(`${url}#/s/${fixture === FAILED_ID ? fixture : sessionId(fixture)}`);
      await expect(page.getByRole("region", { name: "Context window" })).toBeVisible();
    },
  };
}

type Fixtures = {
  /** One server per worker, for tests that only read. */
  pcv: Pcv;
  /** A server of its own, for a test that changes a session file. */
  ownPcv: Pcv;
  /** Every test fails on a console error, a page error, or a request that leaves 127.0.0.1. */
  watch: void;
};

export const test = base.extend<Omit<Fixtures, "pcv">, Pick<Fixtures, "pcv">>({
  pcv: [
    // Playwright needs an object pattern here even when the fixture uses no other fixture.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const s = await start();
      await use(s);
      await s.stop();
    },
    { scope: "worker" },
  ],
  // eslint-disable-next-line no-empty-pattern
  ownPcv: async ({}, use) => {
    const s = await start();
    await use(s);
    await s.stop();
  },
  watch: [
    async ({ context, page }, use) => {
      const errors: string[] = [];
      const outside: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));
      context.on("request", (r) => {
        const u = new URL(r.url());
        if (u.protocol !== "data:" && u.hostname !== "127.0.0.1") outside.push(r.url());
      });
      await use();
      expect(errors, "console errors").toEqual([]);
      expect(outside, "requests that leave 127.0.0.1").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** A token count as the page can write it: 1.3k or 1,300. An estimate has "~" before it. */
export function tokens(n: number, estimate = false): RegExp {
  const full = Math.round(n).toLocaleString("en-US");
  const short = n < 999.5 ? full : n >= 999_500 ? `${(n / 1e6).toFixed(2)}M` : `${(n / 1000).toFixed(n >= 99_950 ? 0 : 1)}k`;
  const forms = [...new Set([full, short])].map((s) => s.replace(/\./g, "\\.")).join("|");
  return new RegExp(`${estimate ? "~\\s*" : "(?<![\\d.,])"}(?:${forms})(?![\\d]|[.,]\\d|[kM])`);
}

export const region = (page: Page, name: "Context window" | "Requests" | "Blocks" | "Failed calls" | "Turns"): Locator => page.getByRole("region", { name, exact: true });
