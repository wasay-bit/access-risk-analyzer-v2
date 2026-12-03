import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseCsv, rowToRequest, scoreHistory, backtest } from "../src/backtest.js";

const historyPath = fileURLToPath(new URL("../data/history.csv", import.meta.url));

// ---- The CSV reader --------------------------------------------------------

test("parseCsv reads plain rows", () => {
  const rows = parseCsv("a,b\n1,2\n3,4\n");
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { a: "1", b: "2" });
  assert.deepEqual(rows[1], { a: "3", b: "4" });
});

test("parseCsv keeps commas inside quotes and unescapes doubled quotes", () => {
  const rows = parseCsv('id,note\n1,"hello, world"\n2,"say ""hi"""\n');
  assert.equal(rows[0].note, "hello, world");
  assert.equal(rows[1].note, 'say "hi"');
});

test("parseCsv copes with CRLF and a missing final newline", () => {
  const rows = parseCsv("a,b\r\n1,2\r\n3,4");
  assert.equal(rows.length, 2);
  assert.equal(rows[1].b, "4");
});

test("parseCsv keeps an empty field as an empty string", () => {
  const rows = parseCsv("a,b,c\n1,,3\n");
  assert.equal(rows[0].b, "");
});

// ---- Row to request --------------------------------------------------------

test("an empty duration means no end date", () => {
  const req = rowToRequest({ durationDays: "", roles: "repo-read" });
  assert.equal(req.durationDays, null);
});

test("a duration is read as a number", () => {
  assert.equal(rowToRequest({ durationDays: "30", roles: "a" }).durationDays, 30);
});

test("roles are split on semicolons", () => {
  assert.deepEqual(rowToRequest({ roles: "repo-read;repo-write", durationDays: "1" }).requestedRoles, [
    "repo-read",
    "repo-write",
  ]);
});

// ---- The comparison --------------------------------------------------------

const fixture = [
  // Approved by one person, analyzer says one: agree.
  { id: "A", date: "2025-03-01", requester: "u1", jobTitle: "Software Engineer", employmentType: "employee", roles: "repo-read", durationDays: "30", lastLogin: "2025-02-25", approver: "u2", justification: "A perfectly ordinary reason for access.", decision: "approved", reviewers: "1" },
  // Approved by one person, analyzer wants two (privileged): under-routed.
  { id: "B", date: "2025-03-01", requester: "u1", jobTitle: "Software Engineer", employmentType: "employee", roles: "db-admin", durationDays: "30", lastLogin: "2025-02-25", approver: "u2", justification: "A perfectly ordinary reason for access.", decision: "approved", reviewers: "1" },
  // Escalated to two, analyzer wants two: agree.
  { id: "C", date: "2025-03-01", requester: "u1", jobTitle: "Software Engineer", employmentType: "employee", roles: "db-admin", durationDays: "30", lastLogin: "2025-02-25", approver: "u2", justification: "A perfectly ordinary reason for access.", decision: "escalated", reviewers: "2" },
  // Denied, and the analyzer called it low: a miss.
  { id: "D", date: "2025-03-01", requester: "u1", jobTitle: "Software Engineer", employmentType: "employee", roles: "repo-read", durationDays: "30", lastLogin: "2025-02-25", approver: "u2", justification: "A perfectly ordinary reason for access.", decision: "denied", reviewers: "1" },
];

test("the backtest counts agreement, under-routing and misses", () => {
  const result = backtest(fixture);
  assert.equal(result.total, 4);
  assert.deepEqual(result.decisions, { approved: 2, escalated: 1, denied: 1 });
  // Denied requests are left out of the routing comparison.
  assert.equal(result.routing.reviewed, 3);
  assert.equal(result.routing.agree, 2);
  assert.equal(result.routing.underRouted, 1);
  assert.equal(result.routing.overRouted, 0);
  assert.deepEqual(result.routing.underRoutedCases.map((c) => c.id), ["B"]);
  assert.equal(result.denials.total, 1);
  assert.deepEqual(result.denials.missed.map((m) => m.id), ["D"]);
});

test("a request is scored against its own date, not today", () => {
  const [scored] = scoreHistory([
    { id: "X", date: "2025-06-01", requester: "u1", jobTitle: "Software Engineer", employmentType: "employee", roles: "repo-read", durationDays: "30", lastLogin: "2025-05-30", approver: "u2", justification: "A perfectly ordinary reason for access.", decision: "approved", reviewers: "1" },
  ]);
  assert.deepEqual(scored.findings, [], "a login two days earlier must not count as dormant");
});

// ---- The real history file -------------------------------------------------

const historyRows = parseCsv(await readFile(historyPath, "utf8"));

test("the history file has 60 rows and the expected columns", () => {
  assert.equal(historyRows.length, 60);
  for (const column of ["id", "date", "requester", "jobTitle", "roles", "decision", "reviewers"]) {
    assert.ok(column in historyRows[0], `missing column ${column}`);
  }
});

test("every history row has a decision the backtest understands", () => {
  for (const row of historyRows) {
    assert.ok(["approved", "escalated", "denied"].includes(row.decision), `${row.id} has decision ${row.decision}`);
  }
});

test("no denied request is scored below high", () => {
  const result = backtest(historyRows);
  assert.deepEqual(
    result.denials.missed.map((m) => `${m.id}: ${m.level}`),
    [],
    "a request a person denied must not be scored low or medium",
  );
});

test("routing agrees with the reviewers on at least 80% of reviewed requests", () => {
  const result = backtest(historyRows);
  assert.ok(
    result.routing.agreementPercent >= 80,
    `agreement dropped to ${result.routing.agreementPercent}%`,
  );
});

test("privileged access is the finding reviewers escalate most", () => {
  const result = backtest(historyRows);
  const privileged = result.byFinding.find((f) => f.id === "privileged");
  assert.ok(privileged, "the history should contain privileged requests");
  assert.ok(privileged.percent >= 50, `privileged was escalated ${privileged.percent}% of the time`);
});

test("the report is repeatable", () => {
  assert.deepEqual(backtest(historyRows), backtest(historyRows));
});
