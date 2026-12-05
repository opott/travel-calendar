# Travel calendar

Adds travel time to Google Calendar for tagged events, and keeps it up to date. Single user.

## Tag an event

Put this in the event description:

    #travel
    from: home
    to: Birmingham New Street
    mode: transit
    buffer: 10
    return: yes

`mode` is required (`drive`, `walk` or `transit`). `from` defaults to `home`, `to` to the event's location,
`buffer` to 10 minutes and `return` to `no`. Travel appears in a separate "Travel" calendar.

Public transport times are currently timetable only: live delays and cancellations are not yet applied.

## Setup

1. **Repository.** Push this to a public GitHub repository (Transitous requires open source).
2. **Vercel.** Import the repository, then add your domain or subdomain under Settings > Domains and create the DNS record Vercel shows.
3. **Clerk.** Create an application, then its production instance for your domain, and add the DNS records Clerk lists.
   Copy the publishable and secret keys. Turn off open sign-up once your account exists (optional: the app already
   shows nothing to anyone else).
4. **Google Cloud.** Create a project and enable the Google Calendar API. Configure the consent screen as External,
   add the scopes `calendar.events.readonly` and `calendar.app.created`, and set publishing status to **In production**
   (in Testing, access expires after 7 days). Create a *Web application* OAuth client with redirect URI
   `https://YOUR-DOMAIN/api/google/callback`. You will see an "unverified app" warning when connecting your own account.
5. **TomTom.** Create a developer account and API key. Check its current free allowance as you sign up.
6. **Environment variables.** Add everything in `.env.example` to the Vercel project, then redeploy.
7. **First sign-in.** Visit your site, sign in, copy the user ID shown into `ALLOWED_USER_ID`, and redeploy.
8. **Connect Google** from the status page. Tag an event, press **Preview changes**, then **Refresh now**.
9. **Scheduler.** At cron-job.org, call `https://YOUR-DOMAIN/api/run` every 5 minutes with the header
   `Authorization: Bearer YOUR_CRON_SECRET`. It should answer 202.

Vercel's free tier is for non-commercial use.

## Local development

    npm install
    cp .env.example .env.local   # use Clerk development keys here
    npm run dev

For Google sign-in locally, also add `http://localhost:3000/api/google/callback` as a redirect URI.

    npm test
    npm run typecheck

## Credits

Public transport routing by [Transitous](https://transitous.org/) ([sources](https://transitous.org/sources/)).
Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Road routing by TomTom.
