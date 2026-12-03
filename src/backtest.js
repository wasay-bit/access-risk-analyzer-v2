// Backtest: scores a history of past access requests with the analyzer and
// compares the result with what the reviewers actually did.
//
// This is the difference between "the rules are implemented" and "the rules
// agree with people". It reads a CSV, so a real (redacted) export can be
// dropped in place of the synthetic one in data/history.csv.

import { analyze } from "./analyze.js";

// A small CSV reader: enough for the history file, with no dependencies.
// Handles quoted fields, commas inside quotes, doubled quotes, and CRLF.
export function parseCsv(text) {
  const rows = [];
  let field = "";
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }

  const header = rows.shift() ?? [];
  return rows
    .filter((cells) => cells.length > 1 || (cells.length === 1 && cells[0] !== ""))
    .map((cells) => Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ""])));
}

// Turns one CSV row into the request shape the analyzer expects.
// An empty durationDays means "no end date"; roles are separated by semicolons.
export function rowToRequest(row) {
  return {
    requester: row.requester,
    jobTitle: row.jobTitle,
    employmentType: row.employmentType,
    requestedRoles: row.roles ? row.roles.split(";") : [],
    durationDays: row.durationDays === "" || row.durationDays == null ? null : Number(row.durationDays),
    lastLogin: row.lastLogin || null,
    approver: row.approver,
    justification: row.justification,
  };
}

// Scores every row, using the request's own date as "now": the analyzer is
// meant to run when the request arrives, not today. A dormant-account finding
// must be judged against the account's state at that moment.
export function scoreHistory(rows) {
  return rows.map((row) => {
    const result = analyze(rowToRequest(row), Date.parse(row.date));
    return {
      id: row.id,
      date: row.date,
      decision: row.decision,
      reviewers: Number(row.reviewers),
      score: result.score,
      level: result.level,
      requiredApprovals: result.requiredApprovals,
      findings: result.findings.map((f) => f.id),
    };
  });
}

const HIGH_OR_ABOVE = new Set(["high", "critical"]);

// Compares the analyzer's routing with the reviewers' behaviour.
//
// Two questions, and they are different:
//   1. Routing: for requests that were not denied, did the number of approvers
//      the analyzer asked for match the number who actually signed?
//   2. Denials: of the requests a person refused, how many did the analyzer
//      already call high or critical? A denial scored "low" is a miss.
export function backtest(rows) {
  const scored = scoreHistory(rows);

  const decisions = { approved: 0, escalated: 0, denied: 0 };
  const levels = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const r of scored) {
    if (decisions[r.decision] !== undefined) decisions[r.decision]++;
    if (levels[r.level] !== undefined) levels[r.level]++;
  }

  const reviewed = scored.filter((r) => r.decision !== "denied");
  const wantedTwo = (r) => r.requiredApprovals === 2;
  const gotTwo = (r) => r.reviewers >= 2;

  const agree = reviewed.filter((r) => wantedTwo(r) === gotTwo(r));
  const underRouted = reviewed.filter((r) => wantedTwo(r) && !gotTwo(r));
  const overRouted = reviewed.filter((r) => !wantedTwo(r) && gotTwo(r));

  const denied = scored.filter((r) => r.decision === "denied");
  const flagged = denied.filter((r) => HIGH_OR_ABOVE.has(r.level));
  const missed = denied.filter((r) => !HIGH_OR_ABOVE.has(r.level));

  // How often each finding was escalated by a person, when it fired.
  const ids = [...new Set(scored.flatMap((r) => r.findings))].sort();
  const byFinding = ids.map((id) => {
    const fired = reviewed.filter((r) => r.findings.includes(id));
    const twoReviewers = fired.filter(gotTwo).length;
    return {
      id,
      reviewed: fired.length,
      twoReviewers,
      percent: fired.length ? Math.round((twoReviewers / fired.length) * 100) : 0,
    };
  });

  return {
    total: scored.length,
    decisions,
    levels,
    routing: {
      reviewed: reviewed.length,
      agree: agree.length,
      underRouted: underRouted.length,
      overRouted: overRouted.length,
      agreementPercent: reviewed.length ? Math.round((agree.length / reviewed.length) * 1000) / 10 : 0,
      underRoutedCases: underRouted.map((r) => ({
        id: r.id,
        level: r.level,
        score: r.score,
        reviewers: r.reviewers,
        findings: r.findings,
      })),
    },
    denials: {
      total: denied.length,
      flagged: flagged.length,
      missed: missed.map((r) => ({ id: r.id, level: r.level, score: r.score, findings: r.findings })),
    },
    byFinding,
  };
}
