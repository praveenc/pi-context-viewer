// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Adapter } from "../../src/core/adapter/adapter.js";
import { piAdapter } from "../../src/core/adapter/pi.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import type { Block, BlockContent, Delta, SessionHeader, Snapshot } from "../../src/core/types.js";
import { BIND_ADDRESS } from "../../src/server/guards.js";
import { fakeAdapter, viewOf, type FakeEntry } from "../helpers/fake-adapter.js";
import { get, SseClient, start, type SseEvent, type Started } from "../helpers/http.js";
import { SECRET_TEXTS, SECRETS } from "../helpers/secrets.js";
import { chain, HEAD, reply, user } from "../helpers/pi.js";
import { append, DECOY, removeHome, REPO, sleep, tempHome, toText, until, writeSession } from "../helpers/store.js";

const ID = "demo.session-1";
const ENTRIES: FakeEntry[] = [
  { k: "meta", title: "Demo session" },
  { k: "user", text: "First prompt" },
  { k: "reply", items: [{ kind: "reasoning", text: "Think first" }, { kind: "text", text: "Then answer" }], usd: 0.25 },
  { k: "result", tool: "demo", output: { rows: [1, 2] } },
];

let home = "";
let file = "";
let s: Started;
const clients: SseClient[] = [];
const sse = (id = ID, h: Record<string, string> = {}) => {
  const c = new SseClient(s.port, `/api/sessions/${id}/stream`, h);
  clients.push(c);
  return c;
};
const isSnapshot = (e: SseEvent) => e.event === "snapshot";
const isDelta = (e: SseEvent) => e.event === "delta";
const blockUrl = (b: Pick<Block, "id">, q = "", id = ID) => `/api/sessions/${id}/blocks/${encodeURIComponent(b.id)}${q}`;

async function snapshot(id = ID): Promise<Snapshot> {
  const c = sse(id);
  const e = await c.first(isSnapshot);
  c.close();
  return e.data as Snapshot;
}

async function restart(extra: Parameters<typeof start>[1]): Promise<void> {
  await s.app.close();
  s = await start(home, extra);
}

/** The parts of a snapshot that the lines of the file decide. */
function fromLines(x: Snapshot): unknown {
  const { blocks, turns, usage, wasted, window, cost, diagnostics, branches } = x;
  return { blocks, turns, usage, wasted, window, cost, diagnostics, branches };
}
function fresh(): unknown {
  const { session: _, ...v } = viewOf(readFileSync(file, "utf8"));
  return v;
}

beforeEach(async () => {
  home = tempHome();
  file = writeSession(home, ID, ENTRIES);
  s = await start(home);
});
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await s.app.close();
  removeHome(home);
});

