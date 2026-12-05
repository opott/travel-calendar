import { getJson, HttpError, type Fetch } from "./http";
import type { Change } from "./reconcile";
import type { PlanStatus, SourceEvent, TravelEvent } from "./types";

const BASE = "https://www.googleapis.com/calendar/v3";

interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

export function calendarClient(accessToken: string, fetcher: Fetch = fetch) {
  const call = <T>(path: string, init: RequestInit = {}) =>
    getJson<T>(fetcher, "Google Calendar", `${BASE}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    });
  const eventsPath = (calendarId: string) => `/calendars/${encodeURIComponent(calendarId)}/events`;

  async function list(calendarId: string, from: Date, to: Date): Promise<GoogleEvent[]> {
    const items: GoogleEvent[] = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: "true",
        maxResults: "2500",
        ...(pageToken ? { pageToken } : {}),
      });
      const page = await call<{ items?: GoogleEvent[]; nextPageToken?: string }>(`${eventsPath(calendarId)}?${query}`);
      items.push(...(page.items ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return items.filter((e) => e.status !== "cancelled");
  }

  const body = (event: TravelEvent) => ({
    id: event.id,
    status: "confirmed",
    summary: event.title,
    description: event.description,
    start: { dateTime: event.start.toISOString() },
    end: { dateTime: event.end.toISOString() },
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] },
    extendedProperties: {
      private: {
        travelKey: event.key,
        requestHash: event.requestHash,
        // Property values are limited in length.
        fingerprint: event.fingerprint.slice(0, 900),
        status: event.status,
        checkedAt: event.checkedAt.toISOString(),
        stale: String(event.stale),
      },
    },
  });

  return {
    async createTravelCalendar(): Promise<string> {
      const made = await call<{ id: string }>("/calendars", {
        method: "POST",
        body: JSON.stringify({ summary: "Travel", timeZone: "Europe/London" }),
      });
      return made.id;
    },

    async readSources(calendarIds: string[], from: Date, to: Date): Promise<SourceEvent[]> {
      const lists = await Promise.all(
        calendarIds.map(async (calendarId) =>
          (await list(calendarId, from, to))
            .filter((e) => !e.attendees?.some((a) => a.self && a.responseStatus === "declined"))
            .map((e) => ({
              calendarId,
              id: e.id,
              title: e.summary ?? "(untitled)",
              description: e.description ?? "",
              location: e.location,
              allDay: !e.start.dateTime,
              start: new Date(e.start.dateTime ?? e.start.date!),
              end: new Date(e.end.dateTime ?? e.end.date!),
            })),
        ),
      );
      return lists.flat();
    },

    async readTravel(calendarId: string, from: Date, to: Date): Promise<TravelEvent[]> {
      return (await list(calendarId, from, to)).flatMap((e) => {
        const p = e.extendedProperties?.private;
        if (!p?.travelKey || !e.start.dateTime || !e.end.dateTime) return [];
        // A key copied onto another event (a manual duplicate) is not ours to manage.
        if (p.travelKey !== e.id) return [];
        return [
          {
            id: e.id,
            key: p.travelKey,
            title: e.summary ?? "",
            description: e.description ?? "",
            start: new Date(e.start.dateTime),
            end: new Date(e.end.dateTime),
            requestHash: p.requestHash ?? "",
            fingerprint: p.fingerprint ?? "",
            status: (p.status ?? "ok") as PlanStatus,
            checkedAt: new Date(p.checkedAt ?? 0),
            stale: p.stale === "true",
          },
        ];
      });
    },

    async apply(calendarId: string, change: Change): Promise<void> {
      const events = eventsPath(calendarId);
      const one = `${events}/${change.event.id}`;
      const put = () => call(one, { method: "PUT", body: JSON.stringify(body(change.event)) });
      if (change.type === "create") {
        try {
          await call(events, { method: "POST", body: JSON.stringify(body(change.event)) });
        } catch (error) {
          // The ID exists already: a deleted copy, or an overlapping run.
          if (!(error instanceof HttpError && error.status === 409)) throw error;
          await put();
        }
      } else if (change.type === "update") {
        await put();
      } else if (change.type === "touch") {
        await call(one, {
          method: "PATCH",
          body: JSON.stringify({ extendedProperties: { private: { checkedAt: change.event.checkedAt.toISOString() } } }),
        });
      } else {
        try {
          await call(one, { method: "DELETE" });
        } catch (error) {
          if (!(error instanceof HttpError && (error.status === 404 || error.status === 410))) throw error;
        }
      }
    },
  };
}
