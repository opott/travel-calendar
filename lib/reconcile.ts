import { clock, dayAndClock } from "./format";
import type { Journey, Plan, TravelEvent } from "./types";

const STALE_PREFIX = "Not refreshed since ";

export type Change =
  | { type: "create" | "update"; event: TravelEvent }
  | { type: "touch"; event: TravelEvent }
  | { type: "delete"; event: TravelEvent };

export function toEvent(journey: Journey, plan: Plan, now: Date): TravelEvent {
  const prefix = plan.status === "delayed" ? "Delayed: " : plan.status === "check" ? "Check: " : "";
  const description = [
    `${journey.direction === "out" ? "Travel to" : "Return from"} ${journey.sourceTitle}`,
    `Leave ${clock(plan.departure)}, arrive ${clock(plan.arrival)}`,
    ...plan.warnings,
    "",
    ...plan.lines,
    "",
    `Data: ${plan.sources}`,
    `Updated ${dayAndClock(now)}`,
  ].join("\n");
  return {
    id: journey.key,
    key: journey.key,
    title: `${prefix}${plan.label} to ${journey.to}`,
    description,
    start: plan.departure,
    end: plan.arrival,
    requestHash: journey.requestHash,
    fingerprint: plan.fingerprint,
    status: plan.status,
    checkedAt: now,
    stale: false,
  };
}

export function reconcile(journey: Journey, existing: TravelEvent | undefined, plan: Plan, now: Date): Change {
  const next = toEvent(journey, plan, now);
  if (!existing) return { type: "create", event: next };
  const changed =
    existing.stale ||
    existing.requestHash !== next.requestHash ||
    existing.fingerprint !== next.fingerprint ||
    existing.status !== next.status ||
    Math.abs(existing.start.getTime() - next.start.getTime()) >= 3 * 60_000;
  return changed ? { type: "update", event: next } : { type: "touch", event: { ...existing, checkedAt: now } };
}

/** Keeps the last good plan. checkedAt stays put, so the next run retries. */
export function markStale(existing: TravelEvent): Change | null {
  if (existing.stale) return null;
  const note = `${STALE_PREFIX}${dayAndClock(existing.checkedAt)}`;
  return { type: "update", event: { ...existing, stale: true, description: `${note}\n\n${existing.description}` } };
}

/** Journeys that have already started are left as history. */
export function orphans(existing: TravelEvent[], wanted: Set<string>, now: Date): Change[] {
  return existing.filter((e) => !wanted.has(e.key) && e.start > now).map((event) => ({ type: "delete", event }));
}
