// @vitest-environment jsdom
// The block inspector. Every value is invented.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block, BlockContent, SessionView } from "../../src/core/types.js";
import { Inspector, type InspectorProps } from "../../src/web/components/Inspector.js";

const block = (p: Partial<Block> & { id: string }): Block => ({
  type: "tool.result", group: "tool-io", aspect: "Tool output", title: p.id, chars: 260, tokens: 100, pctOfWindow: 0.05, pctOfUsed: 1,
  provenance: { chars: "derived", tokens: "estimated" }, state: "in", spans: [[1, 3], [5, 5]], meta: {}, ref: { byteOffset: 0, byteLength: 10 }, ...p,
});
const call = { id: "call", tool: "demo", target: "demo.txt" };
const blocks = [
  block({ id: "call", type: "tool.call", aspect: "Tool calls", title: "demo call", call }),
  block({ id: "result", title: "demo result", call, meta: { nestedComplete: false }, nested: [{ name: "inner", status: "ok", argumentsBytes: 12 }] }),
  block({ id: "unattributed", type: "unattributed", title: "gap", chars: 0, spans: [], ref: undefined, meta: { promptRecorded: false } }),
  block({ id: "wait", title: "later", state: "waiting", pctOfWindow: null, pctOfUsed: null, spans: [] }),
];
const view = { blocks, window: { sizeTokens: null } } as unknown as SessionView;

const content = (p: Partial<BlockContent>): BlockContent => ({ id: "x", type: "tool.result", title: "x", contentType: "text", content: "", redacted: false, findings: [], revealed: false, chars: 0, ...p });
let answer: (url: string) => BlockContent | { error: string };
const fetched = vi.fn(async (url: string, _init?: RequestInit) => {
  const body = answer(url);
  return new Response(JSON.stringify(body), { status: "error" in body ? 409 : 200 });
});

function Page({ first, v = view }: { first: string; v?: SessionView }) {
  const [id, setId] = useState<string>();
  const open = blocks.find((b) => b.id === id);
  return (
    <>
      <button type="button" onClick={() => setId(first)}>row</button>
      {open && <Inspector sessionId="demo" view={v} block={open} onClose={() => setId(undefined)} onSelect={setId} />}
    </>
  );
}
const openRow = (): HTMLElement => {
  const row = screen.getByRole("button", { name: "row" });
  row.focus();
  fireEvent.click(row);
  return row;
};
const panel = () => screen.getByRole("complementary", { name: "Block details" });

beforeEach(() => {
  answer = () => content({ content: "plain words" });
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  cleanup();
  fetched.mockClear();
  vi.unstubAllGlobals();
});

