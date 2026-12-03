// Runs the analyzer over the labelled set in examples/labelled-requests.js and
// prints a table, then says whether every case matched.
//
//   node scripts/risk-report.js          table
//   node scripts/risk-report.js --json   the same, as JSON
//
// Exit code 1 if any case does not match what the analyzer decided, so this can
// run in CI as a regression check.

import { analyze } from "../src/analyze.js";
import { CASES, REFERENCE_NOW, toRequest } from "../examples/labelled-requests.js";

const now = Date.parse(REFERENCE_NOW);

export function runCases() {
  return CASES.map((item) => {
    const result = analyze(toRequest(item), now);
    const got = {
      score: result.score,
      level: result.level,
      approvals: result.requiredApprovals,
      findings: result.findings.map((f) => f.id),
    };
    const problems = [];
    if (got.score !== item.expect.score) problems.push(`score ${got.score} != ${item.expect.score}`);
    if (got.level !== item.expect.level) problems.push(`level ${got.level} != ${item.expect.level}`);
    if (got.approvals !== item.expect.approvals) {
      problems.push(`approvals ${got.approvals} != ${item.expect.approvals}`);
    }
    if (got.findings.join(",") !== item.expect.findings.join(",")) {
      problems.push(`findings ${got.findings.join(",")} != ${item.expect.findings.join(",")}`);
    }
    return { name: item.name, why: item.why, got, expected: item.expect, problems };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = runCases();

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(rows, null, 2));
  } else {
    console.log(`| Case | Score | Level | Approvers | Main findings |`);
    console.log(`|---|---|---|---|---|`);
    for (const row of rows) {
      const findings = row.got.findings.length ? row.got.findings.join(", ") : "none";
      console.log(
        `| ${row.name} | ${row.got.score} | ${row.got.level} | ${row.got.approvals} | ${findings} |`,
      );
    }
    const counts = {};
    for (const row of rows) counts[row.got.level] = (counts[row.got.level] ?? 0) + 1;
    console.log(
      `\n${rows.length} cases: ${["low", "medium", "high", "critical"]
        .map((level) => `${counts[level] ?? 0} ${level}`)
        .join(", ")}.`,
    );
    const failed = rows.filter((row) => row.problems.length);
    if (failed.length) {
      console.log(`\n${failed.length} case(s) did not match:`);
      for (const row of failed) console.log(`  ${row.name}: ${row.problems.join("; ")}`);
    } else {
      console.log("\nEvery case matched what the analyzer decided.");
    }
  }

  process.exitCode = rows.some((row) => row.problems.length) ? 1 : 0;
}
