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
npm run backtest  # score 60 past requests and compare with the decisions people made
npm run expiring  # approved access that has expired, expires soon, or never expires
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
| finance-self-approval | 38 | critical | 2 | sensitive, self-approval |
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

18 cases: 4 low, 7 medium, 4 high, 3 critical. The clock is fixed in the data file, so the dormant-account rule gives the same answer on every run.

The set is deliberately awkward in places. `contractor-no-sensitive-access` is a contractor request that scores zero, to show that contractor status is not a finding on its own. `engineer-db-admin` scores 35, exactly on the high threshold, and is high anyway because privileged access is forced to high. `finance-self-approval` scores 38 and is critical anyway, because a request that approves itself is a broken control rather than a risk to weigh. `contractor-everything-wrong` fires all nine rules; its raw weights sum to 158, and the cap is what turns that into 100.

## Backtesting against past decisions

A labelled set shows the analyzer is consistent. It does not show that the analyzer agrees with people. `data/history.csv` is a history of **60 past requests** with what the reviewers actually did, and `npm run backtest` scores them and compares.

The history is synthetic, and the reviewer behaviour in it is a simple model written on purpose: deny self-approvals, deny contractors with sensitive access, escalate privileged requests to two approvers, approve the rest with one. It is a stand-in for a real export, not evidence about real reviewers.

```
Scored 60 past requests: 41 approved, 4 escalated, 15 denied.

Levels assigned by the analyzer:
  low 18, medium 16, high 12, critical 14

Routing: did the number of approvers match?
  38 of 45 reviewed requests agree (84.4%)
  under-routed (analyzer wanted two, one person signed): 7
  over-routed (one was enough, two people signed): 0

Denials: 15 of 15 denied requests were already scored high or critical.
```

Three things came out of this:

- **It found a real bug in the policy.** The first run scored two denied requests as medium. Both were self-approvals: the analyzer gave them 30 points, which is "medium", and a person refused them outright. The fix was to treat a self-approval as a forced critical rather than a weight — a broken control is not something to weigh against other factors. That is why `finance-self-approval` reads 38 and critical.
- **The seven under-routed requests are all privileged access approved by one person.** They are the deliberate inconsistency in the history: humans escalate privileged requests 80% of the time, and the other 20% is where a scoring tool earns its place.
- **Only one finding tracks the reviewers.** Privileged access was escalated 80% of the time it fired. Everything else was escalated between 0% and 20%: in this history, reviewers did not route on over-scope, sensitivity, dormancy or a thin reason. Either the weights are wrong or the reviewers were; a real export is how you would tell.

| Finding | Reviewed | Two reviewers | Rate |
|---|---|---|---|
| privileged | 5 | 4 | 80% |
| dormant | 10 | 2 | 20% |
| over-scope | 23 | 4 | 17% |
| sensitive | 28 | 3 | 11% |
| long-duration | 4 | 0 | 0% |
| permanent | 4 | 0 | 0% |
| weak-justification | 4 | 0 | 0% |
| write-and-deploy | 2 | 0 | 0% |

`npm run backtest` exits 1 if any request a person denied is scored below high. That is the one result the project treats as a failure rather than a disagreement, and a test asserts the same thing, so CI catches it too.

## After approval: expiry and recertification

Scoring happens when a request arrives. The most common way an account ends up over-privileged is quieter than that: the request was fine, the work finished, and nobody removed the access.

`npm run expiring` reads the approved requests and sorts them into three piles:

- **Overdue.** The end date has passed and the access should already be gone.
- **Due soon.** Ends within 30 days, so someone should decide whether to renew it. `--days 60` widens the window.
- **Permanent.** No end date at all, so it needs a recertification date instead of an expiry date.

Only approved requests appear: pending, escalated and denied requests hold nothing. The logic is in `src/lifecycle.js` and takes the clock as an argument, so the tests can check it at any date.

It reports; it does not revoke. Nothing here can remove access from a real system, and pretending otherwise would be the most dangerous thing in the project.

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
| `src/backtest.js` | Reads a history CSV and compares the analyzer with the decisions people made |
| `scripts/backtest.js` | Runs the backtest over `data/history.csv` |
| `data/history.csv` | 60 past requests with the reviewers' decisions (synthetic) |
| `src/lifecycle.js` | Which approved access has expired, expires soon, or never expires |
| `scripts/expiring.js` | Prints that review queue from `data/state.json` |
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
- Requester is also the approver (30, and always critical: a request that approves itself is not approvable as it stands)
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
- **Expiry is reported, not enforced.** `npm run expiring` tells you which access has lapsed. Nothing can actually remove it, because nothing is connected to a real directory.
- **The weights are chosen, then checked against a synthetic history.** They are reasonable orderings, informed by one backtest over simulated decisions, not numbers from a real incident or audit dataset. The backtest proves the analyzer is consistent and that one weight was wrong; it does not prove the rest are right.
