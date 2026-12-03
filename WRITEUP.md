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

## Decisions worth explaining

- **A separate rule for "can change code and deploy it".** Neither role is dangerous alone. Together they let one person ship unreviewed changes, which is the failure that matters most in a software company. It is its own finding rather than something the score infers, so the explanation can name it.
- **Privileged access is forced to high.** The score for a single privileged role is 25, which would otherwise be "medium". A cap in the level lookup raises it to high regardless of the number, because admin access to many systems is not a medium decision even when the request is otherwise tidy. `engineer-db-admin` and `hr-payroll-write` both land exactly on 35 and are high for two different reasons, which is a useful thing to see in the table.
- **Contractor status alone is not a finding.** `contractor-no-sensitive-access` scores zero on purpose. Penalising every contractor would train reviewers to ignore the flag; penalising contractors who ask for sensitive access keeps it meaningful.
- **Self-approval is the largest single weight (30).** It is the one finding that is a control failure rather than a judgement call about scope. If separation of duties is broken, nothing else in the review is worth much.
- **The score is capped at 100.** `contractor-everything-wrong` sums to 158. A cap keeps the number readable and keeps "critical" meaning the same thing regardless of how many rules fire.
- **A labelled set, not just unit tests.** Unit tests prove each rule adds its points. The labelled set proves the combination produces the decision I claim, on cases chosen to sit on boundaries and to include ones that should score zero. When a weight changes, the report disagrees with the data file and someone has to decide whether the new decision is the intended one.
- **A fixed clock in the data.** The dormant rule depends on the current date. Without a fixed reference, the same case would drift from medium to high as time passed and the test would become a calendar.

## What the labelled set shows

- The distribution is deliberate: 4 low, 7 medium, 5 high, 2 critical. A tool that put most requests in "high" would be ignored.
- Small findings add up. `support-dormant-overscope` has three minor findings and no serious one, and lands at medium. That is the honest result, and it is the kind of request a reviewer might wave through if the score were not shown.
- The two zero-score cases matter as much as the critical ones. A scorer that never returns zero is not discriminating; it is just adding noise.

## What I learned

- Scoring rules are easy to write and hard to calibrate. The interesting work was the boundaries: what happens at exactly 35, what a contractor with no sensitive access should get, what the score should be when every rule fires.
- The explanation is part of the product, not a garnish. A number with no reason invites people to argue with the number instead of the risk.
- A labelled set is cheap and catches what unit tests miss. Every rule can be individually correct while the combination produces a decision nobody intended.

## Limits

- The weights are chosen, not derived. They are reasonable orderings, not numbers from a real incident or audit dataset, and nothing here is validated against outcomes.
- 18 cases is a demonstration, not a calibration. A real deployment would need hundreds of historical requests with the decisions experts actually made.
- The tool judges the request, not the person, and it cannot see whether the justification is true.
- Nothing enforces that access is removed when the end date passes. The tool scores the request; it does not manage the lifecycle.

## Next steps I would take

- Score a set of real historical requests, with the decisions reviewers made, and compare. Where the tool disagrees with experienced reviewers is where the weights are wrong.
- Add a "what changed" view: the same person asking again for the roles they were denied last month.
- Make the explanation name the single change that would drop the request a level, rather than listing every fix.
