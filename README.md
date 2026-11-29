# 1964 — Discord Administration Platform

1964 is a multi-guild Discord administration bot and web control panel. The dashboard is the administration interface; the Discord worker is the execution layer; Neon PostgreSQL is the shared source of truth.

## Components

- `apps/dashboard`: Next.js public site and Discord OAuth control panel. Deploy on Vercel.
- `apps/bot-worker`: persistent discord.js Gateway process and durable action worker. Deploy as a Render Free Web Service for hobby/testing.
- `packages/database`: Drizzle schema, Neon PostgreSQL client, and SQL migrations.
- `docs`: architecture, deployment and Discord application setup.

The bot owns the Discord Gateway connection. Slash commands arrive via `interactionCreate`; do not configure Discord's HTTP Interactions Endpoint URL for this application.

## Current implemented foundation

- Discord Gateway startup, health endpoint, and global command registration.
- `/ping`, `/about`, `/server`, `/feature`, and `/ticket-panel`.
- Discord OAuth login foundation with encrypted HttpOnly session cookies and CSRF state validation.
- Server directory limited to guilds where 1964 is installed and the signed-in user owns the guild or has Manage Server/Administrator.
- Guild-scoped feature settings and APIs.
- Dashboard foundations for moderation actions, server/channel/role operations, welcome/goodbye configuration, blocked-word AutoMod, tickets, custom prefix commands, module flags and audit history.
- Durable Neon job queue. The worker independently checks the operator's Discord permissions and role hierarchy before executing administrative actions.
- Private support-ticket channel creation and close controls.

This is an active implementation foundation, not a claim that every Discord administration feature is complete. Some modules require privileged Gateway intents, additional UI pickers, transcripts, rate limits, test coverage or future implementation. See the roadmap.

## Architecture

```
Browser
  │ Discord OAuth2
  ▼
Vercel / Next.js Dashboard ─── Neon PostgreSQL
                                  ▲
                                  │ settings, audit log, durable jobs
                                  ▼
Render / Discord Gateway Worker ─── Discord API
```

The browser never receives the Discord bot token or Neon connection string. All administrative writes are server-side and scoped to one guild. The worker checks the operator's current guild permissions again when it processes a queued action.

## Quick start (local development)

Requirements: Node.js 22+, pnpm 9+, a Discord application/bot token, Discord OAuth client secret, and a Neon PostgreSQL database.

1. Copy `.env.example` to `.env` and fill in the values described in `docs/DISCORD_SETUP.md`.
2. Install dependencies with `pnpm install`.
3. Apply database migrations with `pnpm db:migrate`.
4. Register commands with `pnpm bot:register`.
5. Start the worker with `pnpm dev:worker`.
6. Start the dashboard with `pnpm dev:dashboard`.

## Deployments

- Dashboard: Vercel project root `apps/dashboard`.
- Discord bot: Render Free Web Service, root of repository.
- Database: Neon PostgreSQL.

See `docs/DEPLOYMENT.md`, `docs/DISCORD_SETUP.md`, `docs/ARCHITECTURE.md`, and `docs/ROADMAP.md`.

## Security

Never commit bot tokens, Discord OAuth client secrets, session encryption keys, OpenAI keys, or Neon connection strings. Configure them only as encrypted/sensitive platform environment variables. Never paste credentials into support chats or source files.
