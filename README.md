# Access Risk Analyzer

A practice project that scores simulated access requests for risk, recommends a review path, and enforces review rules: no self-approval, no repeat approvals by one person, two different approvers for high and critical risk, and locked decisions.

> **Authorship:** Written by AI (Claude), working in a Cloudflare OS session with a human reviewer directing the work. All people, requests, and data are simulated.

This is a learning project. It is not a real access-control system and should not be used to make real access decisions.

## The problem

An access request is a small decision that is easy to get wrong. Someone asks for six roles "for a project", the request lands in a queue, and a manager approves it in four seconds because the queue is long. Nobody notices that the same person can now change code and deploy it, or that the account has not been used in seven months.

The expensive mistakes are not exotic. They are over-scoped requests, standing admin access, contractors with production rights, and approvals that were never really reviewed. A scoring tool cannot fix that culture, but it can make the request say out loud what it is asking for, and route the risky ones to a second person.

This project does that, and then measures whether it does it consistently.

## What's in this repo

- **Root folder (this project):** the app as a standalone Node.js project. Runs on your computer. Follow the Quick start below.
- **`gadget/` folder:** the same app built as a Cloudflare OS Gadget (`server.js`, `client.js`). It runs only inside Cloudflare OS, not on your computer. It also includes `sample-data.json`, a read-only snapshot of the Gadget's simulated data. See `gadget/README.md`.

## Quick start

You need Node.js 18 or newer. Then run:

```bash
npm run setup
npm start
npm test
```

`npm run setup` creates the simulated users and prints their tokens once. `npm start` runs the app. `npm test` runs the tests.

## Requirements

- Node.js 18 or newer. No npm packages are needed.

## Run it

```bash
npm run setup     # creates data/users.json with 11 simulated people and prints their tokens once
npm start         # opens the app at http://127.0.0.1:3000
npm run report    # score the labelled set and print the table below
```

Open the page, paste a token from the setup output, and sign in. Each token belongs to one person. Use "Load simulated requests" on an empty queue to add six example requests.

To run on another port: `PORT=8080 npm start`.

To reset the data, stop the server and delete `data/state.json`.

If you lose the tokens, run `npm run setup -- --force`. This replaces the users file, so old tokens stop working.

## The labelled set

`examples/labelled-requests.js` holds **18 simulated requests** with the decision each one should get. It is the difference between "the rules are implemented" and "the rules do what I claim". `npm run report` scores them all and prints this table:

| Case | Score | Level | Approvers | Main findings |
|---|---|---|---|---|
| engineer-baseline | 0 | low | 1 | none |
| support-one-extra-role | 10 | low | 1 | over-scope |
| support-three-extra-roles | 61 | critical | 2 | over-scope, sensitive, write-and-deploy |
| engineer-db-admin | 35 | high | 2 | over-scope, privileged |
| finance-self-approval | 38 | high | 2 | sensitive, self-approval |
| finance-dormant-account | 15 | medium | 1 | dormant |
| hr-permanent-access | 23 | medium | 1 | sensitive, permanent |
| security-long-window | 10 | low | 1 | long-duration |
| engineer-thin-reason | 15 | medium | 1 | weak-justification |
| contractor-sensitive-access | 53 | high | 2 | over-scope, sensitive, contractor, write-and-deploy |
| engineer-write-and-deploy | 33 | medium | 1 | over-scope, sensitive, write-and-deploy |
| hr-payroll-write | 35 | high | 2 | over-scope, privileged |
| security-edr-admin-permanent | 50 | high | 2 | over-scope, privileged, permanent |
| support-dormant-overscope | 33 | medium | 1 | over-scope, sensitive, dormant |
| contractor-no-sensitive-access | 0 | low | 1 | none |
| finance-two-sensitive-roles | 26 | medium | 1 | over-scope, sensitive |
| contractor-everything-wrong | 100 | critical | 2 | all nine findings |
| engineer-two-extra-roles | 20 | medium | 1 | over-scope |

18 cases: 4 low, 7 medium, 5 high, 2 critical. The clock is fixed in the data file, so the dormant-account rule gives the same answer on every run.

The set is deliberately awkward in places. `contractor-no-sensitive-access` is a contractor request that scores zero, to show that contractor status is not a finding on its own. `engineer-db-admin` scores 35, exactly on the high threshold, and is high anyway because privileged access is forced to high. `contractor-everything-wrong` fires all nine rules; its raw weights sum to 158, and the cap is what turns that into 100.

## Test it

```bash
npm test
```

The tests cover the scoring rules, input checks and their boundaries, review rules, the service and audit log, and the HTTP API. They use fixed clocks and simulated data, so results are repeatable.

`test/labelled-requests.test.js` scores all 18 labelled cases and fails if any decision changes, so a change to a weight or a threshold cannot slip through unnoticed.

## How it works

| File | Purpose |
| --- | --- |
| `src/policy.js` | The rules: usual access by job title, role risk, score thresholds, limits |
| `src/analyze.js` | Scores a request (0–100), sets the level and approvals needed, and writes the explanation |
| `src/validate.js` | Checks a new request. The requester is always the signed-in user |
| `src/review.js` | Applies approve, deny, or escalate. Pure: it returns a new request and an audit entry |
| `src/service.js` | Stores requests and the audit log. Runs changes one at a time |
| `src/auth.js` | Token sign-in. The server stores only SHA-256 hashes of tokens |
| `src/server.js` | HTTP server and JSON API under `/api`, plus the static page |
| `src/file-store.js` | Saves state to `data/state.json` using a write-then-rename |
| `examples/labelled-requests.js` | 18 simulated requests with the decision each should get |
| `scripts/risk-report.js` | Scores the labelled set, prints the table, exits 1 on a mismatch |
| `public/` | The browser page (plain HTML, CSS, and JavaScript; no build step) |

### Scoring

Each rule adds points, and the total is capped at 100:

- Roles beyond the job's usual set (up to 30)
- Privileged roles (25, and always at least "high")
- Sensitive data (up to 20)
- Contractor with sensitive access (20)
- Permanent access (15) or long access over 90 days (10)
- Justification under 20 characters (15)
- Account not used for over 90 days (15)
- Requester is also the approver (30)
- Can change code and deploy it (15)

Levels: 60+ critical, 35+ high, 15+ medium, below 15 low. High and critical need two different approvers.

### Identity

The signed-in person is identified only by their token. The request body can't set who is acting. Requesters can't review their own requests. Each reviewer can approve a request once.

## Threat model

See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) for what the tool protects, what it doesn't, and the known gaps.

## Write-up

See [WRITEUP.md](WRITEUP.md) for why the weights are what they are, what the labelled set shows, and what the tool does not solve.

## Limitations

- **Tokens are a practice stand-in.** Sign-in uses one token per person, not a company login such as SSO. Anyone with a token acts as that person.
- **No real integrations.** Nothing connects to a directory, HR system, or ticketing tool.
- **Explanations are rule-based text**, not generated by a language model. `src/analyze.js` says where to plug one in.
- **Rejected decisions are logged**, but the audit log keeps only the last 500 entries.
- **Single process, single file.** It is built for one machine. It is not meant for many servers or heavy traffic.
- **The page is basic.** It has been checked for layout and text safety, but not for accessibility with a screen reader.
- **The weights are chosen, not derived.** They are reasonable orderings, not numbers from a real incident dataset. The labelled set proves the analyzer is consistent, not that the weights are right.
