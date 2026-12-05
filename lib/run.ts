import { Budget, NEARLY, type Buckets } from "./budget";
import { journeysFor } from "./journeys";
import { markStale, orphans, reconcile, type Change } from "./reconcile";
import { NoRoute } from "./routing/errors";
import { isDue, SOON } from "./schedule";
import type { Journey, Plan, SourceEvent, TravelEvent } from "./types";

export interface Deps {
  readSources(from: Date, to: Date): Promise<SourceEvent[]>;
  readTravel(from: Date, to: Date): Promise<TravelEvent[]>;
  plan(journey: Journey, now: Date, budget: Budget): Promise<Plan>;
  apply(change: Change): Promise<void>;
}

export interface RunResult {
  changes: Change[];
  errors: string[];
  buckets: Buckets;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export async function run(deps: Deps, options: { now: Date; buckets: Buckets; dryRun: boolean }): Promise<RunResult> {
  const { now, dryRun } = options;
  const budget = new Budget(options.buckets, now);
  const errors: string[] = [];
  const changes: Change[] = [];

  // Reading failures abort the run: acting on a partial list could delete travel events.
  // The look-back keeps return journeys alive just after their source event ends.
  const sources = await deps.readSources(new Date(now.getTime() - 6 * HOUR), new Date(now.getTime() + 7 * DAY));
  const travel = await deps.readTravel(new Date(now.getTime() - DAY), new Date(now.getTime() + 9 * DAY));
  const existing = new Map(travel.map((e) => [e.key, e]));

  const journeys: Journey[] = [];
  const wanted = new Set<string>();
  for (const source of sources) {
    const result = journeysFor(source);
    if (result.error) errors.push(result.error);
    for (const journey of result.journeys) {
      journeys.push(journey);
      wanted.add(journey.key);
    }
  }

  const commit = async (change: Change) => {
    if (!dryRun) await deps.apply(change);
    changes.push(change);
  };

  for (const change of orphans(travel, wanted, now)) {
    try {
      await commit(change);
    } catch (error) {
      errors.push(`${change.event.title}: could not delete (${message(error)})`);
    }
  }

  // Soonest first, so a limited budget goes to the journeys that matter.
  journeys.sort((a, b) => a.anchor.getTime() - b.anchor.getTime());
  for (const journey of journeys) {
    const current = existing.get(journey.key);
    if (!isDue(journey, current, now)) continue;
    const departs = current?.start ?? journey.anchor;
    if (journey.mode === "transit" && budget.used() >= NEARLY && departs.getTime() - now.getTime() > SOON) continue;
    try {
      let plan: Plan;
      try {
        plan = await deps.plan(journey, now, budget);
      } catch (error) {
        if (!(error instanceof NoRoute)) throw error;
        plan = noRoutePlan(journey, error.message);
      }
      await commit(reconcile(journey, current, plan, now));
    } catch (error) {
      errors.push(`${journey.sourceTitle}: ${message(error)}`);
      const stale = current && markStale(current);
      if (stale) await commit(stale).catch((e) => errors.push(`${journey.sourceTitle}: ${message(e)}`));
    }
  }

  return { changes, errors, buckets: budget.save() };
}

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function noRoutePlan(journey: Journey, reason: string): Plan {
  const half = 30 * 60_000;
  const outward = journey.direction === "out";
  return {
    departure: outward ? new Date(journey.anchor.getTime() - half) : journey.anchor,
    arrival: outward ? journey.anchor : new Date(journey.anchor.getTime() + half),
    label: "No route",
    lines: [reason, "The times shown are placeholders."],
    warnings: [],
    status: "check",
    fingerprint: "no-route",
    sources: "none",
  };
}
