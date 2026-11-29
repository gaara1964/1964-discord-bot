# 1964 architecture

## Deployments

| Component | Platform | Responsibility |
| --- | --- | --- |
| Dashboard | Vercel | Next.js UI, Discord OAuth, guild-scoped settings and actions |
| Discord process | Render Free Web Service | Persistent Gateway connection, commands, Discord events, health endpoint and durable job processing |
| Database | Neon PostgreSQL | Shared configuration, moderation cases, tickets, custom commands, audit logs and jobs |
| Source | GitHub | Monorepo and automatic deployment trigger |

The Render service uses a Free Web Service because Render does not offer a Free Background Worker. The Node process serves `/healthz` and maintains the Discord Gateway connection in the same process. A free monitor is needed to keep the Render instance from sleeping when idle; free-tier uptime is not guaranteed.

## Gateway ownership

The Render process owns the Discord Gateway WebSocket. Slash commands arrive through discord.js `interactionCreate`. Do not configure an HTTP Interactions Endpoint URL for this same app while using the Gateway path.

Standard intents are `Guilds` and `GuildMessages`. Privileged intents are disabled by default:
- `GuildMembers`: required for accurate join/leave welcome and goodbye events.
- `MessageContent`: required for prefix custom commands and message-content blocked-term AutoMod.

Enable each in Discord Developer Portal and Render environment only when needed.

## Dashboard authentication and tenant access

The dashboard uses Discord OAuth2 scopes `identify guilds`. The OAuth access and refresh tokens are sealed inside an AES-256-GCM encrypted HttpOnly cookie. The OAuth state is random, short-lived and checked on callback. Discord access tokens are refreshed server-side.

A guild is shown only when:
1. the bot is installed in that guild and the guild has been initialized in `guild_settings`; and
2. the signed-in Discord user is the owner or has Manage Server/Administrator permission.

Every dashboard API checks the session and guild access again. Client-supplied guild IDs are never authorization. Administrative jobs record the initiating user ID, and the worker independently fetches that member and checks the appropriate Discord permission immediately before executing the action. Role actions also check role hierarchy; bot permissions and bot role hierarchy are enforced by Discord and additional worker checks.

## Data isolation

Every guild-owned table carries a Discord guild ID. Economy accounts are unique by `(guild_id, user_id)`, isolating balances between servers. Settings, commands, moderation, tickets, audit logs and jobs are scoped to a guild. Do not accept a guild ID from the browser without a fresh server-side authorization check.

## Durable jobs

The `jobs` table provides atomic claims using `FOR UPDATE SKIP LOCKED` and a lease timeout. Jobs are retried with bounded exponential backoff and moved to `dead` after the maximum attempts. External handlers must be idempotent because a worker may fail after an external side effect but before acknowledging a job. The admin panel polls job status to display completion or failure.

## Implemented administration foundation

- Global slash commands: `/ping`, `/about`, `/server`, `/feature`, `/ticket-panel`.
- Feature switches and guild settings.
- Moderation actions: warn, timeout, remove timeout, kick, ban, and case history.
- Server tools: create/delete/edit channels, create/edit roles, assign/remove roles and rename guild.
- Welcome/goodbye channel configuration and log-channel configuration.
- Blocked-term AutoMod and basic XP hooks.
- Guild-specific custom prefix commands with basic safe placeholders.
- Ticket panel publishing, private ticket channels, ticket close control and ticket records.
- Audit log view for actions routed through the dashboard.

## Not yet complete

This is not yet a full parity replacement for Discord's native admin UI. Advanced permission-overwrite editor, bulk moderation/purge, member/role/channel dropdown pickers, ticket transcripts and SLA workflows, richer AutoMod rules/exemptions, economy commands and ledger workflows, XP rewards/leaderboards, AI assistant execution, analytics, owner-level management and subscription/billing remain roadmap items. A module must have tests, permission coverage, rate limits, audit coverage and deployment verification before being called production-ready.