describe("guards", () => {
  it("AC-05 the server binds 127.0.0.1 only", () => {
    const a = s.app.server.address();
    expect(typeof a === "object" && a?.address).toBe(BIND_ADDRESS);
    expect(BIND_ADDRESS).toBe("127.0.0.1");
  });

  it("AC-05 a foreign Host header is refused (DNS rebinding)", async () => {
    for (const host of ["evil.test", `evil.test:${s.port}`, `127.0.0.1:${s.port + 1}`, "localhost", `[::1]:${s.port}`]) {
      for (const path of ["/", "/healthz", "/api/sessions"]) expect([host, path, (await get(s.port, path, { host })).status]).toEqual([host, path, 403]);
    }
    expect((await get(s.port, "/api/sessions", { host: `localhost:${s.port}` })).status).toBe(200);
  });

  it("AC-05 cross-site and same-site API requests, foreign origins and other methods are refused", async () => {
    expect((await get(s.port, "/api/sessions", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await get(s.port, "/api/sessions", { "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await get(s.port, "/api/sessions", { origin: "http://evil.test" })).status).toBe(403);
    expect((await get(s.port, "/api/sessions", { "sec-fetch-site": "same-origin", origin: `http://127.0.0.1:${s.port}` })).status).toBe(200);
    for (const m of ["POST", "PUT", "DELETE", "OPTIONS"]) expect((await get(s.port, "/api/sessions", {}, m)).status, m).toBe(405);
  });

  it("AC-05 the page files are served by name, and nothing outside their folder is", async () => {
    const webRoot = join(home, "web");
    mkdirSync(join(webRoot, "assets"), { recursive: true });
    writeFileSync(join(webRoot, "index.html"), "the page");
    writeFileSync(join(webRoot, "assets", "a.js"), "the script");
    writeFileSync(join(webRoot, "notes.md"), DECOY); // not a type of the page
    writeFileSync(join(home, "outside.json"), DECOY);
    const web = await start(home, { webRoot });
    try {
      expect(await get(web.port, "/")).toMatchObject({ status: 200, body: "the page" });
      expect(await get(web.port, "/assets/a.js")).toMatchObject({ status: 200, body: "the script", headers: { "content-type": "text/javascript; charset=utf-8" } });
      for (const p of ["/../outside.json", "/%2e%2e/outside.json", "/assets/../../outside.json", "/..%2Foutside.json", "/../auth.json", join(home, "outside.json"), "/notes.md", "/assets"]) {
        const r = await get(web.port, p);
        expect(r.status, p).toBe(404);
        expect(r.body, p).not.toContain(DECOY);
      }
    } finally {
      await web.app.close();
    }
  });

  it("AC-05 traversal paths are refused and no request value becomes a path", async () => {
    const paths = [
      "/../../etc/passwd",
      "/%2e%2e/%2e%2e/etc/passwd",
      "/index.html/../../package.json",
      "/api/sessions/..%2F..%2Fauth.json/stream",
      "/api/sessions/..%2Fauth/stream",
      "/api/sessions/work-demo%2Fdemo.session-1/stream",
      "/api/sessions/%00/stream",
      "/api/sessions/%zz/stream",
      "/api/sessions/no-such-session/stream",
      `/api/sessions/${ID}/blocks/..%2F..%2Fauth.json`,
      `/api/sessions/${ID}/blocks/%zz`,
      `/api/sessions/${ID}/other`,
      "/api/nope",
    ];
    for (const p of paths) {
      const r = await get(s.port, p);
      expect([p, r.status]).toEqual([p, 404]);
      expect(r.body).not.toMatch(new RegExp(`root:|${DECOY}`));
    }
  });

  it("AC-05 every response carries the security headers", async () => {
    for (const p of ["/", "/healthz", "/api/sessions", "/api/manifest", "/nope", blockUrl({ id: "nope" })]) {
      const r = await get(s.port, p);
      expect(r.headers["content-security-policy"]).toMatch(/^default-src 'none'; script-src 'self'; style-src 'self'/);
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
      expect(r.headers["referrer-policy"]).toBe("no-referrer");
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.headers["x-frame-options"]).toBe("DENY");
    }
  });
});

describe("content and redaction", () => {
  const SECRET_ID = "secrets";
  beforeEach(() => void writeSession(home, SECRET_ID, SECRET_TEXTS.map((t) => ({ k: "result", tool: "demo", output: t }))));

  it("AC-04 block content and the stream are redacted by default, and the character count stays", async () => {
    const snap = await snapshot(SECRET_ID);
    let body = JSON.stringify(snap);
    for (const b of snap.blocks) {
      const r = await get(s.port, blockUrl(b, "", SECRET_ID));
      expect(r.status).toBe(200);
      const j = JSON.parse(r.body) as BlockContent;
      expect(j).toMatchObject({ chars: b.chars, redacted: true, revealed: false });
      body += j.content;
    }
    for (const x of SECRETS) expect(body, x.kind).not.toContain(x.value);
    expect(body).toContain("this value stays visible");
  });

  it("AC-04 reveal needs the header on a same-origin request and returns the original", async () => {
    const { blocks } = await snapshot(SECRET_ID);
    const url = blockUrl(blocks[0]!, "?reveal=1", SECRET_ID);
    const bad: Record<string, string>[] = [{}, { "x-pcv-reveal": "0" }, { "x-pcv-reveal": "1", "sec-fetch-site": "cross-site" }, { "x-pcv-reveal": "1", "sec-fetch-site": "none" }, { "x-pcv-reveal": "1", origin: "http://evil.test" }];
    for (const h of bad) expect((await get(s.port, url, h)).status, JSON.stringify(h)).toBe(403);
    let all = "";
    for (const b of blocks) {
      const r = await get(s.port, blockUrl(b, "?reveal=1", SECRET_ID), { "x-pcv-reveal": "1", "sec-fetch-site": "same-origin" });
      const j = JSON.parse(r.body) as BlockContent;
      expect(j).toMatchObject({ redacted: false, revealed: true });
      all += j.content;
    }
    for (const x of SECRETS) expect(all, x.kind).toContain(x.value);
  });

  it("AC-04 the content of one item of a line, of a JSON value and of a block with no text", async () => {
    const { blocks } = await snapshot();
    const read = async (b: Block) => JSON.parse((await get(s.port, blockUrl(b))).body) as BlockContent;
    expect((await read(blocks[1]!)).content).toBe("Think first");
    expect((await read(blocks[2]!)).content).toBe("Then answer");
    expect(await read(blocks[3]!)).toMatchObject({ contentType: "json", content: JSON.stringify({ rows: [1, 2] }, null, 2) });

    const total: Block = { ...blocks[0]!, id: "rest", type: "unattributed", ref: undefined };
    const adapter: Adapter = { ...fakeAdapter, open: (e, m) => ({ ...reader(fakeAdapter, e, m), view: () => ({ ...viewOf(""), blocks: [total] }) }) };
    await restart({ adapter });
    expect(await read(total)).toMatchObject({ content: "", note: BUILTIN.byId.get("unattributed")!.description });
  });

  it("AC-04 a block whose line changed in place answers 409, and the text of another line never shows", async () => {
    const { blocks } = await snapshot();
    const b = { ...blocks[0]!, ref: { byteOffset: 5, byteLength: 20 } };
    const far = { ...blocks[0]!, id: "far", ref: { byteOffset: 1e6, byteLength: 20 } };
    await restart({ adapter: { ...fakeAdapter, open: (e, m) => ({ ...reader(fakeAdapter, e, m), view: () => ({ ...viewOf(""), blocks: [b, far] }) }) } });
    expect((await get(s.port, blockUrl(b))).status).toBe(409);
    expect((await get(s.port, blockUrl(far))).status).toBe(409);
  });
});

/** The methods of an open session as plain properties, so a test can replace one. */
function reader(a: Adapter, ...args: Parameters<Adapter["open"]>): ReturnType<Adapter["open"]> {
  const r = a.open(...args);
  return { activity: (t) => r.activity(t), apply: (l) => r.apply(l), reset: () => r.reset(), view: () => r.view() };
}

describe("the session list", () => {
  it("lists every session, and an open one with its live figures", async () => {
    const list = async () => (JSON.parse((await get(s.port, "/api/sessions")).body) as { sessions: SessionHeader[] }).sessions;
    expect(await list()).toMatchObject([{ id: ID, title: "Demo session", live: "live", cost: { total: 0.25 } }]);
    const snap = await snapshot();
    expect(await list()).toEqual([snap.session]);
    expect(JSON.stringify(await list())).not.toContain(home);
  });

  it("the pi adapter lists, opens and reads a session, and skips a file of another format", async () => {
    const at = "2026-03-01T10:00:00.000Z";
    const usage = { input: 50, output: 2, cacheRead: 0, cacheWrite: 0, cost: { total: 0.5 } };
    writeSession(home, "pi", [
      { type: "session", version: 3, id: "pi-demo", timestamp: at, cwd: "/work/demo" },
      { type: "message", id: "a1", parentId: null, timestamp: at, message: { role: "user", content: "Hello there" } },
      { type: "message", id: "a2", parentId: "a1", timestamp: at, message: { role: "assistant", content: [{ type: "text", text: "Hi" }], provider: "provider-x", api: "api-x", model: "model-a", stopReason: "stop", usage } },
    ]);
    await restart({ adapter: piAdapter });
    const { sessions } = JSON.parse((await get(s.port, "/api/sessions")).body) as { sessions: SessionHeader[] };
    expect(sessions).toMatchObject([{ id: "pi-demo", title: "Hello there", contextTokens: 50, cost: { total: 0.5 } }]);
    const snap = await snapshot("pi-demo");
    expect(snap.session).toEqual(sessions[0]);
    expect(snap.blocks.map((b) => [b.id, b.state])).toEqual([["unattributed", "in"], ["a1:0", "in"], ["a2:0", "waiting"]]);
    expect(JSON.parse((await get(s.port, blockUrl({ id: "a1:0" }, "", "pi-demo"))).body)).toMatchObject({ content: "Hello there" });
    expect((await get(s.port, `/api/sessions/${ID}/stream`)).status).toBe(404);
  });
});

describe("the stream", () => {
  it("AC-09 a stream sends a snapshot, a heartbeat every 500 ms and a delta after an append", async () => {
    const c = sse();
    const snap = (await c.first(isSnapshot)).data as Snapshot;
    expect(fromLines(snap)).toEqual(fresh());
    const h1 = await c.next((e) => e.event === "heartbeat");
    const h2 = await c.next((e) => e.event === "heartbeat");
    expect(h2.data).toEqual({ live: "live", loading: false });
    expect(h2.at - h1.at).toBeGreaterThan(300);
    expect(h2.at - h1.at).toBeLessThan(900);
    append(file, { k: "user", text: "Second prompt" });
    const d = (await c.first(isDelta)).data as Delta;
    expect(d.seq).toBe(snap.seq + 1);
    expect(d.added.map((b) => b.title)).toEqual(["Second prompt"]);
    expect(d.turns).toMatchObject([{ index: 2 }]);
    expect(d.usage).toBeUndefined();
    expect(fromLines(await snapshot())).toEqual(fresh());
  });

  it("AC-09 a client resumes with Last-Event-ID and gets only the missed deltas", async () => {
    const a = sse();
    const snap = await a.first(isSnapshot);
    const [inc, seq] = String(snap.id).split(".") as [string, string];
    for (let i = 0; i < 3; i++) {
      const next = a.next(isDelta);
      append(file, { k: "user", text: `Prompt ${i}` });
      await next;
    }
    const any = (e: SseEvent) => isDelta(e) || isSnapshot(e);
    const b = sse(ID, { "last-event-id": `${inc}.${Number(seq) + 1}` });
    await b.first((e) => e.id === `${inc}.${Number(seq) + 3}`);
    expect(b.events.filter(any).map((e) => [e.event, e.id])).toEqual([2, 3].map((n) => ["delta", `${inc}.${Number(seq) + n}`]));
    // An id of another incarnation (a rebuild or a server restart), or a broken one, gets a snapshot.
    for (const id of [`000000000000.${seq}`, seq, `${inc}.999999`, "x".repeat(200)]) expect((await sse(ID, { "last-event-id": id }).first(any)).event, id).toBe("snapshot");
  });

  it("AC-09 a branch sends a snapshot, because a delta cannot take a turn back", async () => {
    append(file, { k: "user", text: "Second prompt" }, { k: "reply", items: [{ kind: "text", text: "Answer" }] });
    const c = sse();
    await c.first(isSnapshot);
    const next = c.next(isSnapshot);
    append(file, { k: "back", turn: 1 }, { k: "user", text: "Another way" });
    const snap = (await next).data as Snapshot;
    expect(snap.turns.map((t) => t.prompt)).toEqual(["First prompt", "Another way"]);
    expect(fromLines(snap)).toEqual(fresh());
  });

  it("AC-09 a new title reaches an open stream as a delta", async () => {
    const c = sse();
    await c.first(isSnapshot);
    append(file, { k: "meta", title: "Renamed while open" });
    expect(((await c.first(isDelta)).data as Delta).session!.title).toBe("Renamed while open");
  });

  it("AC-09 the heartbeat shows a new live state", async () => {
    let live: SessionHeader["live"] = "live";
    let listed = 0;
    const withLive: Adapter = {
      ...fakeAdapter,
      find: (...a) => ((listed += 1), fakeAdapter.find(...a)),
      open: (e, m) => {
        const r = reader(fakeAdapter, e, m);
        return { ...r, activity: (t) => ({ ...r.activity(t), live }) };
      },
    };
    await restart({ adapter: withLive });
    const c = sse();
    await c.first((e) => e.event === "heartbeat" && (e.data as { live: string }).live === "live");
    live = "idle";
    await c.first((e) => e.event === "heartbeat" && (e.data as { live: string }).live === "idle", 8000);
    expect(listed, "an open session does not read the whole list again").toBe(1);
  }, 15_000);

  it("AC-09 a HEAD request on a stream ends and leaves no client", async () => {
    expect((await get(s.port, `/api/sessions/${ID}/stream`, {}, "HEAD")).status).toBe(200);
    expect(s.app.registry.get(ID)!.clientCount).toBe(0);
  });

  it("AC-09 a session with no stream client closes after the grace period, and a stream keeps it open", async () => {
    await restart({ graceMs: 200 });
    expect((await get(s.port, blockUrl({ id: "nope" }))).status).toBe(404);
    expect(s.app.registry.get(ID)).toBeDefined();
    await until(() => s.app.registry.get(ID) === undefined);
    const c = sse();
    await c.first(isSnapshot);
    await get(s.port, blockUrl({ id: "nope" }));
    await sleep(500);
    expect(s.app.registry.get(ID), "kept open by the stream").toBeDefined();
    c.close();
    await until(() => s.app.registry.get(ID) === undefined);
  });
});

describe("reset", () => {
  const more = Array.from({ length: 40 }, (_, i): FakeEntry => ({ k: "user", text: `Prompt ${i}` }));

  it("AC-03 a replaced file sends one fresh snapshot with no duplicate", async () => {
    const c = sse();
    const first = await c.first(isSnapshot);
    const next = c.next(isSnapshot);
    writeFileSync(`${file}.new`, toText([...ENTRIES, ...more]));
    renameSync(`${file}.new`, file);
    const snap = await next;
    expect(fromLines(snap.data as Snapshot)).toEqual(fresh());
    expect(String(snap.id).split(".")[0], "a new incarnation").not.toBe(String(first.id).split(".")[0]);
    await sleep(300); // more polls: a line that is read twice would show here
    expect(c.events.filter((e) => isDelta(e) || isSnapshot(e))).toHaveLength(2);
    append(file, { k: "user", text: "After the reset" });
    await c.first(isDelta);
    expect(fromLines(await snapshot())).toEqual(fresh());
  });

  it("AC-03 a truncated file sends one fresh snapshot with no duplicate", async () => {
    append(file, ...more);
    const c = sse();
    await c.first(isSnapshot);
    const next = c.next(isSnapshot);
    writeFileSync(file, toText(ENTRIES.slice(0, 2)));
    expect(fromLines((await next).data as Snapshot)).toEqual(fresh());
    await sleep(300);
    expect(c.events.filter(isDelta)).toEqual([]);
    expect(fromLines(await snapshot())).toEqual(fresh());
  });

  it("AC-07 the session list follows the window sizes of the user manifest without a restart", async () => {
    writeSession(home, "pi-1", [{ ...HEAD, id: "pi-1" }, ...chain([user("Hello"), reply("Hi")])]);
    const manifestPath = join(home, "block-types.json");
    await restart({ adapter: piAdapter, manifestPath });
    const pct = async () => (JSON.parse((await get(s.port, "/api/sessions")).body) as { sessions: SessionHeader[] }).sessions.find((h) => h.id === "pi-1")?.contextPct;
    expect(await pct()).toBeNull();
    writeFileSync(manifestPath, JSON.stringify({ schema: 1, types: [], windowSizes: { "model-a": 10_000 } }));
    await expect.poll(pct, { timeout: 5000 }).toBeGreaterThan(0);
  });

  it("AC-03 a manifest change during the first load gives the view of a fresh load", async () => {
    append(file, ...more);
    await restart({ loadChunkBytes: 64 });
    const c = sse();
    await c.first((e) => e.event === "progress" && (e.data as { loadedBytes: number }).loadedBytes > 0);
    s.app.registry.setManifest(BUILTIN);
    expect(fromLines((await c.first(isSnapshot)).data as Snapshot)).toEqual(fresh());
    expect(c.events.filter(isSnapshot)).toHaveLength(1);
  });

  it("AC-03 a request that waits for the first load also waits for the rebuild that replaces it", async () => {
    append(file, ...more);
    await restart({ loadChunkBytes: 64 });
    const f = s.app.registry.follow(ID)!;
    const first = f.start();
    s.app.registry.setManifest(BUILTIN);
    await first;
    expect(f.loaded).toBe(true);
    expect(f.currentView()).toEqual(viewOf(readFileSync(file, "utf8")));
  });
});

describe("errors", () => {
  it("a malformed line is counted and does not stop the session", async () => {
    append(file, { k: "new-kind" });
    writeFileSync(file, readFileSync(file, "utf8") + "{ broken\n");
    expect((await snapshot()).diagnostics).toMatchObject({ malformedLines: 1, unknownTypes: { "new-kind": 1 } });
  });

  // Root can read every file, so the error does not occur there.
  it.skipIf(process.getuid?.() === 0)("AC-09 a file that cannot be read gives the reason, and a later read gives the session", async () => {
    chmodSync(file, 0o000);
    const c = sse();
    const { reason } = (await c.first((e) => e.event === "failed")).data as { reason: string };
    expect(reason).toContain("permission");
    expect(reason).not.toContain(home);
    expect(c.events.filter(isSnapshot)).toEqual([]);
    const late = sse();
    await late.first((e) => e.event === "failed");
    chmodSync(file, 0o600);
    expect(fromLines((await c.first(isSnapshot, 8000)).data as Snapshot)).toEqual(fresh());
  }, 15_000);

  it("an error in the adapter answers 500 or drops one update, and the server goes on", async () => {
    let fail = false;
    const boom = <T>(v: T): T => {
      if (fail) throw new Error("adapter error");
      return v;
    };
    const open: Adapter["open"] = (e, m) => {
      const r = reader(fakeAdapter, e, m);
      return { ...r, view: () => boom(r.view()) };
    };
    await restart({ adapter: { ...fakeAdapter, open, readBlock: (l, b) => boom(fakeAdapter.readBlock(l, b)) } });
    const c = sse();
    const { blocks } = (await c.first(isSnapshot)).data as Snapshot;
    fail = true;
    append(file, { k: "user", text: "Lost for now" });
    await sleep(200);
    const r = await get(s.port, blockUrl(blocks[0]!));
    expect(r.status).toBe(500);
    expect(r.body).not.toContain(home);
    expect((await get(s.port, "/healthz")).status).toBe(200);
    fail = false;
    append(file, { k: "user", text: "After the error" });
    await until(() => c.events.some((e) => JSON.stringify(e.data).includes("After the error")));
    expect(fromLines(await snapshot())).toEqual(fresh());
  });
});

describe("confinement", () => {
  it("AC-10 a listed path that is not a session file in the sessions folder is not served", async () => {
    symlinkSync(join(home, "auth.json"), join(home, "sessions", "work-demo", "linked.jsonl"));
    writeFileSync(join(home, "outside.jsonl"), toText([{ k: "user", text: DECOY }]));
    for (const path of [join(home, "auth.json"), join(home, "outside.jsonl"), join(home, "sessions", "work-demo", "linked.jsonl")]) {
      const header = { ...viewOf("").session, id: "bad", live: "idle", lastActivity: "", contextTokens: null, contextPct: null, cost: null } satisfies SessionHeader;
      await restart({ adapter: { ...fakeAdapter, find: () => ({ header, path }) } });
      const r = await get(s.port, "/api/sessions/bad/stream");
      expect([path, r.status]).toEqual([path, 404]);
      expect(r.body).not.toContain(DECOY);
    }
    await restart({});
    expect((await get(s.port, "/api/sessions")).body).not.toMatch(/linked|decoy/);
  });

  it("AC-10 a session file that becomes a link to a credential file is not read", async () => {
    const c = sse();
    const { blocks } = (await c.first(isSnapshot)).data as Snapshot;
    renameSync(file, `${file}.old`);
    symlinkSync(join(home, "auth.json"), file);
    await sleep(300);
    for (const b of blocks) {
      const r = await get(s.port, blockUrl(b));
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(r.body).not.toContain(DECOY);
    }
    expect(JSON.stringify(c.events)).not.toContain(DECOY);
    expect(c.events.filter((e) => isDelta(e) || isSnapshot(e))).toHaveLength(1);
  });

  it("AC-10 in src, only the file ports, the static files, the version and the tailer open files", () => {
    const opens = /\b(openSync|readFileSync|createReadStream|readdirSync|opendirSync|readlinkSync|node:fs\/promises)\b/;
    const hits = readdirSync(join(REPO, "src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && opens.test(readFileSync(join(REPO, "src", f), "utf8")));
    expect(hits.sort()).toEqual(["core/store/fsport.ts", "core/tail/tailer.ts", "core/version.ts", "server/static.ts"]);
    // The tailer has a default opener for tests; the server passes the confined one.
    expect(readFileSync(join(REPO, "src/server/registry.ts"), "utf8")).toContain("open: this.store.open");
  });
});
