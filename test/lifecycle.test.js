import { test } from "node:test";
import assert from "node:assert/strict";
import { accessEnd, daysLeft, reviewQueue, DAY_MS } from "../src/lifecycle.js";

const NOW = Date.parse("2026-06-01T00:00:00Z");
const decided = "2026-01-01T09:30:00.000Z";

const approved = (over = {}) => ({
  id: "AR-0001",
  requester: "priya.n",
  requestedRoles: ["repo-read"],
  status: "approved",
  durationDays: 30,
  decidedAt: decided,
  ...over,
});

test("accessEnd adds the duration to the decision date", () => {
  assert.equal(accessEnd(decided, 30), "2026-01-31");
  assert.equal(accessEnd(decided, 1), "2026-01-02");
});

test("accessEnd is null for permanent access and for a missing date", () => {
  assert.equal(accessEnd(decided, null), null);
  assert.equal(accessEnd(null, 30), null);
  assert.equal(accessEnd("not a date", 30), null);
});

test("daysLeft counts whole days and goes negative once passed", () => {
  assert.equal(daysLeft("2026-06-01", NOW), 0);
  assert.equal(daysLeft("2026-06-11", NOW), 10);
  assert.equal(daysLeft("2026-05-22", NOW), -10);
  assert.equal(daysLeft(null, NOW), null);
});

test("a request that ended long ago is overdue", () => {
  const queue = reviewQueue([approved({ durationDays: 30 })], NOW);
  assert.equal(queue.counts.overdue, 1);
  assert.equal(queue.overdue[0].endDate, "2026-01-31");
  assert.equal(queue.overdue[0].daysLeft, -121);
  assert.equal(queue.counts.dueSoon, 0);
});

test("a request ending inside the window is due soon, and outside it is neither", () => {
  const endingSoon = approved({ durationDays: 160 }); // 2026-06-10
  const endingLater = approved({ id: "AR-0002", durationDays: 300 });
  const queue = reviewQueue([endingSoon, endingLater], NOW, { windowDays: 30 });
  assert.deepEqual(queue.dueSoon.map((i) => i.id), ["AR-0001"]);
  assert.equal(queue.dueSoon[0].daysLeft, 9);
  assert.equal(queue.counts.overdue, 0);
});

test("the window is configurable", () => {
  const item = approved({ durationDays: 200 }); // 2026-07-20, 49 days out
  assert.equal(reviewQueue([item], NOW, { windowDays: 30 }).counts.dueSoon, 0);
  assert.equal(reviewQueue([item], NOW, { windowDays: 60 }).counts.dueSoon, 1);
});

test("permanent access is listed separately, because it never expires", () => {
  const queue = reviewQueue([approved({ durationDays: null })], NOW);
  assert.equal(queue.counts.permanent, 1);
  assert.equal(queue.permanent[0].endDate, null);
  assert.equal(queue.counts.overdue, 0);
});

test("only approved requests are reviewed", () => {
  const requests = [
    approved({ id: "A", status: "approved", durationDays: 30 }),
    approved({ id: "P", status: "pending" }),
    approved({ id: "D", status: "denied" }),
    approved({ id: "E", status: "escalated" }),
  ];
  const queue = reviewQueue(requests, NOW);
  assert.equal(queue.counts.overdue + queue.counts.dueSoon + queue.counts.permanent, 1);
  assert.equal(queue.overdue[0].id, "A");
});

test("overdue items are sorted by how long they have been overdue", () => {
  const queue = reviewQueue(
    [
      approved({ id: "newer", decidedAt: "2026-04-01T00:00:00.000Z", durationDays: 30 }),
      approved({ id: "older", decidedAt: "2025-06-01T00:00:00.000Z", durationDays: 30 }),
    ],
    NOW,
  );
  assert.deepEqual(queue.overdue.map((i) => i.id), ["older", "newer"]);
});

test("an empty state gives empty piles, not an error", () => {
  const queue = reviewQueue([], NOW);
  assert.deepEqual(queue.counts, { overdue: 0, dueSoon: 0, permanent: 0 });
});

test("DAY_MS is one day", () => {
  assert.equal(DAY_MS, 86400000);
});
