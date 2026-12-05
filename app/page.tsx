import { SignInButton, UserButton } from "@clerk/nextjs";
import { viewer } from "@/lib/auth";
import { calendarClient } from "@/lib/calendar";
import { accessToken } from "@/lib/google";
import { dayAndClock } from "@/lib/format";
import { message } from "@/lib/run";
import { load } from "@/lib/store";
import type { TravelEvent } from "@/lib/types";
import { Controls } from "./controls";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function Page() {
  const { userId, isOwner } = await viewer();
  if (!userId) {
    return (
      <main>
        <h1>Travel calendar</h1>
        <SignInButton />
      </main>
    );
  }
  if (!isOwner) {
    return (
      <main>
        <h1>No access</h1>
        <p>
          This site is private. Your user ID is <code>{userId}</code>.
        </p>
        <UserButton />
      </main>
    );
  }

  const saved = await load();
  let upcoming: TravelEvent[] = [];
  let problem: string | undefined;
  if (saved.refreshToken && saved.calendarId) {
    try {
      const now = new Date();
      const calendar = calendarClient(await accessToken(saved.refreshToken));
      upcoming = await calendar.readTravel(saved.calendarId, now, new Date(now.getTime() + 9 * 86_400_000));
      upcoming.sort((a, b) => a.start.getTime() - b.start.getTime());
    } catch (error) {
      problem = message(error);
    }
  }
  const errors = [...(problem ? [problem] : []), ...saved.state.errors];

  return (
    <main>
      <header>
        <h1>Travel calendar</h1>
        <UserButton />
      </header>
      <p>
        Google Calendar: {saved.refreshToken ? "connected" : "not connected"}.{" "}
        <a href="/api/google/start">{saved.refreshToken ? "Reconnect" : "Connect"}</a>
      </p>
      <p>Last run: {saved.state.lastRunAt ? dayAndClock(new Date(saved.state.lastRunAt)) : "never"}</p>
      <Controls />
      {errors.length > 0 && (
        <section>
          <h2>Errors</h2>
          <ul>
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2>Upcoming journeys</h2>
        {upcoming.length === 0 && <p>None yet.</p>}
        {upcoming.map((e) => (
          <details key={e.id}>
            <summary>
              {dayAndClock(e.start)}: {e.title} (checked {dayAndClock(e.checkedAt)})
            </summary>
            <pre>{e.description}</pre>
          </details>
        ))}
      </section>
    </main>
  );
}
