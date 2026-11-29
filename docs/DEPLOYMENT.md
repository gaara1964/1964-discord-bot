# Deployment guide

The initial deployment target is a **$0/month hobby setup**. It uses the free plans of Render, Vercel, Neon, and UptimeRobot. Free-tier limits apply; this is suitable for development and a small test bot, not a production SLA.

## Neon

The dedicated Neon project `1964-discord-bot` is in the connected `1964dev` organization, region `aws-ap-southeast-1` (Singapore). Its Free plan currently includes 100 CU-hours and 1 GB of storage per project. Compute can scale to zero while idle and wake on database requests, so the first query after inactivity may be slower.

Set `DATABASE_URL` in local `.env`, Render and Vercel. Apply the initial schema from the repository root:

```bash
pnpm install
pnpm db:migrate
```

Keep the connection string secret. Watch Neon compute usage if the bot becomes busy; exceeding free allowances can require a plan change.

## Render bot service (Free web service)

Render does not offer a Free Background Worker. The bot therefore runs as a **Free Web Service** with a tiny HTTP health endpoint in the same Node.js process. The process still connects to Discord through the Gateway; do not configure Discord's HTTP Interactions Endpoint.

- Service type: Web Service
- Plan: Free
- Region: Singapore
- Build: `corepack enable && pnpm install --no-frozen-lockfile`
- Start: `pnpm --filter @1964/bot-worker start`
- Health check path: `/healthz`
- Environment: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DATABASE_URL`
- Optional flags: `ENABLE_GUILD_MEMBERS_INTENT`, `ENABLE_MESSAGE_CONTENT_INTENT` (both default to false)

Render Free web services spin down after 15 minutes without an incoming HTTP request or incoming WebSocket message. To avoid routine sleeping, create a free HTTP monitor in UptimeRobot and point it to the Render service URL plus `/healthz`. Use the UptimeRobot Free plan's 5-minute check interval. This request keeps the web service active; it does not replace Discord Gateway heartbeats.

Render includes 750 free instance-hours per workspace per month. One continuously active service uses up to 744 hours in a 31-day month, leaving little headroom. Do not add other always-on free Render services to this workspace without checking usage. If the workspace exhausts its included hours, free services may be suspended until the next month.

Free Render instances are intended for hobby/testing and do not include production uptime guarantees. The bot may still restart, experience cold starts, or be interrupted by platform maintenance.

## Vercel dashboard

The dashboard is deployed as a Vercel project linked to this repository:

- Project: `1964-discord-bot`
- Root directory: `apps/dashboard`
- Framework: Next.js
- Node.js: 22.x
- Environment: `DATABASE_URL`; optionally `NEXT_PUBLIC_DISCORD_CLIENT_ID` once the Discord application ID is configured

The connected Vercel team currently uses the Hobby plan ($0). Vercel Hobby is restricted to personal, non-commercial use. Keep this deployment for development and personal testing only; move to an eligible paid plan or another host before commercial operation.

The current dashboard is a presentation shell plus a database health endpoint. It is not yet an authenticated guild management product.

## UptimeRobot setup

1. Create a free account at https://uptimerobot.com/.
2. Add a new HTTP(s) monitor.
3. Set the URL to `https://YOUR-RENDER-SERVICE.onrender.com/healthz`.
4. Keep the interval at 5 minutes.
5. Save it and confirm the monitor reports HTTP 200.

The monitor must target the actual Render service URL after the service has been created.

## Discord command registration

Set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`. For fast development command refreshes, set `DISCORD_GUILD_ID` to your test server. Then run `pnpm bot:register`. Omit the guild ID for global command registration.

## Verification

- Render logs contain `[health] listening on port ...`.
- Render logs contain `[ready] logged in as ...`.
- `/healthz` returns JSON with `status: "ok"`.
- Run `/ping`, `/about`, and `/server` in the test guild.
- Vercel `/api/health` returns `status: ok` when the database is reachable.
- Confirm environment variables never appear in Git or browser bundles.
- Commit a `pnpm-lock.yaml` after the first install, then consider changing the build command to `pnpm install --frozen-lockfile`.
