import { describe, expect, it } from "vitest";
import { Budget, LIMIT } from "../lib/budget";
import { journeysFor } from "../lib/journeys";
import { reconcile, toEvent } from "../lib/reconcile";
import { run, type Deps } from "../lib/run";
import { NoRoute } from "../lib/routing/errors";
import { isDue } from "../lib/schedule";
import { parseTags } from "../lib/tags";
import type { Journey, Plan, SourceEvent, TravelEvent } from "../lib/types";

const now = new Date("2026-12-07T06:00:00Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

const source = (over: Partial<SourceEvent> = {}): SourceEvent => ({
  calendarId: "primary",
  id: "abc",
  title: "Meeting",
  description: "#travel\nmode: drive\nreturn: yes",
  location: "Library",
  allDay: false,
  start: at(180),
  end: at(240),
  ...over,
});

const journey = () => journeysFor(source()).journeys[0]!;
const plan = (over: Partial<Plan> = {}): Plan => ({
  departure: at(120),
  arrival: at(170),
  label: "Drive",
  lines: [],
  warnings: [],
  status: "ok",
  fingerprint: "a",
  sources: "test",
  ...over,
});

describe("parseTags", () => {
  it("ignores events without the marker", () => expect(parseTags("mode: drive")).toBeNull());

  it("applies defaults", () => {
    expect(parseTags("#travel\nmode: transit")).toEqual({
      tags: { from: "home", to: undefined, mode: "transit", buffer: 10, returnTrip: false },
    });
  });

  it("reads HTML descriptions with mixed case keys", () => {
    expect(parseTags("<p>#Travel</p>From: Work<br>TO: Fish &amp; Chip Shop<br/>Mode: Walk<br>buffer: 0")).toEqual({
      tags: { from: "Work", to: "Fish & Chip Shop", mode: "walk", buffer: 0, returnTrip: false },
    });
  });

  it.each(["#travel", "#travel\nmode: fly", "#travel\nmode: walk\nbuffer: soon", "#travel\nmode: walk\nreturn: maybe"])(
    "rejects %j",
    (text) => expect(parseTags(text)).toHaveProperty("error"),
  );
});

describe("journeysFor", () => {
  it("builds outward and return journeys", () => {
    const [out, back] = journeysFor(source()).journeys;
    expect(out).toMatchObject({ from: "home", to: "Library", anchor: at(170) });
    expect(back).toMatchObject({ from: "Library", to: "home", anchor: at(240) });
    expect(out!.key).not.toBe(back!.key);
  });

  it("changes the request hash when the event moves", () => {
    expect(journeysFor(source({ start: at(200) })).journeys[0]!.requestHash).not.toBe(journey().requestHash);
  });

  it("reports all-day events and missing destinations", () => {
    expect(journeysFor(source({ allDay: true })).error).toContain("all-day");
    expect(journeysFor(source({ location: undefined })).error).toContain("to:");
  });

  it("keeps local times right across the clock change", () => {
    const event = source({ start: new Date("2027-03-28T09:00:00+01:00"), end: new Date("2027-03-28T10:00:00+01:00") });
    const j = journeysFor(event).journeys[0]!;
    expect(toEvent(j, plan({ departure: new Date("2027-03-28T07:30:00Z") }), now).description).toContain("Leave 08:30");
  });
});

describe("isDue", () => {
  const existing = (startsIn: number, checkedAgo: number): TravelEvent => ({
    ...toEvent(journey(), plan({ departure: at(startsIn) }), at(-checkedAgo)),
  });

  it.each([
    [60, 3, false],
    [60, 5, true],
    [600, 30, false],
    [600, 60, true],
    [3000, 600, false],
    [3000, 1440, true],
    [-1, 999, false],
  ])("departing in %i min, checked %i min ago: %s", (startsIn, ago, due) => {
    expect(isDue(journey(), existing(startsIn, ago), now)).toBe(due);
  });

  it("replans an edited request straight away", () => {
    expect(isDue({ ...journey(), requestHash: "new" }, existing(3000, 0), now)).toBe(true);
  });
});

describe("reconcile", () => {
  const before = toEvent(journey(), plan(), at(-60));

  it("only touches for a shift under 3 minutes", () => {
    const change = reconcile(journey(), before, plan({ departure: at(118) }), now);
    expect(change.type).toBe("touch");
    expect(change.event.start).toEqual(at(120));
    expect(change.event.checkedAt).toEqual(now);
  });

  it.each([{ departure: at(117) }, { fingerprint: "b" }, { status: "delayed" as const }])("updates for %j", (over) => {
    expect(reconcile(journey(), before, plan(over), now).type).toBe("update");
  });

  it("prefixes delayed titles", () => {
    expect(toEvent(journey(), plan({ status: "delayed" }), now).title).toBe("Delayed: Drive to Library");
  });
});

describe("run", () => {
  const setup = (over: Partial<Deps> = {}) => {
    const applied: string[] = [];
    const deps: Deps = {
      readSources: async () => [source()],
      readTravel: async () => [],
      plan: async (j: Journey) => plan({ departure: new Date(j.anchor.getTime() - 3_600_000), arrival: j.anchor }),
      apply: async (c) => void applied.push(c.type),
      ...over,
    };
    return { deps, applied };
  };
  const options = { now, buckets: {}, dryRun: false };

  it("creates travel events", async () => {
    const { deps, applied } = setup();
    expect((await run(deps, options)).errors).toEqual([]);
    expect(applied).toEqual(["create", "create"]);
  });

  it("writes nothing in a dry run", async () => {
    const { deps, applied } = setup();
    expect((await run(deps, { ...options, dryRun: true })).changes).toHaveLength(2);
    expect(applied).toEqual([]);
  });

  it("deletes travel events whose source lost its tag", async () => {
    const old = toEvent(journey(), plan(), now);
    const { deps, applied } = setup({ readSources: async () => [], readTravel: async () => [old] });
    await run(deps, options);
    expect(applied).toEqual(["delete"]);
  });

  it("keeps the last plan when a source fails", async () => {
    const old = toEvent(journey(), plan({ departure: at(60) }), at(-10));
    const { deps } = setup({
      readTravel: async () => [old],
      plan: async () => {
        throw new Error("offline");
      },
    });
    const result = await run(deps, options);
    expect(result.errors[0]).toContain("offline");
    expect(result.changes[0]!.event.description).toMatch(/^Not refreshed since/);
    expect(result.changes[0]!.event.start).toEqual(at(60));
  });

  it("shows a check event when there is no route", async () => {
    const { deps } = setup({
      plan: async () => {
        throw new NoRoute("Nothing runs then");
      },
    });
    expect((await run(deps, options)).changes[0]!.event.title).toMatch(/^Check: /);
  });

  it("does nothing if calendars cannot be read", async () => {
    const { deps, applied } = setup({
      readSources: async () => {
        throw new Error("down");
      },
    });
    await expect(run(deps, options)).rejects.toThrow("down");
    expect(applied).toEqual([]);
  });
});

describe("Budget", () => {
  it("forgets requests older than a day and stops at the limit", () => {
    const hour = Math.floor(now.getTime() / 3_600_000);
    const budget = new Budget({ [hour - 24]: 100, [hour - 1]: LIMIT - 1 }, now);
    expect(budget.used()).toBe(LIMIT - 1);
    budget.spend();
    expect(() => budget.spend()).toThrow("limit");
  });
});
