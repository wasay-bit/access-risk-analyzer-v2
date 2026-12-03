// A labelled set of simulated access requests, used to check the analyzer's
// behaviour end to end rather than one rule at a time.
//
// Each case says what the analyzer should decide. If a rule in policy.js or
// analyze.js changes, the report and the tests will disagree with this file,
// and that disagreement is the point: it forces the change to be looked at.
//
// All people and requests are simulated. None of this is real access data.

// A fixed clock, so the dormant-account rule gives the same answer every run.
export const REFERENCE_NOW = "2026-01-01T00:00:00Z";

const DAY_MS = 24 * 60 * 60 * 1000;
const REFERENCE_MS = Date.parse(REFERENCE_NOW);

// Turns "12 days before the reference date" into a YYYY-MM-DD string.
export function loginDate(daysAgo) {
  return new Date(REFERENCE_MS - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

// `why` explains what the case is for. `expect` is what the analyzer should say.
export const CASES = [
  {
    name: "engineer-baseline",
    why: "A clean request: the usual roles for the job, a short window, a clear reason.",
    request: {
      requester: "priya.n",
      jobTitle: "Software Engineer",
      employmentType: "employee",
      requestedRoles: ["repo-read", "repo-write", "staging-deploy"],
      durationDays: 30,
      lastLoginDaysAgo: 2,
      approver: "dan.lee",
      justification: "Working on the checkout service for the Q4 release, including staging deploys.",
    },
    expect: { score: 0, level: "low", approvals: 1, findings: [] },
  },
  {
    name: "support-one-extra-role",
    why: "One role outside the job's baseline is a small amount of risk, not an incident.",
    request: {
      requester: "marcus.t",
      jobTitle: "Support Analyst",
      employmentType: "employee",
      requestedRoles: ["ticket-read", "ticket-write", "repo-read"],
      durationDays: 30,
      lastLoginDaysAgo: 5,
      approver: "ana.r",
      justification: "Needs read access to the repo to check release notes while handling tickets.",
    },
    expect: { score: 10, level: "low", approvals: 1, findings: ["over-scope"] },
  },
  {
    name: "support-three-extra-roles",
    why: "Three extra roles, two of them sensitive, and the code-and-deploy combination: critical.",
    request: {
      requester: "marcus.t",
      jobTitle: "Support Analyst",
      employmentType: "employee",
      requestedRoles: ["ticket-read", "repo-write", "prod-deploy", "payroll-read"],
      durationDays: 30,
      lastLoginDaysAgo: 5,
      approver: "ana.r",
      justification: "Escalation work on the payroll import issue reported by the finance team.",
    },
    expect: {
      score: 61,
      level: "critical",
      approvals: 2,
      findings: ["over-scope", "sensitive", "write-and-deploy"],
    },
  },
  {
    name: "engineer-db-admin",
    why: "A privileged role is always at least high, even when the score alone would say medium.",
    request: {
      requester: "chen.w",
      jobTitle: "Software Engineer",
      employmentType: "employee",
      requestedRoles: ["repo-read", "db-admin"],
      durationDays: 14,
      lastLoginDaysAgo: 1,
      approver: "dan.lee",
      justification: "Schema migration for the orders database, reviewed by the data team.",
    },
    expect: { score: 35, level: "high", approvals: 2, findings: ["over-scope", "privileged"] },
  },
  {
    name: "finance-self-approval",
    why: "The requester is also the approver. The score is 38, but the level is forced to critical: a broken control is not a risk to weigh, it is a request that cannot be approved as it stands. The backtest is what set this.",
    request: {
      requester: "alex.k",
      jobTitle: "Finance Analyst",
      employmentType: "employee",
      requestedRoles: ["erp-read", "expense-approve"],
      durationDays: 60,
      lastLoginDaysAgo: 4,
      approver: "alex.k",
      justification: "Month-end close support for the Q4 reconciliations and approvals.",
    },
    expect: { score: 38, level: "critical", approvals: 2, findings: ["sensitive", "self-approval"] },
  },
  {
    name: "finance-dormant-account",
    why: "An account unused for 200 days should not quietly gain new access.",
    request: {
      requester: "alex.k",
      jobTitle: "Finance Analyst",
      employmentType: "employee",
      requestedRoles: ["erp-read"],
      durationDays: 30,
      lastLoginDaysAgo: 200,
      approver: "rachel.s",
      justification: "Quarterly reconciliation support for the finance reporting pack.",
    },
    expect: { score: 15, level: "medium", approvals: 1, findings: ["dormant"] },
  },
  {
    name: "hr-permanent-access",
    why: "No end date is its own finding, on top of the sensitivity of people data.",
    request: {
      requester: "jordan.p",
      jobTitle: "HR Specialist",
      employmentType: "employee",
      requestedRoles: ["hris-read"],
      durationDays: null,
      lastLoginDaysAgo: 3,
      approver: "maya.c",
      justification: "Ongoing onboarding support for the new hire cohort across the year.",
    },
    expect: { score: 23, level: "medium", approvals: 1, findings: ["sensitive", "permanent"] },
  },
  {
    name: "security-long-window",
    why: "A long window on its own is minor. This is the lowest-weight finding in the policy.",
    request: {
      requester: "sam.o",
      jobTitle: "Security Analyst",
      employmentType: "employee",
      requestedRoles: ["siem-read", "edr-read"],
      durationDays: 180,
      lastLoginDaysAgo: 0,
      approver: "lee.m",
      justification: "Standing access for the incident response rota over the next two quarters.",
    },
    expect: { score: 10, level: "low", approvals: 1, findings: ["long-duration"] },
  },
  {
    name: "engineer-thin-reason",
    why: "A reason that cannot be reviewed is worth as much risk as a dormant account.",
    request: {
      requester: "priya.n",
      jobTitle: "Software Engineer",
      employmentType: "employee",
      requestedRoles: ["repo-read"],
      durationDays: 30,
      lastLoginDaysAgo: 2,
      approver: "dan.lee",
      justification: "Need access.",
    },
    expect: { score: 15, level: "medium", approvals: 1, findings: ["weak-justification"] },
  },
  {
    name: "contractor-sensitive-access",
    why: "A contractor with production access adds the contractor penalty to everything else.",
    request: {
      requester: "chen.w",
      jobTitle: "Software Engineer",
      employmentType: "contractor",
      requestedRoles: ["repo-write", "prod-deploy"],
      durationDays: 60,
      lastLoginDaysAgo: 1,
      approver: "dan.lee",
      justification: "Contract work on the data migration, running the deploy job in production.",
    },
    expect: {
      score: 53,
      level: "high",
      approvals: 2,
      findings: ["over-scope", "sensitive", "contractor", "write-and-deploy"],
    },
  },
  {
    name: "engineer-write-and-deploy",
    why: "One person who can both change code and ship it. Medium on its own.",
    request: {
      requester: "priya.n",
      jobTitle: "Software Engineer",
      employmentType: "employee",
      requestedRoles: ["repo-write", "prod-deploy"],
      durationDays: 30,
      lastLoginDaysAgo: 2,
      approver: "dan.lee",
      justification: "Release engineering for the checkout service during the Q4 freeze period.",
    },
    expect: {
      score: 33,
      level: "medium",
      approvals: 1,
      findings: ["over-scope", "sensitive", "write-and-deploy"],
    },
  },
  {
    name: "hr-payroll-write",
    why: "Writing payroll is privileged, so it jumps to high even with a good reason.",
    request: {
      requester: "jordan.p",
      jobTitle: "HR Specialist",
      employmentType: "employee",
      requestedRoles: ["payroll-write"],
      durationDays: 30,
      lastLoginDaysAgo: 3,
      approver: "maya.c",
      justification: "Correcting payroll records for the new hire cohort after the migration.",
    },
    expect: { score: 35, level: "high", approvals: 2, findings: ["over-scope", "privileged"] },
  },
  {
    name: "security-edr-admin-permanent",
    why: "Privileged and permanent together, with no end date to review at.",
    request: {
      requester: "sam.o",
      jobTitle: "Security Analyst",
      employmentType: "employee",
      requestedRoles: ["edr-admin"],
      durationDays: null,
      lastLoginDaysAgo: 0,
      approver: "lee.m",
      justification: "Standing admin access to the endpoint tooling for the security team.",
    },
    expect: {
      score: 50,
      level: "high",
      approvals: 2,
      findings: ["over-scope", "privileged", "permanent"],
    },
  },
  {
    name: "support-dormant-overscope",
    why: "Three small findings add up to medium without any single serious one.",
    request: {
      requester: "marcus.t",
      jobTitle: "Support Analyst",
      employmentType: "employee",
      requestedRoles: ["payroll-read"],
      durationDays: 30,
      lastLoginDaysAgo: 100,
      approver: "ana.r",
      justification: "Helping the finance team with payroll questions raised in support tickets.",
    },
    expect: {
      score: 33,
      level: "medium",
      approvals: 1,
      findings: ["over-scope", "sensitive", "dormant"],
    },
  },
  {
    name: "contractor-no-sensitive-access",
    why: "Being a contractor is not a finding by itself. Only sensitive access triggers it.",
    request: {
      requester: "nina.b",
      jobTitle: "Support Analyst",
      employmentType: "contractor",
      requestedRoles: ["ticket-read"],
      durationDays: 30,
      lastLoginDaysAgo: 6,
      approver: "ana.r",
      justification: "Short contract covering the ticket queue during the holiday period.",
    },
    expect: { score: 0, level: "low", approvals: 1, findings: [] },
  },
  {
    name: "finance-two-sensitive-roles",
    why: "Two sensitive roles, capped at 20 points, on a request that is otherwise fine.",
    request: {
      requester: "alex.k",
      jobTitle: "Finance Analyst",
      employmentType: "employee",
      requestedRoles: ["payroll-read", "expense-approve"],
      durationDays: 60,
      lastLoginDaysAgo: 4,
      approver: "rachel.s",
      justification: "Cross-checking payroll against expenses during the quarterly close.",
    },
    expect: { score: 26, level: "medium", approvals: 1, findings: ["over-scope", "sensitive"] },
  },
  {
    name: "contractor-everything-wrong",
    why: "Every rule fires at once. The score is capped at 100 rather than the sum of the weights.",
    request: {
      requester: "chen.w",
      jobTitle: "Software Engineer",
      employmentType: "contractor",
      requestedRoles: ["repo-write", "prod-deploy", "db-admin"],
      durationDays: 180,
      lastLoginDaysAgo: 200,
      approver: "chen.w",
      justification: "Migration.",
    },
    expect: {
      score: 100,
      level: "critical",
      approvals: 2,
      findings: [
        "over-scope",
        "privileged",
        "sensitive",
        "contractor",
        "long-duration",
        "weak-justification",
        "dormant",
        "self-approval",
        "write-and-deploy",
      ],
    },
  },
  {
    name: "engineer-two-extra-roles",
    why: "Two extra roles with no other finding land at the bottom of medium.",
    request: {
      requester: "priya.n",
      jobTitle: "Software Engineer",
      employmentType: "employee",
      requestedRoles: ["repo-read", "siem-read", "erp-read"],
      durationDays: 30,
      lastLoginDaysAgo: 2,
      approver: "dan.lee",
      justification: "Investigating checkout errors, needs to read the SIEM and the ERP order records.",
    },
    expect: { score: 20, level: "medium", approvals: 1, findings: ["over-scope"] },
  },
];

// Turns a case into the request object the analyzer expects.
export function toRequest(item) {
  const { lastLoginDaysAgo, ...rest } = item.request;
  return { ...rest, lastLogin: loginDate(lastLoginDaysAgo) };
}
