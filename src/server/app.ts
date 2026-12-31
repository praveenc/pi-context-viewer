// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The HTTP application. Binds 127.0.0.1 only; there is no option to change it.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Adapter } from "../core/adapter/adapter.js";
import { ManifestWatcher } from "../core/manifest/watch.js";
import { confinedFs } from "../core/store/confined.js";
import { SESSION_ID_RE } from "../core/store/ids.js";
import { viewerVersion } from "../core/version.js";
import { readContent } from "./content.js";
import { BIND_ADDRESS, checkRequest, revealAllowed, send, sendError } from "./guards.js";
import { openStream, Registry, type RegistryOptions } from "./registry.js";
import { loadStatic, PLACEHOLDER_PAGE } from "./static.js";

interface AppOptions extends RegistryOptions {
  /** The pi agent folder. The server reads its sessions folder and nothing else in it. */
  piHome: string;
  /** Knows the session format. */
  adapter: Adapter;
  /** User manifest path. Defaults to $XDG_CONFIG_HOME or ~/.config, then pi-context-viewer/block-types.json. */
  manifestPath?: string;
  /** Directory of the built UI. */
  webRoot?: string;
}

function defaultManifestPath(): string {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "pi-context-viewer", "block-types.json");
}

export interface App {
  server: Server;
  registry: Registry;
  listen(port: number): Promise<{ address: string; port: number; url: string }>;
  close(): Promise<void>;
}

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** Run `fn` when the first load is complete. A failure answers 500 and never stops the server. */
function whenLoaded(f: { start(): Promise<void> }, res: ServerResponse, fn: () => void): void {
  f.start()
    .then(fn)
    .catch(() => {
      if (res.headersSent) res.end();
      else sendError(res, 500, "internal error");
    });
}

export function createApp(o: AppOptions): App {
  const store = confinedFs(join(o.piHome, "sessions"));
  const manifest = new ManifestWatcher(o.manifestPath ?? defaultManifestPath());
  const registry = new Registry(o.adapter, store, manifest.current, o);
  manifest.on("change", (m) => registry.setManifest(m));
  const files = loadStatic(o.webRoot);
  let port = 0;

  /** /api/sessions/:id/stream and /api/sessions/:id/blocks/:block */
  const session = (req: IncomingMessage, res: ServerResponse, parts: string[], params: URLSearchParams): void => {
    const id = decode(parts[3] ?? "");
    const f = id && SESSION_ID_RE.test(id) ? registry.follow(id) : null;
    if (!f) return sendError(res, 404, "no such session");
    if (parts[4] === "stream" && parts.length === 5) {
      openStream(res);
      const last = req.headers["last-event-id"];
      if (req.method === "HEAD") res.end();
      else f.attach(res, typeof last === "string" ? last : undefined);
      return;
    }
    if (parts[4] === "blocks" && parts.length === 6) {
      const blockId = decode(parts[5] ?? "");
      const reveal = params.get("reveal") === "1";
      if (reveal && !revealAllowed(req, port)) return sendError(res, 403, "reveal needs the X-PCV-Reveal: 1 header on a same-origin request");
      whenLoaded(f, res, () => {
        const b = f.currentView().blocks.find((x) => x.id === blockId);
        if (!b) return sendError(res, 404, "no such block");
        const noText = registry.currentManifest().byId.get(b.type)?.description;
        const r = readContent(f.file, b, { adapter: o.adapter, fs: store, reveal, ...(noText ? { noText } : {}) });
        if (r.ok) send(res, 200, r.body);
        else sendError(res, r.status, r.reason);
      });
      return;
    }
    sendError(res, 404, "not found");
  };

  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    const g = checkRequest(req, port);
    if (!g.ok) return sendError(res, g.status, g.reason);
    const raw = req.url ?? "/";
    const q = raw.indexOf("?");
    const path = q >= 0 ? raw.slice(0, q) : raw;
    if (path === "/healthz") return send(res, 200, { ok: true });
    if (path === "/api/manifest") {
      const m = registry.currentManifest();
      return send(res, 200, { version: m.version, manifest: m.manifest, viewerVersion: viewerVersion(), ...(m.userError ? { userError: m.userError } : {}) });
    }
    if (path === "/api/sessions") return send(res, 200, { sessions: registry.headers() });
    const parts = path.split("/");
    if (parts[1] === "api" && parts[2] === "sessions" && parts.length >= 5) return session(req, res, parts, new URLSearchParams(q >= 0 ? raw.slice(q + 1) : ""));
    const file = path.startsWith("/api/") ? undefined : files.get(path);
    if (file) return send(res, 200, file.body, file.type);
    if (path === "/") return send(res, 200, PLACEHOLDER_PAGE, "text/html; charset=utf-8");
    sendError(res, 404, "not found");
  };

  const server = createServer((req, res) => {
    try {
      handle(req, res);
    } catch {
      if (!res.headersSent) sendError(res, 500, "internal error");
      else res.end();
    }
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 0; // streams are long-lived

  return {
    server,
    registry,
    listen(p: number) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen({ host: BIND_ADDRESS, port: p, exclusive: true }, () => {
          const a = server.address() as AddressInfo;
          port = a.port;
          manifest.start();
          resolve({ address: a.address, port: a.port, url: `http://${BIND_ADDRESS}:${a.port}/` });
        });
      });
    },
    close() {
      manifest.stop();
      registry.stop();
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
