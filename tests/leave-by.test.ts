import test from "node:test";
import assert from "node:assert/strict";
import { checkLeaveBy, earlierLeaveByMinutes, leaveByTime } from "../lib/trip/leave-by.ts";
import type { DisruptionSnapshot, EvaluatedRoute, Itinerary, LegMode, TripLimits } from "../lib/trip/types.ts";

const minute = 60_000;
const now = Date.parse("2026-11-26T09:42:00-05:00");
const limits: TripLimits = { mode: "all", priority: "fastest", arriveBy: now + 33 * minute, maxWalkMinutes: 10 };
const snapshot: DisruptionSnapshot = {
  alerts: [],
  feeds: [
    { source: "city", status: "scheduled", href: "", checkedAt: null, updatedAt: null },
    { source: "subway", status: "fresh", href: "", checkedAt: now, updatedAt: now },
    { source: "bus", status: "stale", href: "", checkedAt: now, updatedAt: now - 20 * minute },
  ],
};

function route(pattern: string, departure: number, arrival: number, mode: LegMode = "subway"): Itinerary {
  const departsAt = now + departure * minute;
  const arrivesAt = now + arrival * minute;
  return {
    id: pattern + "-" + departure,
    pattern,
    legs: [{ mode, instruction: "Test leg", startsAt: departsAt, endsAt: arrivesAt,
      seconds: (arrival - departure) * 60, path: [] }],
    path: [], departsAt, arrivesAt, walkSeconds: 0, transfers: 0, fare: null, fareClass: null,
    mode: mode === "walk" ? "walk" : "transit",
  };
}

const evaluated = (trip: Itinerary): EvaluatedRoute => ({ route: trip, impacts: [], tradeoffs: [] });
const original = route("shuttle", 12, 30);
const alternate = evaluated(route("seven", 0, 33));
const blocked: EvaluatedRoute = {
  ...evaluated(original),
  impacts: [{
    level: "block",
    alert: { id: "shuttle-closed", source: "subway", title: "Shuttle suspended", detail: "", type: "suspension",
      windows: [{ start: now, end: null }], href: "" },
  }],
};

test("leave by is available for eligible arrival goals, including a departure now", () => {
  assert.equal(leaveByTime(alternate, limits, now), now);
  assert.equal(leaveByTime(alternate, { ...limits, arriveBy: null }, now), null);
  assert.equal(leaveByTime(alternate, limits, now + 1), null);
  assert.equal(leaveByTime(evaluated(route("late", 0, 34)), limits, now), null);
  assert.equal(leaveByTime(evaluated(route("reversed", 15, 12)), limits, now), null);
  assert.equal(leaveByTime({ ...alternate, tradeoffs: ["Over your walking limit"] }, limits, now), null);
  assert.equal(leaveByTime(blocked, limits, now), null);
});

test("keeps the selected route pattern when viable and suggests a viable alternate after a block", () => {
  const samePattern = evaluated(route("shuttle", 4, 30));
  assert.deepEqual(checkLeaveBy(original, [alternate, samePattern], snapshot, limits, now),
    { status: "ready", candidate: samePattern, time: now + 4 * minute });
  assert.deepEqual(checkLeaveBy(original, [blocked, alternate], snapshot, limits, now),
    { status: "ready", candidate: alternate, time: now });
});

test("distinguishes a missing on-time route from service data that cannot be verified", () => {
  const staleBus = evaluated(route("M42", 5, 32, "bus"));
  assert.deepEqual(checkLeaveBy(original, [blocked], snapshot, limits, now), { status: "no-route" });
  assert.deepEqual(checkLeaveBy(original, [staleBus], snapshot, limits, now), { status: "unverified" });
  assert.deepEqual(checkLeaveBy(original, [staleBus, alternate], snapshot, limits, now),
    { status: "ready", candidate: alternate, time: now });
  assert.deepEqual(checkLeaveBy(staleBus.route, [], snapshot, limits, now), { status: "unverified" });
});

test("counts complete minutes earlier and ignores small or later changes", () => {
  assert.equal(earlierLeaveByMinutes(original.departsAt, alternate.route.departsAt), 12);
  assert.equal(earlierLeaveByMinutes(now + 90_000, now), 1);
  assert.equal(earlierLeaveByMinutes(now + 59_000, now), 0);
  assert.equal(earlierLeaveByMinutes(now, now + minute), 0);
});
