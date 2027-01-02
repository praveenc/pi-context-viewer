import { appendFileSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { FAILED_ID } from "../helpers/failed-calls.js";
import { expect, FIXTURES, golden, region, test, tokens } from "./harness.js";

const GAP = "Not explained by the session file";
const pct = (p: number) => `${p.toFixed(2)}%`;

for (const fixture of ["f01-plain", "f12-scale", "f18-cost", "f24-last-unknown", "f25-no-size", "f26-cost-unknown"]) {
  test(`AC-20 headline, waiting tokens and gap of ${fixture}`, async ({ page, pcv }) => {
    const g = golden(fixture);
    const w = g.window;
    await pcv.open(page, fixture);
    const head = region(page, "Context window");
    await expect(head).toContainText(tokens(w.usedTokens, !w.usageKnown), { useInnerText: true });
    if (w.sizeTokens === null) {
      await expect(head).toContainText("window size unknown", { useInnerText: true });
      await expect(head).not.toContainText("%", { useInnerText: true });
    } else {
      await expect(head).toContainText(tokens(w.sizeTokens), { useInnerText: true });
      if (w.usagePercentage !== null) await expect(head).toContainText(pct(w.usagePercentage), { useInnerText: true });
    }
    await expect(head).toContainText("waiting for the next request", { useInnerText: true });
    await expect(head).toContainText(tokens(w.waitingTokens), { useInnerText: true });
    const gap = g.blocks.find((b) => b.type === "unattributed");
    const row = region(page, "Blocks").getByRole("button", { name: GAP });
    if (gap) {
      await expect(head).toContainText(GAP, { useInnerText: true });
      await expect(head).toContainText(tokens(gap.tokens), { useInnerText: true });
      await expect(row).toHaveCount(1);
    } else {
      await expect(row).toHaveCount(0);
      await expect(head).toContainText("not recorded", { useInnerText: true });
    }
  });
}

for (const fixture of ["f01-plain", "f24-last-unknown"]) {
  test(`AC-20 the waiting blocks of ${fixture} are listed`, async ({ page, pcv }) => {
    const waiting = golden(fixture).blocks.filter((b) => b.state === "waiting").length;
    await pcv.open(page, fixture);
    const blocks = region(page, "Blocks");
    await blocks.getByRole("button", { name: `Waiting ${waiting}` }).click();
    // The header row is one more.
    await expect(blocks.getByRole("row")).toHaveCount(waiting + 1);
    await expect(blocks.getByRole("row").filter({ hasText: "waiting" })).toHaveCount(waiting);
  });
}

test("AC-20 an unrecorded cost reads not recorded", async ({ page, pcv }) => {
  const g = golden("f26-cost-unknown");
  expect(g.turns.filter((t) => t.cost === null).length).toBeGreaterThan(0);
  await pcv.open(page, "f26-cost-unknown");
  const turns = region(page, "Turns");
  await expect(turns).toContainText("not recorded");
  // Turn 3 has a recorded cost of 0. No other turn may show one.
  expect((await turns.innerText()).match(/\$0(\.0+)?(?![\d.])/g) ?? []).toHaveLength(g.turns.filter((t) => t.cost === 0).length);
});

test("AC-20 a cost that the provider reported has no \"~\"", async ({ page, pcv }) => {
  await pcv.open(page, "f18-cost");
  const turns = region(page, "Turns");
  // The last reply of f18-cost has a cost from the provider. The session total has estimates too.
  await expect(turns.getByText("$0.320", { exact: true })).toHaveAttribute("data-tip", "Reported by the provider");
  await expect(region(page, "Context window")).toContainText("~$");
});

test("AC-20 a cache read count that the provider estimated has a mark", async ({ page, pcv }) => {
  const at = golden("f11-percent").requests.find((u) => (u.cacheRead ?? 0) > 0)!;
  await pcv.open(page, "f11-percent");
  const turns = region(page, "Turns");
  const closed = turns.locator("button[aria-expanded=false]");
  for (let n = await closed.count(); n > 0; n--) await closed.first().click();
  await turns.getByRole("button", { name: `Show request ${at.request}`, exact: true }).click();
  await expect(page.getByTestId("as-of")).toContainText(new RegExp(`cache read ${tokens(at.cacheRead!, true).source}`), { useInnerText: true });
});

test("AC-20 a block opens and closes with the keyboard", async ({ page, pcv }) => {
  await pcv.open(page, "f01-plain");
  const row = region(page, "Blocks").getByRole("button", { name: GAP });
  await row.focus();
  await page.keyboard.press("Enter");
  const details = page.getByRole("complementary", { name: "Block details" });
  await expect(details).toBeVisible();
  await expect(details).toContainText(GAP);
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await expect(row).toBeFocused();
});

test("AC-20 the gap of an earlier request opens with the keyboard, and Back and Forward work", async ({ page, pcv }) => {
  await pcv.open(page, "f07-edits");
  const slider = page.getByRole("slider", { name: "Request on show" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuenow", "1");
  const row = region(page, "Blocks").getByRole("button", { name: GAP });
  await row.focus();
  await page.keyboard.press("Enter");
  const details = page.getByRole("complementary", { name: "Block details" });
  await expect(details.locator("dl.kv > div").filter({ hasText: "In requests" })).toContainText("1");
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  await expect(row).toBeFocused();
  await page.goBack();
  await expect(details).toBeVisible();
  await page.goBack();
  await expect(details).toBeHidden();
  await page.goForward();
  await expect(details).toBeVisible();
  // A new load of the link shows the same gap.
  await page.reload();
  await expect(details).toBeVisible();
  await expect(slider).toHaveAttribute("aria-valuenow", "1");
});

test("AC-20 a failed bash call says how the command ended, not what it printed first", async ({ page, pcv }) => {
  await pcv.open(page, FAILED_ID);
  await region(page, "Blocks").getByRole("button", { name: /npm test; grep/ }).first().click();
  const details = page.getByRole("complementary", { name: "Block details" });
  const why = details.locator("dl.kv > div").filter({ hasText: "Why it failed" });
  await expect(why).toContainText("Command exited with code 1");
  await expect(why).toContainText("exit 1, has output");
  await expect(details.locator("dl.kv > div").filter({ hasText: "Status" })).toContainText("failed");
  await expect(why).not.toContainText("12 checks pass");
});

test("AC-20 an edit before a compaction keeps its mark in the chart", async ({ page, pcv }) => {
  await pcv.open(page, "f07-edits");
  await expect(page.locator('[data-testid="chart-event"][data-kind="edit"]')).toHaveCount(3);
  await expect(page.locator('[data-testid="chart-event"][data-kind="compact"]')).toHaveCount(1);
  const slider = page.getByRole("slider", { name: "Request on show" });
  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuenow", "6");
  await expect(page.getByTestId("as-of")).toContainText("2 blocks left the context");
});

test("AC-20 a failed-call mark and the failed count of a turn open the call, also from the keyboard", async ({ page, pcv }) => {
  await pcv.open(page, FAILED_ID);
  const details = page.getByRole("complementary", { name: "Block details" });
  const slider = page.getByRole("slider", { name: "Request on show" });
  await page.getByTestId("chart-event").nth(2).click();
  await expect(slider).toHaveAttribute("aria-valuenow", "3");
  await expect(details).toContainText("bash: sleep 90");
  await page.keyboard.press("Escape");
  await expect(slider).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Tab");
  const fact = page.getByTestId("as-of").getByRole("button", { name: "bash: tail -f demo.log" });
  await expect(fact).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(details).toContainText("bash: tail -f demo.log");
  await page.keyboard.press("Escape");
  await expect(fact).toBeFocused();
  const count = region(page, "Turns").getByRole("button", { name: /^8 failed/ });
  await count.focus();
  await page.keyboard.press("Enter");
  await expect(details).toContainText("bash: npm test; grep -c nothing notes.md");
  await page.keyboard.press("Escape");
  await expect(count).toBeFocused();
});

test("AC-20 the failed calls panel lists each failed call and opens it", async ({ page, pcv }) => {
  await pcv.open(page, "f01-plain");
  await expect(region(page, "Failed calls")).toHaveCount(0);
  await pcv.open(page, FAILED_ID);
  const panel = region(page, "Failed calls");
  await expect(panel.getByTestId("failed-row")).toHaveCount(8);
  await expect(panel.getByTestId("failed-row").first()).toContainText("exit 1, has output");
  await expect(panel.getByTestId("failed-row").nth(1)).toContainText("Command exited with code 1");
  const details = page.getByRole("complementary", { name: "Block details" });
  await panel.getByTestId("failed-row").nth(2).getByText("Command timed out").click();
  await expect(details).toContainText("bash: sleep 90");
  await page.keyboard.press("Escape");
  const name = panel.getByRole("button", { name: "sleep 90" });
  await expect(name).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(details).toContainText("bash: tail -f demo.log");
});

test("AC-22 the failed calls panel shows the cause, and the writer of a race", async ({ page, pcv }) => {
  const g = golden("f30-race");
  const calls = g.blocks.filter((b) => b.type === "tool.call" && b.cause);
  await pcv.open(page, "f30-race");
  const rows = region(page, "Failed calls").getByTestId("failed-row");
  await expect(rows).toHaveCount(calls.length);
  const races = rows.filter({ has: page.locator('[data-cause="race"]') });
  await expect(races).toHaveCount(calls.filter((b) => b.cause === "race").length);
  await expect(races.first().getByTestId("failed-cause")).toHaveText("race · bash");
  // The tip is the text that the tooltip shows. A hover can scroll the row, and a scroll hides the tooltip.
  await expect(races.first().getByTestId("failed-cause").locator("[data-tip]")).toHaveAttribute("data-tip", /Written by bash: /);
});

test("AC-24 the headline shows the wasted requests, and the chart marks each one", async ({ page, pcv }) => {
  const { wasted, requests } = golden("f30-race");
  expect(wasted.requests).toBeGreaterThan(0);
  await pcv.open(page, "f30-race");
  const head = region(page, "Context window");
  await expect(head).toContainText(tokens(wasted.tokens), { useInnerText: true });
  await expect(head).toContainText(`in ${wasted.requests} requests (${pct(wasted.share!)})`, { useInnerText: true });
  await expect(page.locator('[data-testid="chart-event"][data-kind="repeat"]').first()).toBeVisible();
  const marked = requests.filter((r) => r.wasted).map((r) => `Request ${r.request}, wasted request`);
  const tips = await page.getByTestId("chart-event").evaluateAll((els) => els.map((e) => e.getAttribute("data-tip") ?? "").join("\n"));
  for (const m of marked) expect(tips).toContain(m);
  await pcv.open(page, "f01-plain");
  await expect(head.locator(".kpi").filter({ hasText: "Wasted requests" })).toContainText("None");
});

test("AC-25 the growth of a request: only its added blocks, largest first", async ({ page, pcv }) => {
  const g = golden("f01-plain");
  const added = g.blocks.filter((b) => b.type !== "unattributed" && b.spans.some(([from]) => from === 2));
  expect(added.length).toBeGreaterThan(0);
  await pcv.open(page, "f01-plain");
  await page.getByRole("slider", { name: "Request on show" }).focus();
  await page.keyboard.press("End");
  const blocks = region(page, "Blocks");
  await blocks.getByTestId("added-filter").click();
  await expect(blocks.getByTestId("added-filter")).toHaveAttribute("aria-pressed", "true");
  await expect(blocks.getByTestId("table-row")).toHaveCount(added.length);
  const shown = await blocks.getByTestId("table-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-block")));
  expect(new Set(shown)).toEqual(new Set(added.map((b) => b.id)));
});

test("AC-20 a failed call shows its result and the next call of the agent", async ({ page, pcv }) => {
  await pcv.open(page, FAILED_ID);
  const rows = region(page, "Failed calls").getByTestId("failed-row");
  const details = page.getByRole("complementary", { name: "Block details" });
  await rows.first().click();
  await expect(details).toContainText("12 checks pass");
  await expect(details.getByRole("heading", { name: /^Next tool call/ })).toContainText("different call");
  await page.keyboard.press("Escape");
  await rows.last().click();
  await expect(details.getByRole("heading", { name: /^Next tool call/ })).toContainText("same call again");
  await details.getByRole("button", { name: "edit: /work/demo/b.md", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(details.getByRole("heading", { name: /^Next tool call/ })).toHaveCount(0);
});

test("AC-20 an appended request updates the headline", async ({ page, ownPcv }) => {
  await ownPcv.open(page, "f01-plain");
  const head = region(page, "Context window");
  await expect(head).toContainText(tokens(golden("f01-plain").window.usedTokens), { useInnerText: true });
  const file = ownPcv.file("f01-plain");
  const last = JSON.parse(readFileSync(file, "utf8").trimEnd().split("\n").at(-1)!) as { id: string };
  const at = "2026-01-01T10:00:00.000Z";
  const usage = { input: 5000, output: 10, cacheRead: 0, cacheWrite: 0, contextPercent: 2.5, cost: { input: 0.01, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.01 } };
  const lines = [
    { type: "message", id: "b0000001", parentId: last.id, timestamp: at, message: { role: "user", content: "One more invented question." } },
    { type: "message", id: "b0000002", parentId: "b0000001", timestamp: at, message: { role: "assistant", content: "Done.", provider: "provider-x", api: "api-x", model: "model-a", stopReason: "stop", usage } },
  ];
  appendFileSync(file, lines.map((l) => JSON.stringify(l) + "\n").join(""));
  await expect(head).toContainText(tokens(5000), { useInnerText: true });
  await expect(head).toContainText("2.50%", { useInnerText: true });
});

for (const fixture of FIXTURES) {
  test(`AC-20 ${fixture} opens with no console error and no outside request`, async ({ page, pcv }) => {
    await pcv.open(page, fixture);
    for (const name of ["Requests", "Blocks", "Turns"] as const) await expect(region(page, name)).toBeVisible();
  });
}

for (const width of [1280, 1920]) {
  test(`AC-20 no horizontal page scroll at ${width} wide`, async ({ page, pcv }) => {
    await page.setViewportSize({ width, height: 900 });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.goto(pcv.url);
    await expect(page.getByRole("region", { name: "Sessions" }).getByRole("row").nth(1)).toBeVisible();
    expect(await fits(), "session list").toBeLessThanOrEqual(0);
    for (const fixture of ["f01-plain", "f07-edits", "f17-skills-files", "f21-children", FAILED_ID]) {
      await pcv.open(page, fixture);
      await expect(region(page, "Turns")).toBeVisible();
      expect(await fits(), fixture).toBeLessThanOrEqual(0);
    }
    await region(page, "Blocks").getByRole("button", { name: GAP }).click();
    await expect(page.getByRole("complementary", { name: "Block details" })).toBeVisible();
    expect(await fits(), "with the inspector open").toBeLessThanOrEqual(0);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`AC-20 no serious accessibility violation in ${colorScheme}`, async ({ page, pcv }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const check = async (what: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect.soft(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(", ")}`), what).toEqual([]);
    };
    await page.goto(pcv.url);
    await expect(page.getByRole("region", { name: "Sessions" }).getByRole("row").nth(1)).toBeVisible();
    await check("session list");
    for (const fixture of ["f01-plain", "f04-compaction", "f26-cost-unknown", FAILED_ID]) {
      await pcv.open(page, fixture);
      await expect(region(page, "Turns")).toBeVisible();
      await check(fixture);
    }
    await pcv.open(page, "f01-plain");
    await region(page, "Blocks").getByRole("button", { name: GAP }).click();
    await expect(page.getByRole("complementary", { name: "Block details" })).toBeVisible();
    await check("inspector");
  });
}
