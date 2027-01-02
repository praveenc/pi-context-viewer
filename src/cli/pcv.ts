#!/usr/bin/env node
// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// pcv: the command line. `pcv [serve]` starts the viewer.
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { piAdapter } from "../core/adapter/pi.js";
import { SESSION_ID_RE } from "../core/store/ids.js";
import { viewerVersion } from "../core/version.js";

export interface Args {
  command: "serve" | "report" | "help" | "version";
  port: number;
  piHome: string;
  session?: string;
  open: boolean;
  /** `pcv report`: the session, or the period in milliseconds with its text. */
  report?: { session: string } | { sinceMs: number; since: string };
  json?: boolean;
  top?: number;
}

const NO_VALUE = new Set(["--help", "-h", "--version", "--open", "--json"]);
const DURATION = /^([1-9]\d{0,5})([mhdw])$/;
const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 } as const;

export class UsageError extends Error {}

const USAGE = `Usage:
  pcv [serve] [--port 4681] [--pi-home ~/.pi/agent] [--session <id>] [--open]
  pcv report <session-id> --json [--pi-home ~/.pi/agent] [--top 10]
  pcv report --since <duration> --json [--pi-home ~/.pi/agent] [--top 10]
  pcv --help | --version

A duration is <n>m, <n>h, <n>d or <n>w. The report is redacted and holds no block content.

The server binds 127.0.0.1 only. To view from another machine, use an SSH local port forward.
`;

function expandHome(p: string): string {
  return p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { command: "serve", port: 4681, piHome: join(homedir(), ".pi", "agent"), open: false };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith("-")) {
    const c = rest.shift()!;
    if (c === "report") {
      a.command = "report";
      if (rest[0] && !rest[0].startsWith("-")) {
        const id = rest.shift()!;
        if (!SESSION_ID_RE.test(id)) throw new UsageError("the session id has letters, digits, dots, dashes and underscores");
        a.report = { session: id };
      }
    } else if (c !== "serve") throw new UsageError(`unknown command: ${c}`);
  }
  const reportOnly = (name: string): void => {
    if (a.command !== "report") throw new UsageError(`${name} is an option of pcv report`);
  };
  while (rest.length) {
    const f = rest.shift()!;
    const [name, inline] = f.includes("=") ? [f.slice(0, f.indexOf("=")), f.slice(f.indexOf("=") + 1)] : [f, undefined];
    if (inline !== undefined && NO_VALUE.has(name)) throw new UsageError(`${name} takes no value`);
    const v = (): string => {
      const s = inline ?? rest.shift();
      if (!s?.trim() || (inline === undefined && s.startsWith("--"))) throw new UsageError(`${name} needs a value`);
      return s;
    };
    switch (name) {
      case "--help":
      case "-h":
        a.command = "help";
        break;
      case "--version":
        a.command = "version";
        break;
      case "--port": {
        const n = Number(v());
        if (!Number.isInteger(n) || n < 0 || n > 65535) throw new UsageError("--port must be an integer from 0 to 65535");
        a.port = n;
        break;
      }
      case "--pi-home":
        a.piHome = resolve(expandHome(v()));
        break;
      case "--session": {
        const s = v();
        if (!SESSION_ID_RE.test(s)) throw new UsageError("--session must be a session id: letters, digits, dots, dashes and underscores");
        a.session = s;
        break;
      }
      case "--open":
        a.open = true;
        break;
      case "--json":
        reportOnly(name);
        a.json = true;
        break;
      case "--since": {
        reportOnly(name);
        const s = v();
        const m = DURATION.exec(s);
        if (!m) throw new UsageError("--since takes <n>m, <n>h, <n>d or <n>w");
        if (a.report) throw new UsageError("pass a session id or --since, not both");
        a.report = { sinceMs: Number(m[1]) * UNIT_MS[m[2] as keyof typeof UNIT_MS], since: s };
        break;
      }
      case "--top": {
        reportOnly(name);
        const n = Number(v());
        if (!Number.isInteger(n) || n < 1 || n > 100) throw new UsageError("--top must be an integer from 1 to 100");
        a.top = n;
        break;
      }
      default:
        throw new UsageError(`unknown option: ${name}`);
    }
  }
  if (a.command === "report") {
    if (!a.report) throw new UsageError("pcv report needs a session id or --since");
    if (!a.json) throw new UsageError("pcv report needs --json");
    if (a.open || a.session !== undefined) throw new UsageError("--open and --session are options of pcv serve");
  }
  return a;
}

async function main(argv: string[]): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    if (e instanceof UsageError) {
      process.stderr.write(`pcv: ${e.message}\n\n${USAGE}`);
      return 2;
    }
    throw e;
  }
  if (args.command === "help") {
    process.stdout.write(USAGE);
    return 0;
  }
  if (args.command === "version") {
    process.stdout.write(`${viewerVersion()}\n`);
    return 0;
  }
  if (args.command === "report") {
    const { report } = await import("./report.js");
    return report(args, piAdapter);
  }
  const { serve } = await import("../server/serve.js");
  return serve(args, piAdapter);
}

const isMain = process.argv[1] && /pcv(\.[jt]s)?$/.test(process.argv[1]);
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => {
      if (code !== -1) process.exitCode = code;
    },
    (e: unknown) => {
      process.stderr.write(`pcv: ${(e as Error).message}\n`);
      process.exitCode = 1;
    },
  );
}
