import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/analyze.js";
import { CASES, REFERENCE_NOW, toRequest, loginDate } from "../examples/labelled-requests.js";
import { runCases } from "../scripts/risk-report.js";

const now = Date.parse(REFERENCE_NOW);

test("the labelled set covers every level", () => {
  const levels = new Set(CASES.map((c) => c.expect.level));
  assert.deepEqual([...levels].sort(), ["critical", "high", "low", "medium"]);
});

test("the labelled set has at least 15 cases", () => {
  assert.ok(CASES.length >= 15, `only ${CASES.length} cases`);
});

test("every case name is unique", () => {
  const names = CASES.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
});

for (const item of CASES) {
  test(`labelled case: ${item.name}`, () => {
    const result = analyze(toRequest(item), now);
    assert.equal(result.score, item.expect.score, "score");
    assert.equal(result.level, item.expect.level, "level");
    assert.equal(result.requiredApprovals, item.expect.approvals, "approvers");
    assert.deepEqual(result.findings.map((f) => f.id), item.expect.findings, "findings");
    assert.ok(result.explanation.length > 0, "every result should explain itself");
  });
}

test("the report agrees with every case", () => {
  const rows = runCases();
  const failed = rows.filter((row) => row.problems.length);
  assert.deepEqual(failed.map((row) => `${row.name}: ${row.problems.join("; ")}`), []);
});

test("loginDate counts back from the fixed reference date", () => {
  assert.equal(loginDate(0), "2026-01-01");
  assert.equal(loginDate(1), "2025-12-31");
  assert.equal(loginDate(200), "2025-06-15");
});

test("the same case always scores the same, twice in a row", () => {
  const item = CASES.find((c) => c.name === "contractor-everything-wrong");
  const first = analyze(toRequest(item), now);
  const second = analyze(toRequest(item), now);
  assert.deepEqual(first, second);
});
