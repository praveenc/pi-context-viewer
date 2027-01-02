// @vitest-environment jsdom
// The page around the ledger: the session list, the header, the stream state and the open session.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ICONS } from "../../src/core/manifest/builtin.js";
import { headerFigures } from "../../src/core/header.js";
import type { SessionHeader } from "../../src/core/types.js";
import { snapshotOf } from "../../src/server/delta.js";
import { App } from "../../src/web/App.js";
import { Icon } from "../../src/web/components/Icon.js";
import { goHome } from "../../src/web/lib/api.js";
import { setState, type StreamEvent } from "../../src/web/lib/store.js";
import { viewOf } from "../helpers/fake-adapter.js";
import { toText } from "../helpers/store.js";

const view = viewOf(toText([{ k: "meta", title: "Demo session" }, { k: "user", text: "hello" }, { k: "reply", items: [{ kind: "text", text: "x".repeat(255) }], usd: 0.25 }]));
const header: SessionHeader = { id: "demo.session-1", live: "live", lastActivity: new Date().toISOString(), ...view.session, ...headerFigures(view) };

class FakeSource extends EventTarget {
  static readonly CLOSED = 2;
  static last: FakeSource;
  readyState = 1;
  constructor(readonly url: string) {
    super();
    FakeSource.last = this;
  }
  close(): void {
    this.readyState = 2;
  }
}
const send = (e: StreamEvent) => act(() => {
  FakeSource.last.dispatchEvent(new MessageEvent(e.kind, { data: JSON.stringify(e.data) }));
});

