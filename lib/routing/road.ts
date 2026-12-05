import { clock } from "../format";
import { getJson, HttpError, type Fetch } from "../http";
import type { Journey, Plan, Point } from "../types";
import { NoRoute } from "./errors";

interface Summary {
  lengthInMeters: number;
  travelTimeInSeconds: number;
  trafficDelayInSeconds?: number;
  departureTime: string;
  arrivalTime: string;
}

export async function planRoad(
  journey: Journey,
  from: Point,
  to: Point,
  now: Date,
  key: string,
  fetcher: Fetch = fetch,
): Promise<Plan> {
  const driving = journey.mode === "drive";

  const request = async (timing: Record<string, string>): Promise<Summary> => {
    const query = new URLSearchParams({
      key,
      travelMode: driving ? "car" : "pedestrian",
      traffic: String(driving),
      ...timing,
    });
    try {
      const data = await getJson<{ routes?: { summary: Summary }[] }>(
        fetcher,
        "TomTom routing",
        `https://api.tomtom.com/routing/1/calculateRoute/${from.lat},${from.lon}:${to.lat},${to.lon}/json?${query}`,
      );
      const summary = data.routes?.[0]?.summary;
      if (!summary) throw new NoRoute("TomTom found no route");
      return summary;
    } catch (error) {
      if (error instanceof HttpError && error.status === 400 && /NO_ROUTE_FOUND|MAP_MATCHING/.test(error.body)) {
        throw new NoRoute("TomTom found no route");
      }
      throw error;
    }
  };

  const soon = new Date(now.getTime() + 60_000);
  const warnings: string[] = [];
  let summary: Summary | undefined;

  if (journey.direction === "out") {
    try {
      summary = await request({ arriveAt: journey.anchor.toISOString() });
    } catch (error) {
      // An arrive-by time that would need leaving in the past is rejected.
      if (!(error instanceof HttpError && error.status === 400)) throw error;
    }
    if (!summary || new Date(summary.departureTime) < now) {
      summary = await request({ departAt: soon.toISOString() });
      if (new Date(summary.arrivalTime) > journey.anchor) {
        warnings.push(`Leave now: you may not arrive by ${clock(journey.anchor)}`);
      }
    }
  } else {
    summary = await request({ departAt: (journey.anchor > soon ? journey.anchor : soon).toISOString() });
  }

  const delay = Math.round((summary.trafficDelayInSeconds ?? 0) / 60);
  const km = summary.lengthInMeters / 1000;
  const minutes = Math.round(summary.travelTimeInSeconds / 60);

  return {
    departure: new Date(summary.departureTime),
    arrival: new Date(summary.arrivalTime),
    label: driving ? "Drive" : "Walk",
    lines: [
      `${minutes} min, ${(km / 1.609344).toFixed(1)} miles`,
      ...(driving && delay > 0 ? [`Includes about ${delay} min of traffic delay`] : []),
    ],
    warnings,
    status: warnings.length ? "check" : driving && delay >= 10 ? "delayed" : "ok",
    // A noticeably different distance means a different route, such as a diversion.
    fingerprint: `${journey.mode}:${Math.round(km * 2) / 2}`,
    sources: "TomTom",
  };
}
