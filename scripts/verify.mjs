// Adapted from kirocli-context-viewer, commit a79a45d. Copyright (c) 2026 Praveen Chamarthi. MIT License.
// The gate: type check, lint, tests and build, then a summary per criterion under evidence/.
// Usage:
//   node scripts/verify.mjs                      every step, then evidence/summary.{json,md}
//   node scripts/verify.mjs --part static|unit|e2e   one part only, with no summary (e2e builds first)
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EV = join(ROOT, "evidence");
const bin = (n) => join(ROOT, "node_modules", ".bin", n);

const args = process.argv.slice(2);
const part = args[0] === "--part" ? args[1] : null;
if (args.length > 0 && !(args.length === 2 && ["static", "unit", "e2e"].includes(part))) {
  console.error("usage: node scripts/verify.mjs [--part static|unit|e2e]");
  process.exit(2);
}

const steps = [];
function run(name, cmd, cmdArgs) {
  const t0 = Date.now();
  console.log(`> ${name}`);
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: "inherit" });
  const ok = r.status === 0;
  steps.push({ name, ok, ms: Date.now() - t0, note: ok ? "" : r.error ? String(r.error.message) : `exit ${r.status}` });
}

mkdirSync(EV, { recursive: true });
if (part === null || part === "static") {
  run("tsc", bin("tsc"), ["-p", "tsconfig.json", "--noEmit"]);
  run("eslint", bin("eslint"), ["."]);
}
if (part === null || part === "unit") {
  rmSync(join(EV, "vitest.json"), { force: true });
  run("vitest", bin("vitest"), ["run", "--reporter=default", "--reporter=json", "--outputFile.json=evidence/vitest.json"]);
}
if (part === null || part === "e2e") {
  run("build", "npm", ["run", "build"]);
  rmSync(join(EV, "playwright.json"), { force: true });
  run("e2e", bin("playwright"), ["test"]);
}

console.log("\nSteps");
for (const s of steps) console.log(`  ${s.ok ? "pass" : "FAIL"}  ${s.name.padEnd(8)} ${(s.ms / 1000).toFixed(1)} s${s.note ? `  ${s.note}` : ""}`);
const stepsOk = steps.every((s) => s.ok);
if (part !== null) {
  console.log(`Part: ${part}   Result: ${stepsOk ? "PASS" : "FAIL"}`);
  process.exit(stepsOk ? 0 : 1);
}

// --- one row per criterion ---
let report = null;
try {
  report = JSON.parse(readFileSync(join(EV, "vitest.json"), "utf8"));
} catch {
  // the vitest step failed before it wrote a report
}
const tests = (report?.testResults ?? []).flatMap((f) => f.assertionResults.map((a) => ({ name: [...a.ancestorTitles, a.title].join(" "), status: a.status })));
let browser = null;
try {
  browser = JSON.parse(readFileSync(join(EV, "playwright.json"), "utf8"));
} catch {
  // the e2e step failed before it wrote a report
}
const specs = (suite) => [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(specs)];
for (const spec of (browser?.suites ?? []).flatMap(specs)) {
  for (const t of spec.tests) tests.push({ name: spec.title, status: t.status === "expected" ? "passed" : t.status });
}
const stepOk = (n) => steps.find((s) => s.name === n)?.ok === true;
const rows = JSON.parse(readFileSync(join(ROOT, "scripts", "criteria.json"), "utf8")).map((c) => {
  const mine = tests.filter((t) => (t.name.match(/AC-\d{2}/g) ?? []).includes(c.id));
  const passed = mine.filter((t) => t.status === "passed").length;
  // A skipped test is not a pass.
  let result = mine.length === 0 ? "no test" : passed === mine.length ? "passed" : "failed";
  if (c.id === "AC-01" && !(stepOk("tsc") && stepOk("eslint"))) result = "failed";
  return { ...c, result, passed, total: mine.length };
});
const ok = stepsOk && rows.every((r) => r.result === "passed");
const noId = tests.filter((t) => !/AC-\d{2}/.test(t.name)).length;
const summary = { date: new Date().toISOString(), node: process.version, ok, steps, criteria: rows, tests: { total: tests.length, withoutCriterion: noId } };
writeFileSync(join(EV, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
writeFileSync(
  join(EV, "summary.md"),
  [
    "# pi-context-viewer verification summary",
    "",
    `- Date: ${summary.date}`,
    `- Node: ${summary.node}`,
    `- Overall: ${ok ? "PASS" : "FAIL"}`,
    `- Tests: ${tests.length}, of which ${noId} name no criterion`,
    "",
    "| Step | Result | Duration | Note |",
    "|---|---|---|---|",
    ...steps.map((s) => `| ${s.name} | ${s.ok ? "pass" : "fail"} | ${(s.ms / 1000).toFixed(1)} s | ${s.note} |`),
    "",
    "| Id | Criterion | Result | Tests |",
    "|---|---|---|---|",
    ...rows.map((r) => `| ${r.id} | ${r.text} | ${r.result} | ${r.passed}/${r.total} |`),
    "",
  ].join("\n"),
);
console.log("\nCriteria");
for (const r of rows) console.log(`  ${r.id}  ${r.result.padEnd(8)} ${r.passed}/${r.total}  ${r.text}`);
console.log(`\nTests: ${tests.length} total, ${noId} without a criterion id\nResult: ${ok ? "PASS" : "FAIL"}   Summary: evidence/summary.md`);
process.exit(ok ? 0 : 1);
