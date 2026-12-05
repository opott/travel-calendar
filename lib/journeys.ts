import { createHash } from "node:crypto";
import { parseTags } from "./tags";
import type { Direction, Journey, Mode, SourceEvent } from "./types";

export const hash = (...parts: string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 40);

export function journeysFor(event: SourceEvent): { journeys: Journey[]; error?: string } {
  const parsed = parseTags(event.description);
  if (parsed === null) return { journeys: [] };
  const fail = (reason: string) => ({ journeys: [], error: `${event.title}: ${reason}` });
  if ("error" in parsed) return fail(parsed.error);
  if (event.allDay) return fail("all-day events are not supported");

  const { tags } = parsed;
  const to = tags.to ?? event.location;
  if (!to) return fail("add a to: line or give the event a location");

  const make = (direction: Direction, from: string, dest: string, mode: Mode, anchor: Date): Journey => ({
    key: hash(event.calendarId, event.id, direction),
    direction,
    sourceTitle: event.title,
    from,
    to: dest,
    mode,
    anchor,
    requestHash: hash(from, dest, mode, anchor.toISOString(), event.title),
  });

  const journeys = [make("out", tags.from, to, tags.mode, new Date(event.start.getTime() - tags.buffer * 60_000))];
  if (tags.returnTrip) journeys.push(make("back", to, tags.from, tags.mode, event.end));
  return { journeys };
}
