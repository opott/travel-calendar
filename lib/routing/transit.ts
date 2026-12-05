import type { Budget } from "../budget";
import { clock } from "../format";
import { getJson, type Fetch } from "../http";
import type { Journey, Plan, Point } from "../types";
import { NoRoute } from "./errors";

interface Leg {
  mode: string;
  from: { name: string };
  to: { name: string };
  startTime: string;
  endTime: string;
  scheduledStartTime?: string;
  routeShortName?: string;
  headsign?: string;
  agencyName?: string;
  realTime?: boolean;
  cancelled?: boolean;
}

export interface Itinerary {
  startTime: string;
  endTime: string;
  legs: Leg[];
}

const ENDPOINT = "https://api.transitous.org/api/v5/plan";

function modeName(mode: string): string {
  if (mode === "BUS" || mode === "COACH") return "Bus";
  if (mode === "TRAM") return "Tram";
  if (mode.includes("RAIL") || mode === "SUBWAY" || mode === "METRO") return "Train";
  return "Public transport";
}

export async function planTransit(
  journey: Journey,
  from: Point,
  to: Point,
  now: Date,
  budget: Budget,
  userAgent: string,
  fetcher: Fetch = fetch,
): Promise<Plan> {
  const request = async (time: Date, arriveBy: boolean): Promise<Itinerary[]> => {
    budget.spend();
    const query = new URLSearchParams({
      fromPlace: `${from.lat},${from.lon}`,
      toPlace: `${to.lat},${to.lon}`,
      time: time.toISOString(),
      arriveBy: String(arriveBy),
      numItineraries: "5",
    });
    const data = await getJson<{ itineraries?: Itinerary[]; direct?: Itinerary[] }>(
      fetcher,
      "Transitous",
      `${ENDPOINT}?${query}`,
      { headers: { "User-Agent": userAgent } },
    );
    return [...(data.itineraries ?? []), ...(data.direct ?? [])].filter(
      (i) => new Date(i.startTime) >= now && !i.legs.some((leg) => leg.cancelled),
    );
  };

  const earliest = (list: Itinerary[]) => [...list].sort((a, b) => Date.parse(a.endTime) - Date.parse(b.endTime))[0];
  const warnings: string[] = [];
  let best: Itinerary | undefined;

  if (journey.direction === "out") {
    const inTime = (await request(journey.anchor, true)).filter((i) => new Date(i.endTime) <= journey.anchor);
    best = inTime.sort(
      (a, b) => Date.parse(b.startTime) - Date.parse(a.startTime) || Date.parse(a.endTime) - Date.parse(b.endTime),
    )[0];
    if (!best) {
      best = earliest(await request(now, false));
      if (best && new Date(best.endTime) > journey.anchor) {
        warnings.push(`Nothing found that arrives by ${clock(journey.anchor)}`);
      }
    }
  } else {
    const after = journey.anchor > now ? journey.anchor : now;
    best = earliest((await request(after, false)).filter((i) => new Date(i.startTime) >= after));
  }
  if (!best) throw new NoRoute("No public transport found for this time");

  const rides = best.legs.filter((leg) => leg.mode !== "WALK");
  const names = [...new Set(rides.map((leg) => modeName(leg.mode)))];
  const label = rides.length === 0 ? "Walk" : names.length === 1 ? names[0]! : "Public transport";
  const place = (name: string) => (name === "START" ? journey.from : name === "END" ? journey.to : name);

  const delayed = rides.some(
    (leg) =>
      leg.realTime && leg.scheduledStartTime && Date.parse(leg.startTime) - Date.parse(leg.scheduledStartTime) >= 180_000,
  );

  const lines = best.legs.map((leg) => {
    const start = clock(new Date(leg.startTime));
    const end = clock(new Date(leg.endTime));
    if (leg.mode === "WALK") return `${start} Walk to ${place(leg.to.name)} (arrive ${end})`;
    const service = [modeName(leg.mode), leg.routeShortName].filter(Boolean).join(" ");
    const detail = [leg.headsign && `towards ${leg.headsign}`, leg.agencyName && `(${leg.agencyName})`]
      .filter(Boolean)
      .join(" ");
    const live = leg.realTime ? "live" : "timetable only";
    return `${start} ${service} ${detail} from ${place(leg.from.name)} to ${place(leg.to.name)}, arrive ${end} [${live}]`;
  });

  return {
    departure: new Date(best.startTime),
    arrival: new Date(best.endTime),
    label,
    lines,
    warnings,
    status: warnings.length ? "check" : delayed ? "delayed" : "ok",
    fingerprint: rides.map((l) => `${l.mode} ${l.routeShortName ?? ""} ${l.from.name}>${l.to.name}`).join("|") || "walk",
    sources: "Transitous (https://transitous.org/sources/), © OpenStreetMap contributors",
  };
}
