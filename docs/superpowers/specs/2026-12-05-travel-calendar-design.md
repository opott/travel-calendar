# Travel calendar: design

Date: 2026-12-05. Status: approved; stage 1 built.

## Purpose

Add travel time to a Google Calendar for events the user tags, and keep it current as traffic, closures and public transport change. Single user.

## Constraints

- Hosted on Vercel's free (Hobby) tier, which is for non-commercial use.
- No payment card with any service. A domain the user already owns is used for the live site.
- Source code is public and open source (MIT). No addresses, keys or personal data in the repository.
- The user chooses the travel mode for each event.

## Event tags

Placed in an event's description:

```text
#travel
from: home
to: Birmingham New Street
mode: transit
buffer: 10
return: yes
```

| Key | Required | Default | Meaning |
|---|---|---|---|
| `#travel` | yes | | Marks the event |
| `from` | no | `home` | Saved place name, or an address |
| `to` | no | event location | Saved place name, or an address |
| `mode` | yes | | `drive`, `walk` or `transit` |
| `buffer` | no | `10` | Minutes to arrive before the event starts |
| `return` | no | `no` | Also plan `to` back to `from`, leaving when the event ends |

Keys are case-insensitive. Google may store descriptions as HTML, so the parser reads the plain text. Recurring events are handled one occurrence at a time. All-day events are skipped with an error on the status page.

A missing or invalid value produces a status page error, and no travel event, for that source event.

## Travel events

- Written to a separate "Travel" calendar that the app creates. Source events are never edited.
- Title: mode and destination, for example `Bus to Birmingham New Street`, prefixed `Delayed:`, `Cancelled:` or `Check:` when needed.
- Time: planned departure to planned arrival.
- Description: route, bus or tram numbers, stops, times, data sources, and when it was last checked.
- A popup reminder 10 minutes before departure.
- Identified by a deterministic event ID derived from source calendar, event and direction, so overlapping runs cannot create duplicates. Private extended properties hold the source reference, last check time and route fingerprint.
- Deleted when its source event is deleted, cancelled or loses its tag.

## Architecture

A Next.js (App Router, TypeScript) app on Vercel.

| Unit | Responsibility | Depends on |
|---|---|---|
| `tags` | Parse a description into a journey request | nothing |
| `places` | Resolve a saved name or address to coordinates | TomTom geocoding |
| `routing/road` | Drive and walk plans | TomTom Routing |
| `routing/transit` | Public transport plans | Transitous |
| `live` (stage 2) | Apply live bus times to a transit plan | TfWM feeds, Vercel Blob |
| `schedule` | Decide which journeys are due a recheck | nothing |
| `reconcile` | Compare plans with travel events and produce changes | nothing |
| `calendar` | Read source events, apply changes | Google Calendar API |
| `store` | Read and write app state | Clerk private metadata |

Every planner returns the same shape: departure, arrival, legs, warnings, route fingerprint. `tags`, `schedule` and `reconcile` are pure functions.

### One run

1. Read tagged events for the next 7 days from the source calendars (primary by default).
2. Read existing travel events.
3. For each journey due a check, plan it.
4. Reconcile, then create, update or delete travel events.
5. Save a run summary and errors.

In dry-run mode, steps 4 and 5 write nothing and the proposed changes are returned.

### Triggers

- cron-job.org calls `/api/run` every 5 minutes with a bearer secret.
- "Refresh now" on the status page runs the same code under Clerk sign-in.

## Recheck rules

| Time until departure | Recheck |
|---|---|
| Under 2 hours | every 5 minutes |
| 2 to 24 hours | hourly |
| 1 to 7 days | daily |

New or edited source events (including changed tags or times) are planned on the next run. Rechecks stop once departure has passed.

A travel event is rewritten when departure moves by 3 minutes or more, the route fingerprint changes, or a warning appears or clears. Otherwise only the last check time is saved.

## Routing

**Drive and walk:** TomTom, with arrive-by for outward journeys and depart-at for return journeys. Traffic is enabled for driving, so predictions are used ahead of time and live traffic and closures near departure.

**Transit:** Transitous, same timing rules. Requests send a User-Agent with the app name, version and repository URL. The app credits Transitous sources and OpenStreetMap. It stays under 600 planning requests in 24 hours (Transitous asks to be contacted above about 720).

**Live bus times (stage 2):** TfWM publishes a static GTFS timetable and a GTFS-RT trip updates feed. A daily GitHub Actions job condenses the timetable and uploads it to a private Vercel Blob store, so the data is not republished. Legs are matched to TfWM trips by route number, boarding stop and scheduled time. A delayed leg updates the event. A cancelled leg or missed connection triggers a replan that excludes that trip, and the updated event is titled `Cancelled:` and names the lost service. If no replacement exists, the title stays and the description says so. Unmatched legs are labelled "timetable only".

## Sign-in and connections

- Clerk production instance on the user's own domain or subdomain.
- Only the Clerk user ID in `ALLOWED_USER_ID` can see the page or use its actions. The server checks this on every request.
- Google Calendar is connected once from the status page, with scopes limited to reading events and managing calendars the app creates.
- The Google refresh token is encrypted with `TOKEN_KEY` and kept in the allowed user's Clerk private metadata, with the run summary and request counter. There is no database.
- The Google OAuth app is set to "In production" so refresh tokens do not expire weekly.

## Status page

Upcoming journeys with last check time, errors, Google connection state, "Refresh now", and a dry-run preview.

## Failure handling

| Failure | Behaviour |
|---|---|
| Routing source unavailable | Keep the last plan, note "not refreshed since HH:MM" |
| No route found | Travel event titled `Check:` with the reason |
| Live feed unavailable | Fall back to timetable, labelled |
| Google access revoked | Status page asks to reconnect |
| Request budget nearly spent | Check only journeys leaving within 2 hours |

One journey's failure does not stop the others.

## Configuration

Private Vercel environment variables: Clerk keys, `ALLOWED_USER_ID`, Google client ID and secret, `TOMTOM_API_KEY`, `CRON_SECRET`, `TOKEN_KEY`, `PLACES` (JSON of saved names to addresses), `APP_URL`, and in stage 2 the TfWM ID and key and the Blob credentials.

## Testing

- Unit tests for `tags`, `schedule` and `reconcile`, including clock changes between GMT and BST.
- Planner tests against saved sample responses with no personal data.
- Calendar and store tests against fakes.
- A dry run against the real calendar before the first write.

## Stages

1. Sign-in, status page, Google connection, drive, walk and timetable transit, rechecks.
2. Live bus delays and replanning.

## Out of scope

Choosing the mode automatically, live phone location, push or SMS alerts, multiple users, rail delay feeds.

## Unverified, to confirm during the build

- TfWM feeds: access terms, whether they work over HTTPS (their documentation shows plain HTTP with keys in the URL), and Metro coverage. TfWM says a new API and credentials replace the current ones in 2027.
- Matching Transitous legs to TfWM trips.
- TomTom's current free allowance and card requirement.
- Transitous live data: a test on 2026-12-05 returned West Midlands bus and Metro legs, all timetable-only.
- Clerk and Vercel Blob free allowances.
