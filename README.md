# 1964 — Discord Bot Platform

A multi-guild Discord bot platform with a persistent Discord Gateway worker, a Next.js dashboard, and Neon PostgreSQL as the shared system of record.

## Architecture

- `apps/bot-worker`: always-on Node.js process on Render. Owns the Discord Gateway connection, slash-command execution, member/message events, moderation event handling, and durable job processing.
- `apps/dashboard`: Next.js app for the public site and authenticated guild dashboard. Deploy on Vercel.
- `packages/database`: Drizzle schema and Neon PostgreSQL client shared by the worker and dashboard.
- `packages/shared`: shared environment validation, schemas, and types.

Discord slash commands arrive through the Gateway `interactionCreate` event. Do not configure a Discord HTTP Interactions Endpoint URL for this bot application while using the Gateway interaction path.

## Initial capabilities

- Gateway startup and graceful shutdown
- `/ping`, `/about`, and `/server` slash commands
- Per-guild configuration and feature flags
- Neon connection and Drizzle schema foundations
- Health endpoint in the dashboard
- Deployment guides for Render and Vercel
- Explicit stubs and extension points for economy, moderation, XP, tickets, welcome/goodbye, custom commands, AI, and premium entitlements

## Quick start

Requirements: Node.js 22+, pnpm 9+, a Discord application/bot token, and a Neon PostgreSQL database.

1. Copy `.env.example` to `.env` and fill in the required values.
2. Install dependencies with `pnpm install`.
3. Apply database migrations with `pnpm db:migrate`.
4. Register slash commands with `pnpm bot:register`.
5. Start the worker with `pnpm dev:worker`.
6. Start the dashboard with `pnpm dev:dashboard`.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/DISCORD_SETUP.md](docs/DISCORD_SETUP.md), and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Important

Never commit bot tokens, Discord OAuth secrets, OpenAI keys, or Neon connection strings. Configure secrets as environment variables in Render and Vercel.

This is the first implementation foundation, not a claim that every listed product module is already feature-complete.
