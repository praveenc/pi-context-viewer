import { expect, FIXTURES, sessionId, test } from "./harness.js";

test("the session list shows every fixture session", async ({ page, pcv }) => {
  await page.goto(pcv.url);
  const list = page.getByRole("region", { name: "Sessions" });
  for (const f of FIXTURES) await expect(list.getByRole("row").filter({ hasText: sessionId(f) }), f).toHaveCount(1);
});

test("AC-20 a child session is listed below its parent", async ({ page, pcv }) => {
  const parent = sessionId("f21-children");
  const name = "2026-01-21T09-00-00-000Z_00000000-0000-4000-8000-000000000021";
  const child = sessionId("f21-children", `--work-demo--/${name}/run-0/child.jsonl`);
  const grandchild = sessionId("f21-children", `--work-demo--/${name}/run-0/child/run-0/grandchild.jsonl`);
  await page.goto(pcv.url);
  const rows = page.getByRole("region", { name: "Sessions" }).getByRole("row");
  await expect(rows.filter({ hasText: child })).toHaveCount(1);
  const text = await rows.allInnerTexts();
  // The id of the row is its own text. Ids that contain each other do not occur in the fixtures.
  const at = (id: string) => text.findIndex((t) => t.split(/\s+/).includes(id));
  expect(at(child), "child below parent").toBe(at(parent) + 1);
  expect(at(grandchild), "grandchild below child").toBe(at(child) + 1);
});
