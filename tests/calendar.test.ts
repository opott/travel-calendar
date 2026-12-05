import { describe, expect, it } from "vitest";
import { calendarClient } from "../lib/calendar";
import { decrypt, encrypt } from "../lib/crypto";
import type { TravelEvent } from "../lib/types";

const event: TravelEvent = {
  id: "abc",
  key: "abc",
  title: "Drive to Library",
  description: "d",
  start: new Date("2026-12-07T08:00:00Z"),
  end: new Date("2026-12-07T08:30:00Z"),
  requestHash: "h",
  fingerprint: "f",
  status: "ok",
  checkedAt: new Date("2026-12-07T06:00:00Z"),
  stale: false,
};

function fake(...replies: { status?: number; body?: unknown }[]) {
  const calls: { method: string; url: string; body?: string }[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url: String(url), body: init.body as string });
    const next = replies.shift() ?? {};
    return new Response(JSON.stringify(next.body ?? {}), { status: next.status ?? 200 });
  }) as unknown as typeof fetch;
  return { client: calendarClient("token", fetcher), calls };
}

describe("calendar", () => {
  it("overwrites when the event ID already exists", async () => {
    const { client, calls } = fake({ status: 409 });
    await client.apply("travel", { type: "create", event });
    expect(calls.map((c) => c.method)).toEqual(["POST", "PUT"]);
  });

  it("round-trips a travel event and ignores manual duplicates", async () => {
    const writer = fake();
    await writer.client.apply("travel", { type: "update", event });
    const written = JSON.parse(writer.calls[0]!.body!);
    const reader = fake({ body: { items: [written, { ...written, id: "copy" }] } });
    expect(await reader.client.readTravel("travel", event.start, event.end)).toEqual([event]);
  });

  it("skips declined source events and follows pages", async () => {
    const item = { id: "1", start: { dateTime: "2026-12-07T09:00:00Z" }, end: { dateTime: "2026-12-07T10:00:00Z" } };
    const { client } = fake(
      { body: { items: [{ ...item, attendees: [{ self: true, responseStatus: "declined" }] }], nextPageToken: "n" } },
      { body: { items: [{ ...item, id: "2" }] } },
    );
    expect((await client.readSources(["primary"], event.start, event.end)).map((e) => e.id)).toEqual(["2"]);
  });
});

describe("token encryption", () => {
  const key = Buffer.alloc(32, 1).toString("base64");
  it("round-trips", () => expect(decrypt(encrypt("secret", key), key)).toBe("secret"));
  it("rejects the wrong key", () => {
    expect(() => decrypt(encrypt("secret", key), Buffer.alloc(32, 2).toString("base64"))).toThrow();
  });
});
