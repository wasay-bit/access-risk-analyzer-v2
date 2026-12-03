// Lifecycle: what happens after a request is approved.
//
// The analyzer scores a request when it arrives. This module answers the
// question the analyzer deliberately does not: is the access still supposed
// to exist? Access with an end date that has passed is the most common way an
// over-privileged account happens, and nothing else in the project looks at it.
//
// Pure: every function takes the clock as an argument.

export const DAY_MS = 24 * 60 * 60 * 1000;

// The last day access is meant to exist, as YYYY-MM-DD, or null for permanent
// access. An approved request stores decidedAt; access starts then.
export function accessEnd(decidedAt, durationDays) {
  if (durationDays == null) return null;
  if (!decidedAt) return null;
  const start = Date.parse(decidedAt);
  if (Number.isNaN(start)) return null;
  return new Date(start + durationDays * DAY_MS).toISOString().slice(0, 10);
}

// Whole days from now until the end date. Negative means it has passed.
export function daysLeft(endDate, now) {
  if (!endDate) return null;
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(end)) return null;
  return Math.floor((end - now) / DAY_MS);
}

// Sorts approved access into three piles:
//   overdue   - the end date has passed and the access should have been removed
//   dueSoon   - ends within the window, so someone should look at it now
//   permanent - no end date at all, which needs recertification instead
//
// Only approved requests are considered: pending and denied ones hold nothing.
export function reviewQueue(requests, now, { windowDays = 30 } = {}) {
  const overdue = [];
  const dueSoon = [];
  const permanent = [];

  for (const req of requests) {
    if (req.status !== "approved") continue;
    const endDate = accessEnd(req.decidedAt, req.durationDays);
    const item = {
      id: req.id,
      requester: req.requester,
      requestedRoles: req.requestedRoles ?? [],
      endDate,
      daysLeft: daysLeft(endDate, now),
    };
    if (endDate === null) {
      permanent.push(item);
    } else if (item.daysLeft < 0) {
      overdue.push(item);
    } else if (item.daysLeft <= windowDays) {
      dueSoon.push(item);
    }
  }

  // Most overdue first, then soonest to expire.
  overdue.sort((a, b) => a.daysLeft - b.daysLeft || a.id.localeCompare(b.id));
  dueSoon.sort((a, b) => a.daysLeft - b.daysLeft || a.id.localeCompare(b.id));
  permanent.sort((a, b) => a.id.localeCompare(b.id));

  return {
    overdue,
    dueSoon,
    permanent,
    windowDays,
    counts: { overdue: overdue.length, dueSoon: dueSoon.length, permanent: permanent.length },
  };
}
