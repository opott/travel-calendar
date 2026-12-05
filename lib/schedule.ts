import type { Journey, TravelEvent } from "./types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const SOON = 2 * HOUR;

export function isDue(journey: Journey, existing: TravelEvent | undefined, now: Date): boolean {
  if (!existing || existing.requestHash !== journey.requestHash) {
    // A new or edited request is only worth planning while its anchor is ahead.
    return journey.anchor > now;
  }
  const until = existing.start.getTime() - now.getTime();
  if (until <= 0) return false;
  if (existing.stale) return true;
  const interval = until < SOON ? 5 * MINUTE : until <= 24 * HOUR ? HOUR : 24 * HOUR;
  // One minute of slack so a slightly early scheduler tick still counts.
  return now.getTime() - existing.checkedAt.getTime() >= interval - MINUTE;
}
