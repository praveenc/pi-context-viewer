#!/usr/bin/env node
// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// pcv: the command line. `pcv [serve]` starts the viewer.
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { stubAdapter } from "../core/adapter/stub.js";
import { SESSION_ID_RE } from "../core/store/ids.js";
import { viewerVersion } from "../core/version.js";

export interface Args {
  command: "serve" | "help" | "version";
  port: number;
  piHome: string;
  session?: string;
  open: boolean;
}

const NO_VALUE = new Set(["--help", "-h", "--version", "--open"]);

export class UsageError extends Error {}

const USAGE = `Usage:
  pcv [serve] [--port 4681] [--pi-home ~/.pi/agent] [--session <id>] [--open]
  pcv --help | --version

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
    if (c !== "serve") throw new UsageError(`unknown command: ${c}`);
  }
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
      default:
        throw new UsageError(`unknown option: ${name}`);
    }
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
  const { serve } = await import("../server/serve.js");
  return serve(args, stubAdapter);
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
