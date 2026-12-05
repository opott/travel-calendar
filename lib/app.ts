import { calendarClient } from "./calendar";
import { env, sourceCalendars, userAgent } from "./config";
import { accessToken } from "./google";
import { HttpError } from "./http";
import { parsePlaces, placeResolver } from "./places";
import { message, run, type RunResult } from "./run";
import { planRoad } from "./routing/road";
import { planTransit } from "./routing/transit";
import { load, saveCalendarId, saveState } from "./store";

export async function runNow(dryRun: boolean): Promise<RunResult> {
  const now = new Date();
  const saved = await load();
  try {
    if (!saved.refreshToken) throw new Error("Google Calendar is not connected");
    const calendar = calendarClient(await accessToken(saved.refreshToken));
    const key = env("TOMTOM_API_KEY");
    const resolve = placeResolver(parsePlaces(process.env.PLACES), key);

    let calendarId = saved.calendarId;
    const createCalendar = async () => {
      calendarId = await calendar.createTravelCalendar();
      await saveCalendarId(calendarId);
    };
    if (!calendarId && !dryRun) await createCalendar();

    const result = await run(
      {
        readSources: (from, to) => calendar.readSources(sourceCalendars(), from, to),
        readTravel: async (from, to) => {
          if (!calendarId) return [];
          try {
            return await calendar.readTravel(calendarId, from, to);
          } catch (error) {
            if (!(error instanceof HttpError && error.status === 404)) throw error;
            // The Travel calendar was deleted by hand.
            if (dryRun) return [];
            await createCalendar();
            return [];
          }
        },
        plan: async (journey, at, budget) => {
          const from = await resolve(journey.from);
          const to = await resolve(journey.to);
          return journey.mode === "transit"
            ? planTransit(journey, from, to, at, budget, userAgent())
            : planRoad(journey, from, to, at, key);
        },
        apply: (change) => calendar.apply(calendarId!, change),
      },
      { now, buckets: saved.state.buckets, dryRun },
    );

    // A dry run still used planning requests, so the count is always kept.
    await saveState(
      dryRun
        ? { ...saved.state, buckets: result.buckets }
        : { lastRunAt: now.toISOString(), errors: result.errors, buckets: result.buckets },
    );
    return result;
  } catch (error) {
    if (!dryRun) await saveState({ ...saved.state, lastRunAt: now.toISOString(), errors: [message(error)] });
    throw error;
  }
}
