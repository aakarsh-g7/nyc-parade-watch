import { feedsPermitSwitch } from "./policy.ts";
import type { DisruptionSnapshot, EvaluatedRoute, Itinerary, TripLimits } from "./types.ts";

type LeaveByReady = { status: "ready"; candidate: EvaluatedRoute; time: number };
export type LeaveByCheck = LeaveByReady | { status: "no-route" } | { status: "unverified" };

export function leaveByTime(item: EvaluatedRoute, limits: TripLimits, now: number): number | null {
  const deadline = limits.arriveBy;
  if (deadline === null || !Number.isFinite(deadline)) return null;
  if (item.tradeoffs.length || item.impacts.some(({ level }) => level === "block")) return null;
  const { departsAt, arrivesAt } = item.route;
  return Number.isFinite(departsAt) && departsAt >= now && arrivesAt >= departsAt && arrivesAt <= deadline
    ? departsAt : null;
}

export function checkLeaveBy(
  current: Itinerary,
  candidates: EvaluatedRoute[],
  snapshot: DisruptionSnapshot,
  limits: TripLimits,
  now: number,
): LeaveByCheck {
  if (!feedsPermitSwitch(snapshot, current)) return { status: "unverified" };

  const eligible = candidates.flatMap<LeaveByReady>((candidate) => {
    const time = leaveByTime(candidate, limits, now);
    return time === null ? [] : [{ status: "ready", candidate, time }];
  });
  const verified = eligible.filter(({ candidate }) => feedsPermitSwitch(snapshot, candidate.route));
  const best = verified.find(({ candidate }) => candidate.route.pattern === current.pattern) ?? verified[0];
  if (best) return best;
  return eligible.length ? { status: "unverified" } : { status: "no-route" };
}

export function earlierLeaveByMinutes(previous: number, next: number): number {
  return Math.max(0, Math.floor((previous - next) / 60_000));
}
