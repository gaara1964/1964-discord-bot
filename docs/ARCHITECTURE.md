# 1964 architecture

## Deployments

| Component | Platform | Responsibility |
| --- | --- | --- |
| Dashboard | Vercel | Next.js UI, future OAuth/session endpoints, settings and analytics APIs |
| Discord worker | Render Background Worker | Persistent Gateway, interactions, events, commands and durable jobs |
| Database | Neon PostgreSQL | Shared source of truth |
| Source | GitHub | Monorepo |

## Gateway ownership

The Render worker owns the Discord Gateway WebSocket. Slash commands arrive through discord.js `interactionCreate`. Do not configure an HTTP Interactions Endpoint URL in the Discord Developer Portal for this bot while using Gateway interactions.

The worker requests only the intents configured in the environment. `GuildMembers` and `MessageContent` are privileged and disabled by default. Enable each in the Developer Portal and in the Render environment only when the relevant features are required.

## Data isolation

All guild-owned tables carry a Discord guild ID. Economy accounts are unique by `(guild_id, user_id)`, isolating balances between servers. Every dashboard API must independently verify the current Discord user's Manage Server permission for the requested guild; a client-supplied guild ID is not authorization.

## Durable jobs

The `jobs` table provides claim leases using `FOR UPDATE SKIP LOCKED`. Jobs are leased, retried with bounded exponential backoff, and moved to a dead state after the maximum attempts. External handlers must be idempotent because a worker may fail after an external side effect but before acknowledging the job.

## Current scope

This foundation includes Gateway login, basic commands, feature switches, optional XP and blocked-term AutoMod hooks, join/leave notifications, shared DB schema and a dashboard shell. Full moderation workflows, economy commands, tickets, AI, authenticated dashboard flows, billing and premium controls are follow-on phases.