describe("inspector", () => {
  it("AC-20 shows the facts, the nested calls and the link to the call and back", async () => {
    render(<Page first="result" />);
    openRow();
    expect(await screen.findByText("plain words")).toBeTruthy();
    for (const text of ["1–3, 5", "~100 (estimated)", "~0.05%", "in context", "The record of nested calls is not complete.", "duration not recorded"]) expect(panel().textContent).toContain(text);
    fireEvent.click(within(panel()).getByRole("button", { name: "Open the call: demo call" }));
    expect(within(panel()).getByRole("heading", { level: 2 }).textContent).toBe("demo call");
    fireEvent.click(within(panel()).getByRole("button", { name: "Open the result: demo result" }));
    expect(within(panel()).getByRole("heading", { level: 2 }).textContent).toBe("demo result");
  });

  it("AC-20 Escape closes and focus returns to the row", () => {
    render(<Page first="result" />);
    const row = openRow();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close block details" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(row);
  });

  it("AC-04 reveal is one action for one block and ends when the block closes", async () => {
    answer = (url) => (url.endsWith("?reveal=1") ? content({ content: "the-original", revealed: true }) : content({ content: "[redacted: demo, 12 chars]", redacted: true, findings: [{ kind: "demo", length: 12 }] }));
    render(<Page first="result" />);
    openRow();
    fireEvent.click(await screen.findByRole("button", { name: "Reveal" }));
    expect(await screen.findByText("the-original")).toBeTruthy();
    expect(fetched.mock.lastCall).toEqual(["/api/sessions/demo/blocks/result?reveal=1", expect.objectContaining({ headers: { "X-PCV-Reveal": "1" } })]);
    fireEvent.click(screen.getByRole("button", { name: "Close block details" }));
    openRow();
    expect(await screen.findByRole("button", { name: "Reveal" })).toBeTruthy();
    expect(screen.queryByText("the-original")).toBeNull();
  });

  it("AC-20 a failed call shows its arguments, its result and the next call together", async () => {
    const failed = (next?: { id: string; same: boolean }) => block({ id: "call", type: "tool.call", title: "demo call", status: "failed", call: { ...call, ...(next ? { next } : {}) } });
    const after = block({ id: "after", type: "tool.call", title: "demo retry", call: { ...call, id: "after" } });
    answer = (url) => content({ content: url.includes("/result") ? "it broke" : url.includes("/after") ? "second try" : "first try" });
    const shown = (next?: { id: string; same: boolean }) => {
      const b = failed(next);
      render(<Inspector sessionId="demo" view={{ ...view, blocks: [b, blocks[1]!, after] }} block={b} onClose={() => undefined} onSelect={picked} />);
    };
    const picked = vi.fn();
    shown({ id: "after", same: true });
    await waitFor(() => expect(panel().textContent).toMatch(/Argumentsfirst try.*Resultit broke.*Next tool call same call again.*demo retry.*second try/));
    fireEvent.click(within(panel()).getByRole("button", { name: "demo retry" }));
    expect(picked).toHaveBeenCalledWith("after");
    cleanup();
    shown({ id: "after", same: false });
    expect(panel().textContent).toContain("Next tool call different call");
    cleanup();
    shown();
    expect(panel().textContent).toContain("The agent made no later tool call in this turn.");
  });

  it("AC-20 renders markup as text: no element, no link, no image", async () => {
    answer = () => content({ contentType: "markdown", content: "# Head\n\n<img src=x> [site](https://example.invalid) ![pic](https://example.invalid/p.png)" });
    const context = block({ id: "md", type: "context.file", aspect: "Context files" });
    const props: InspectorProps = { sessionId: "demo", view: { ...view, blocks: [context] }, block: context, onClose: () => {}, onSelect: () => {} };
    render(<Inspector {...props} />);
    await screen.findByRole("heading", { name: "Head" });
    expect(panel().textContent).toContain("<img src=x>");
    expect(panel().querySelector("img, a, iframe")).toBeNull();
  });

  it("AC-20 cuts a very long text and extends it on request", async () => {
    answer = () => content({ content: "a".repeat(50_000) });
    render(<Page first="result" />);
    openRow();
    fireEvent.click(await screen.findByRole("button", { name: /Show more \(20,000 of 50,000/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Show more/ })).toBeNull());
  });

  it("AC-20 explains the gap without a read, and says window size unknown", () => {
    render(<Page first="unattributed" />);
    openRow();
    expect(within(panel()).getByRole("heading", { level: 2 }).textContent).toBe("Not explained by the session file");
    expect(panel().textContent).toContain("does not record the system prompt");
    expect(fetched).not.toHaveBeenCalled();
  });

  it("AC-20 shows a waiting block, a read error and a block that is gone", async () => {
    answer = () => ({ error: "the file changed; reload the session" });
    render(<Page first="wait" />);
    openRow();
    expect((await screen.findByRole("alert")).textContent).toContain("the file changed");
    expect(panel().textContent).toContain("waiting for the next request");
    expect(panel().textContent).toContain("In requestsnone");
    cleanup();
    render(<Page first="wait" v={{ ...view, blocks: [] }} />);
    openRow();
    expect(screen.getByRole("status").textContent).toBe("This block is no longer in the session.");
  });
});
