import { describe, expect, it } from "vitest";
import { Budget } from "../lib/budget";
import { parsePlaces, placeResolver } from "../lib/places";
import { NoRoute } from "../lib/routing/errors";
import { planRoad } from "../lib/routing/road";
import { planTransit, type Itinerary } from "../lib/routing/transit";
import type { Journey } from "../lib/types";

const now = new Date("2026-12-07T06:00:00Z");
const point = { lat: 52.4778, lon: -1.8985 };
const journey = (over: Partial<Journey> = {}): Journey => ({
  key: "k",
  direction: "out",
  sourceTitle: "Meeting",
  from: "home",
  to: "Library",
  mode: "drive",
  anchor: new Date("2026-12-07T09:00:00Z"),
  requestHash: "h",
  ...over,
});

const reply = (...bodies: { status?: number; body: unknown }[]) => {
  const urls: string[] = [];
  const fetcher = (async (url: string) => {
    urls.push(String(url));
    const next = bodies.shift()!;
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fetcher, urls };
};

const route = (departureTime: string, arrivalTime: string, delay = 0) => ({
  body: {
    routes: [
      { summary: { lengthInMeters: 8000, travelTimeInSeconds: 1200, trafficDelayInSeconds: delay, departureTime, arrivalTime } },
    ],
  },
});

describe("planRoad", () => {
  it("asks for an arrive-by time with traffic", async () => {
    const { fetcher, urls } = reply(route("2026-12-07T08:40:00Z", "2026-12-07T09:00:00Z", 900));
    const plan = await planRoad(journey(), point, point, now, "key", fetcher);
    expect(urls[0]).toContain("arriveAt=");
    expect(urls[0]).toContain("traffic=true");
    expect(plan).toMatchObject({ label: "Drive", status: "delayed" });
  });

  it("warns when it is already too late", async () => {
    const { fetcher } = reply({ status: 400, body: {} }, route("2026-12-07T08:59:00Z", "2026-12-07T09:19:00Z"));
    const late = journey({ anchor: new Date("2026-12-07T09:00:00Z") });
    expect((await planRoad(late, point, point, now, "key", fetcher)).status).toBe("check");
  });

  it("does not leak the key in errors", async () => {
    const { fetcher } = reply({ status: 500, body: {} });
    await expect(planRoad(journey(), point, point, now, "SECRET", fetcher)).rejects.toThrow(
      /^TomTom routing returned 500$/,
    );
  });
});

const itinerary = (startTime: string, endTime: string, cancelled = false): Itinerary => ({
  startTime,
  endTime,
  legs: [
    {
      mode: "TRAM",
      routeShortName: "Metro",
      from: { name: "Grand Central" },
      to: { name: "Centenary Square" },
      startTime,
      endTime,
      cancelled,
    },
  ],
});

describe("planTransit", () => {
  it("picks the latest departure that arrives in time and skips cancellations", async () => {
    const { fetcher } = reply({
      body: {
        itineraries: [
          itinerary("2026-12-07T08:00:00Z", "2026-12-07T08:30:00Z"),
          itinerary("2026-12-07T08:20:00Z", "2026-12-07T08:50:00Z"),
          itinerary("2026-12-07T08:30:00Z", "2026-12-07T08:55:00Z", true),
          itinerary("2026-12-07T08:40:00Z", "2026-12-07T09:10:00Z"),
        ],
      },
    });
    const budget = new Budget({}, now);
    const plan = await planTransit(journey({ mode: "transit" }), point, point, now, budget, "test/1", fetcher);
    expect(plan.departure.toISOString()).toBe("2026-12-07T08:20:00.000Z");
    expect(plan.label).toBe("Tram");
    expect(plan.lines[0]).toContain("timetable only");
    expect(budget.used()).toBe(1);
  });

  it("reports when nothing runs", async () => {
    const { fetcher } = reply({ body: {} }, { body: {} });
    const result = planTransit(journey({ mode: "transit" }), point, point, now, new Budget({}, now), "test/1", fetcher);
    await expect(result).rejects.toBeInstanceOf(NoRoute);
  });
});

describe("places", () => {
  it("uses saved coordinates without a lookup, whatever the case", async () => {
    const resolve = placeResolver(parsePlaces('{"Home":"52.1, -1.5"}'), "key", reply().fetcher);
    expect(await resolve("HOME")).toEqual({ lat: 52.1, lon: -1.5 });
  });
});
