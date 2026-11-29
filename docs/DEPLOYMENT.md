# Deployment guide

## Neon

The dedicated Neon project `1964-discord-bot` has been created in the connected `1964dev` organization, region `aws-ap-southeast-1` (Singapore). Retrieve its pooled connection string from Neon and keep it secret.

Set `DATABASE_URL` in local `.env`, Render and Vercel. Apply the initial schema from the repository root:

```bash
pnpm install
pnpm db:migrate
```

Do not point the bot at the existing database for another product.

## Render Background Worker

Create a Background Worker from this repository. Use repository root as the service root directory.

- Build: `corepack enable && pnpm install`
- Start: `pnpm start:worker`
- Runtime: Node.js 22
- Environment: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DATABASE_URL`
- Optional flags: `ENABLE_GUILD_MEMBERS_INTENT`, `ENABLE_MESSAGE_CONTENT_INTENT`

Keep one worker instance running. This is a Gateway process, not a sleeping web server, so do not deploy it as a Vercel Function or a sleeping Render web service.

## Vercel dashboard

Create a Vercel project linked to this repository:

- Root directory: `apps/dashboard`
- Framework: Next.js
- Install: `pnpm install`
- Build: `pnpm --filter @1964/dashboard build`
- Environment: `DATABASE_URL`; optionally `NEXT_PUBLIC_DISCORD_CLIENT_ID` once the bot application ID is configured

The current dashboard is a presentation shell plus a database health endpoint. It is not yet an authenticated guild management product.

## Discord command registration

Set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`. For fast development command refreshes, set `DISCORD_GUILD_ID` to your test server. Then run `pnpm bot:register`. Omit the guild ID for global command registration.

## Verification

- Worker logs contain `[ready] logged in as ...`.
- Run `/ping`, `/about`, and `/server` in the test guild.
- Vercel `/api/health` returns `status: ok` when the database is reachable.
- Confirm environment variables never appear in Git or browser bundles.
- Commit a `pnpm-lock.yaml` after the first install, then change Render's build command to `pnpm install --frozen-lockfile`.
