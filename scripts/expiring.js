// Shows approved access that has expired, is about to expire, or has no end
// date at all.
//
//   node scripts/expiring.js              the review queue
//   node scripts/expiring.js --json       the same, as JSON
//   node scripts/expiring.js --days 60    a wider "due soon" window
//
// Reads data/state.json, so run the app first (npm run setup, npm start).

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { reviewQueue } from "../src/lifecycle.js";

const statePath = fileURLToPath(new URL("../data/state.json", import.meta.url));

function daysArgument() {
  const i = process.argv.indexOf("--days");
  if (i === -1) return 30;
  const n = Number(process.argv[i + 1]);
  return Number.isInteger(n) && n > 0 ? n : 30;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let state;
  try {
    state = JSON.parse(await readFile(statePath, "utf8"));
  } catch {
    console.error("No data/state.json yet. Run npm run setup and npm start, then try again.");
    process.exit(2);
  }

  const requests = Object.values(state.requests ?? {});
  const queue = reviewQueue(requests, Date.now(), { windowDays: daysArgument() });

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(queue, null, 2));
  } else {
    const roles = (item) => item.requestedRoles.join(", ");

    console.log(`Access review queue (${queue.counts.overdue} overdue, ${queue.counts.dueSoon} due within ${queue.windowDays} days, ${queue.counts.permanent} permanent)\n`);

    if (queue.overdue.length) {
      console.log("Overdue: the end date has passed and the access should be gone.");
      for (const item of queue.overdue) {
        console.log(`  ${item.id}  ${item.requester}  ended ${item.endDate} (${Math.abs(item.daysLeft)} days ago)  ${roles(item)}`);
      }
      console.log("");
    }

    if (queue.dueSoon.length) {
      console.log("Due soon: decide whether to renew before it lapses.");
      for (const item of queue.dueSoon) {
        console.log(`  ${item.id}  ${item.requester}  ends ${item.endDate} (${item.daysLeft} days)  ${roles(item)}`);
      }
      console.log("");
    }

    if (queue.permanent.length) {
      console.log("Permanent: no end date, so it needs a recertification date instead.");
      for (const item of queue.permanent) {
        console.log(`  ${item.id}  ${item.requester}  ${roles(item)}`);
      }
      console.log("");
    }

    if (!queue.counts.overdue && !queue.counts.dueSoon && !queue.counts.permanent) {
      console.log("Nothing to review. Every approved request has a current end date.");
    }
  }
}
