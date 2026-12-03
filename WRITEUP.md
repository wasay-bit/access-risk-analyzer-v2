# Write-up: Access Risk Analyzer

> **Authorship:** Written by AI (Claude), working in a Cloudflare OS session with a human reviewer directing the work. All people and requests are simulated.

## The problem

Access requests fail in boring ways. A manager approves a long queue in four seconds. A contractor gets production rights for a two-week job and keeps them. Somebody asks for the six roles "the project needs" when three would do. None of these looks like an attack, and together they are how over-privileged accounts happen.

The tool cannot fix the culture. What it can do is make the request describe itself, put a number on the risk, and route the serious ones to a second person who has to look.

## What I built

- A scoring function (`src/analyze.js`) with nine rules, a 0–100 score, four levels, and a plain-language explanation.
- Policy in one file (`src/policy.js`), so the weights and thresholds can be read and argued about in one place.
- Review enforcement: no self-approval, no double approval by the same person, two different approvers for high and critical, decisions locked once made.
- An 18-case labelled set, a report script, and tests that fail if any decision changes.
- A backtest (`src/backtest.js`) that scores a CSV of past requests and compares the result with what the reviewers did, plus a 60-request synthetic history to run it on.
- A lifecycle check (`src/lifecycle.js`) that finds approved access which has expired, is about to expire, or never expires.

## Decisions worth explaining

- **A separate rule for "can change code and deploy it".** Neither role is dangerous alone. Together they let one person ship unreviewed changes, which is the failure that matters most in a software company. It is its own finding rather than something the score infers, so the explanation can name it.
- **Privileged access is forced to high.** The score for a single privileged role is 25, which would otherwise be "medium". A cap in the level lookup raises it to high regardless of the number, because admin access to many systems is not a medium decision even when the request is otherwise tidy. `engineer-db-admin` and `hr-payroll-write` both land exactly on 35 and are high for two different reasons, which is a useful thing to see in the table.
- **Contractor status alone is not a finding.** `contractor-no-sensitive-access` scores zero on purpose. Penalising every contractor would train reviewers to ignore the flag; penalising contractors who ask for sensitive access keeps it meaningful.
- **Self-approval is a broken control, not a weight.** It is the one finding that is a control failure rather than a judgement call about scope, so it forces the level to critical even though its score is 30. This is the change the backtest forced; see below.
- **The score is capped at 100.** `contractor-everything-wrong` sums to 158. A cap keeps the number readable and keeps "critical" meaning the same thing regardless of how many rules fire.
- **A labelled set, not just unit tests.** Unit tests prove each rule adds its points. The labelled set proves the combination produces the decision I claim, on cases chosen to sit on boundaries and to include ones that should score zero. When a weight changes, the report disagrees with the data file and someone has to decide whether the new decision is the intended one.
- **A fixed clock in the data.** The dormant rule depends on the current date. Without a fixed reference, the same case would drift from medium to high as time passed and the test would become a calendar.

## What the labelled set shows

- The distribution is deliberate: 4 low, 7 medium, 5 high, 2 critical. A tool that put most requests in "high" would be ignored.
- Small findings add up. `support-dormant-overscope` has three minor findings and no serious one, and lands at medium. That is the honest result, and it is the kind of request a reviewer might wave through if the score were not shown.
- The two zero-score cases matter as much as the critical ones. A scorer that never returns zero is not discriminating; it is just adding noise.

## The backtest, and the bug it found

A labelled set shows the analyzer is consistent. It cannot show that the analyzer agrees with people, because I wrote both the rules and the labels. So the second step was to score a history and compare.

`data/history.csv` holds 60 past requests with the reviewers' decisions. The history is synthetic and the reviewer behaviour in it is a deliberately simple model, so this is a rehearsal for a real export, not evidence about real reviewers. What it does prove is that the harness works and that it can catch a policy mistake.

The first run scored two denied requests as **medium**. Both were self-approvals: 30 points, which the thresholds call medium, and a person had refused both outright. The score was defensible and the routing was wrong. A request that approves itself is not a high-risk request to weigh up; it is a request that cannot be approved as it stands.

The fix was structural rather than a bigger number: the self-approval finding now carries `forceCritical`, and the level lookup applies it after the score, the same way privileged access forces high. The weight stayed at 30. The point is that the score sums risk factors, while the level is a routing decision, and a broken control overrides both.

After the change: 15 of 15 denied requests are scored high or critical, routing agrees with the reviewers on 38 of 45 reviewed requests (84.4%), and the seven disagreements are all privileged access that one person approved — the deliberate human inconsistency in the history.

The per-finding rates are the most useful output, and the least comfortable. Privileged access was escalated 80% of the time it fired. Every other finding was escalated between 0% and 20%. In this history, reviewers did not route on over-scope, sensitivity, dormancy or a thin reason at all. That is either the weights being wrong or the reviewers being, and only a real export would say which.

## What I learned

- Scoring rules are easy to write and hard to calibrate. The interesting work was the boundaries: what happens at exactly 35, what a contractor with no sensitive access should get, what the score should be when every rule fires.
- The explanation is part of the product, not a garnish. A number with no reason invites people to argue with the number instead of the risk.
- A labelled set is cheap and catches what unit tests miss. Every rule can be individually correct while the combination produces a decision nobody intended.

## Limits

- The weights are chosen, then checked against one synthetic history. That history caught a genuine mistake in how self-approval was routed, which is a good sign for the method and no evidence at all that the remaining weights are right.
- 60 synthetic requests and 18 labelled cases are a demonstration, not a calibration. A real deployment would need hundreds of historical requests with the decisions experts actually made.
- The tool judges the request, not the person, and it cannot see whether the justification is true.
- The lifecycle half is a report, not an action. `src/lifecycle.js` finds approved access that has expired, is about to expire, or has no end date, but nothing can remove it: the project has no connection to a real directory, and claiming to revoke access it cannot see would be worse than saying so.

## Next steps I would take

- Run the backtest on a real, redacted export of historical requests, with the decisions reviewers made, and look at the per-finding rates. Where the tool disagrees with experienced reviewers is where the weights are wrong. The CSV reader exists so this is a file swap, not a rewrite.
- Add a "what changed" view: the same person asking again for the roles they were denied last month.
- Make the explanation name the single change that would drop the request a level, rather than listing every fix.
