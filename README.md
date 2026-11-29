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
- Private support-ticket channel creation, close controls and a shared ticket record in Neon.
- Remote MCP server for external AI agents, using the same Discord Gateway client as the bot.
- Per-guild MCP credentials with read-only or admin profiles, optional destructive-operation permission, expiry, revocation, per-connection request limits and audit records.
- MCP administration tools for server discovery, messages, moderation, members, channels, permission overwrites, roles, forums, invites, scheduled events, webhooks, polls and 1964 ticket workflows.

The dashboard includes a custom prefix-command builder and module switches. This is an active platform foundation, not a claim that every possible Discord feature or slash-command builder is complete. Some features still require privileged Gateway intents, additional live resource pickers, ticket transcripts, expanded tests, and further module work. See the roadmap.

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
        ▲              ▲
        │              │
   MCP / Streamable HTTP
        │
External AI clients (per-server bearer credentials)
```

The browser never receives the Discord bot token or Neon connection string. All dashboard and MCP operations are server-side and scoped to one guild. The worker uses a single Discord Gateway client for the original bot and MCP tools. MCP bearer credentials are generated per server, hashed in Neon, shown once, expire after 90 days and can be revoked independently. Irreversible actions require a separate connection-level permission; successful MCP writes are added to the 1964 audit log. Discord bot permissions and role hierarchy still apply.

## Remote AI access (MCP)

The dashboard's **AI / MCP access** tab creates individual remote connections for compatible MCP clients. The Streamable HTTP endpoint is:

```text
https://one964-bot-worker-b1t0.onrender.com/mcp
```

The endpoint is served by the existing Render worker and shares its Discord.js Gateway client. It does not create a second bot login or expose `DISCORD_TOKEN`.

Each connection is tied to one guild and has its own bearer credential. Only the SHA-256 hash is stored in Neon; the raw credential is shown once at creation. Credentials expire after 90 days and can be revoked from the dashboard. The server limits each connection to 120 HTTP requests per minute and writes successful remote mutations to the 1964 audit log.

- **Read-only:** lists only read-annotated tools.
- **Admin:** exposes supported administrative tools such as message, channel, role, permission, moderation and ticket operations.
- **Allow irreversible actions:** separate opt-in for tools marked destructive by the upstream tool definitions. It is disabled by default.

The bundled tool modules are adapted from [PaSympa/discord-mcp](https://github.com/PaSympa/discord-mcp), an MIT-licensed discord.js MCP project. The upstream license is retained at `apps/bot-worker/UPSTREAM_DISCORD_MCP_LICENSE`. 1964 adds per-guild Neon-backed credentials, request scope enforcement, audit events and ticket tools that use the existing 1964 ticket records.

A compatible client config generally needs the URL and an `Authorization: Bearer ...` header. The dashboard generates a ready-to-copy example. Client configuration formats vary; use a client that supports remote Streamable HTTP MCP and custom headers. Never paste a connection token into a public repository or shared conversation. Revoke it immediately if it is exposed.

## Community automation

The dashboard exposes the following server-scoped builders:

- **Tickets:** create departments with separate Discord parent categories, support roles, emojis and opening instructions; publish a multi-button panel; manage open tickets.
- **Self-service roles:** publish up to 25 role buttons per panel. Pressing a button toggles the role. Roles with dangerous staff permissions are rejected.
- **Onboarding:** configure welcome/goodbye message templates and up to 20 join auto-roles.
- **Customer replies:** create exact, contains or starts-with trigger rules, template placeholders and per-member cooldowns.
- **Member and staff commands:** `/help`, `/support`, `/report`, `/suggest`, `/rules`, `/userinfo`, `/avatar`, `/rank`, `/clear`, `/slowmode`, `/lock`, `/unlock`, and `/announce`, alongside the basic status/configuration commands.

Template placeholders: `{user}`, `{mention}`, `{server}`, `{memberCount}`, and (for message-triggered replies) `{channel}`.

Automatic keyword replies are rule-based templates, not generative AI conversations. A true AI support agent still needs an AI provider, privacy policy, usage limits and a separate reply-generation workflow.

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