let sessions: SessionHeader[] = [];
beforeEach(() => {
  sessions = [header];
  vi.stubGlobal("EventSource", FakeSource);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => (fn(), 0));
  vi.stubGlobal("fetch", async (url: string) => new Response(JSON.stringify(url === "/api/sessions" ? { sessions } : { viewerVersion: "9.9.9", userError: "types: must be an array" })));
});
afterEach(() => {
  cleanup();
  goHome();
  setState({ sessions: [] });
  location.hash = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const status = () => screen.getByTestId("stream-status").textContent;

describe("the shell", () => {
  it("lists the sessions with model, context and cost, and says when there is none", async () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Pi context viewer");
    const row = (await screen.findByText("Demo session")).closest("tr")!;
    for (const text of ["demo-model", "demo-provider · thinking high", "10.00%", "$0.250"]) expect(row.textContent).toContain(text);
    expect((await screen.findByTestId("manifest-error")).textContent).toContain("types: must be an array");
    expect(screen.getByTestId("viewer-version").textContent).toBe("Version 9.9.9");
    cleanup();
    sessions = [];
    setState({ sessions: [] });
    render(<App />);
    expect(await screen.findByText(/No pi sessions were found/)).toBeTruthy();
  });

  it("opens a session from the list: loading, live, stale, and the views", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Demo session"));
    expect(FakeSource.last.url).toBe("/api/sessions/demo.session-1/stream");
    expect(location.hash).toBe("#/s/demo.session-1");
    expect(screen.getByTestId("loading")).toBeTruthy();
    send({ kind: "progress", data: { loadedBytes: 50, totalBytes: 100 } });
    expect(status()).toBe("Loading 50%");
    send({ kind: "snapshot", data: snapshotOf(header, view, 1) });
    expect(status()).toBe("Live");
    for (const name of ["Context window", "Requests", "Blocks", "Turns"]) expect(screen.getByRole("region", { name })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Demo session");
    expect(screen.getByTestId("session-meta").textContent).toMatch(/1 turn, 1 request.*100 tokens \(10\.00%\).*\$0\.250/);
    send({ kind: "heartbeat", data: { live: "idle", loading: false } });
    expect(status()).toBe("Idle");
    act(() => setState({ lastEventAt: performance.now() - 5000 }));
    await waitFor(() => expect(status()).toBe("Stale: no data for 2 s"));
    send({ kind: "heartbeat", data: { live: "live", loading: false } });
    expect(status()).toBe("Live");
  });

  it("counts one session as one session", async () => {
    render(<App />);
    await screen.findByText("Demo session");
    expect(screen.getByTestId("session-count").textContent).toBe("1 session");
    act(() => setState({ sessions: [header, { ...header, id: "demo.session-2", title: "Other" }] }));
    expect(screen.getByTestId("session-count").textContent).toBe("2 sessions");
    fireEvent.change(screen.getByTestId("session-search"), { target: { value: "Other" } });
    expect(screen.getByTestId("session-count").textContent).toBe("1 of 2 sessions");
    fireEvent.change(screen.getByTestId("session-search"), { target: { value: "" } });
  });

  it("a last activity that is not a date does not stop the page", () => {
    location.hash = "#/s/demo.session-1";
    render(<App />);
    send({ kind: "snapshot", data: snapshotOf({ ...header, lastActivity: "not a date" }, view, 1) });
    expect(screen.getByTestId("dashboard")).toBeTruthy();
    expect(screen.getByTestId("stream-status").parentElement!.textContent).toBe("Live");
  });

  it("says that the start time is unknown when no date can be read, and never 1970", async () => {
    sessions = [{ ...header, createdAt: "not a date", lastActivity: "not a date" }];
    render(<App />);
    const cell = await screen.findByTestId("session-started");
    expect([cell.textContent, cell.title]).toEqual(["Unknown", "Start time unknown"]);
    expect(cell.closest("tr")!.innerHTML).not.toMatch(/1970|1969|Invalid Date/);
    fireEvent.click(screen.getByText("Demo session"));
    send({ kind: "snapshot", data: snapshotOf(sessions[0]!, view, 1) });
    expect(screen.getByTestId("session-meta").textContent).toContain("Start time unknown");
    expect(screen.getByTestId("session-meta").innerHTML).not.toMatch(/1970|1969|Invalid Date/);
  });

  it("AC-20 says why a session cannot be read, and shows it when a later read works", () => {
    location.hash = "#/s/demo.session-1";
    render(<App />);
    send({ kind: "failed", data: { reason: "No permission." } });
    send({ kind: "heartbeat", data: { live: "live", loading: true } });
    expect(screen.getByRole("alert").textContent).toContain("No permission.");
    expect(screen.queryByTestId("loading")).toBeNull();
    expect(status()).toBe("Cannot read the session");
    send({ kind: "snapshot", data: snapshotOf(header, view, 1) });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(status()).toBe("Live");
  });

  it("AC-20 a link to a block that is not there says so, and closes", () => {
    location.hash = "#/s/demo.session-1?b=gone";
    render(<App />);
    send({ kind: "snapshot", data: snapshotOf(header, view, 1) });
    expect(screen.getByText("This block is no longer in the session.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close block details" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("opens a session from the address, and says when it does not exist", () => {
    location.hash = "#/s/no-such-session";
    render(<App />);
    act(() => {
      FakeSource.last.readyState = 2;
      FakeSource.last.dispatchEvent(new Event("error"));
    });
    expect(screen.getByTestId("missing").textContent).toContain("This session does not exist.");
    fireEvent.click(screen.getByText("Show all sessions"));
    expect(screen.getByTestId("picker")).toBeTruthy();
  });

  it("an address that is not a session id opens the list", () => {
    for (const hash of ["#/s/..%2Fauth", "#/s/../auth", "#/s/", "#/s/a/b", "#/s/.x"]) {
      location.hash = hash;
      render(<App />);
      expect(screen.getByTestId("picker"), hash).toBeTruthy();
      expect(screen.queryByTestId("stream-status"), hash).toBeNull();
      cleanup();
    }
  });

  it("AC-07 every icon that a manifest can name has a drawing", () => {
    const path = (name: string) => render(<Icon name={name} />).container.querySelector("path")!.getAttribute("d");
    const fallback = path("no-such-icon");
    expect(ICONS.filter((n) => n !== "help" && path(n) === fallback)).toEqual([]);
  });
});
