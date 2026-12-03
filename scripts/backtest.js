// Runs the backtest over data/history.csv and prints the result.
//
//   node scripts/backtest.js            report
//   node scripts/backtest.js --json     the same, as JSON
//
// Exit code 1 if the analyzer scored a request that a person denied as
// anything below "high". That is the one result this project treats as a
// failure rather than a disagreement: a denial the tool called low is a miss.

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseCsv, backtest } from "../src/backtest.js";

const historyPath = fileURLToPath(new URL("../data/history.csv", import.meta.url));

export async function run() {
  const rows = parseCsv(await readFile(historyPath, "utf8"));
  return backtest(rows);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await run();

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const d = result.decisions;
    console.log(`Scored ${result.total} past requests: ${d.approved} approved, ${d.escalated} escalated, ${d.denied} denied.\n`);

    console.log("Levels assigned by the analyzer:");
    console.log(`  low ${result.levels.low}, medium ${result.levels.medium}, high ${result.levels.high}, critical ${result.levels.critical}\n`);

    const r = result.routing;
    console.log("Routing: did the number of approvers match?");
    console.log(`  ${r.agree} of ${r.reviewed} reviewed requests agree (${r.agreementPercent}%)`);
    console.log(`  under-routed (analyzer wanted two, one person signed): ${r.underRouted}`);
    console.log(`  over-routed (one was enough, two people signed): ${r.overRouted}`);
    if (r.underRoutedCases.length) {
      console.log("  under-routed requests:");
      for (const c of r.underRoutedCases) {
        console.log(`    ${c.id}  ${c.level} (${c.score})  findings: ${c.findings.join(", ")}`);
      }
    }

    const n = result.denials;
    console.log(`\nDenials: ${n.flagged} of ${n.total} denied requests were already scored high or critical.`);
    if (n.missed.length) {
      console.log("  missed (denied by a person, scored below high):");
      for (const m of n.missed) console.log(`    ${m.id}  ${m.level} (${m.score})  findings: ${m.findings.join(", ")}`);
    }

    console.log("\nHow often a finding was escalated by a person, when it fired:");
    console.log("| Finding | Reviewed | Two reviewers | Rate |");
    console.log("|---|---|---|---|");
    for (const f of result.byFinding) {
      console.log(`| ${f.id} | ${f.reviewed} | ${f.twoReviewers} | ${f.percent}% |`);
    }
  }

  process.exitCode = result.denials.missed.length ? 1 : 0;
}
