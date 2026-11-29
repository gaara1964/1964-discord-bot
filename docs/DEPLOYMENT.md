# Deployment guide

The current target is a **$0/month hobby/testing setup** using Render Free, Vercel Hobby, Neon Free and UptimeRobot Free. Free-tier limits apply and there is no production SLA. Do not use this as a commercial production deployment without reviewing each provider's terms and the operational limits.

## Neon

The dedicated Neon project `1964-discord-bot` is in the connected `1964dev` organization, region `aws-ap-southeast-1` (Singapore). The Free plan has finite compute and storage allowances; compute can scale to zero while idle, so the first request may be slower.

The schema was applied to the project's `discord1964` database. Set the pooled Postgres connection string as `DATABASE_URL` in Vercel and Render, and keep it secret. For local development:

```bash
pnpm install
pnpm db:migrate
```

## Render Discord process

The Discord Gateway process runs as a Free Web Service because Render Free does not offer Background Workers.

- Service: `1964-bot-worker-b1t0`
- URL: `https://one964-bot-worker-b1t0.onrender.com`
- Plan: Free
- Region: Singapore
- Build: `pnpm install --no-frozen-lockfile`
- Start: `pnpm --filter @1964/bot-worker start`
- Health path: `/healthz`
- MCP path: `/mcp` (remote Streamable HTTP; bearer credentials are looked up in Neon)
- Environment: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DATABASE_URL`
- Optional privileged-intent flags: `ENABLE_GUILD_MEMBERS_INTENT`, `ENABLE_MESSAGE_CONTENT_INTENT`
- Optional owner AI: `BOT_OWNER_IDS` (comma-separated Discord user IDs), `AI_API_KEY` (or `OPENAI_API_KEY`), `AI_BASE_URL`, `AI_MODEL`, `AI_AGENT_PREFIX`

Community automation dependencies:
- Enable **Server Members Intent** in Discord Developer Portal and set `ENABLE_GUILD_MEMBERS_INTENT=true` in Render for join/leave events, join auto-roles, the Unverified-to-Member verification workflow and full member listing.
- Enable **Message Content Intent** in Discord Developer Portal and set `ENABLE_MESSAGE_CONTENT_INTENT=true` in Render for keyword auto-replies, custom prefix commands, advanced AutoMod/trap-channel checks and member/owner AI message entry points.
- Keep these flags false until the corresponding privileged intents have been enabled in Discord Developer Portal; otherwise Discord may close the Gateway connection.
- Optional AI configuration: set `BOT_OWNER_IDS` to a comma-separated allow-list of Discord user IDs. Set `AI_API_KEY`, `AI_BASE_URL` and `AI_MODEL` for OpenAI-compatible chat completions. The source project defaults are NVIDIA NIM (`https://integrate.api.nvidia.com/v1`, model `minimaxai/minimax-m3`); provider availability, quotas and pricing may change. A local OpenAI-compatible endpoint can be used instead. Set `AI_AGENT_PREFIX` to change the owner's default `!` prefix. Without an API key or owner allow-list the AI assistant stays inactive and non-AI bot features continue to run.
- Optional MCP Host allow-list: `DISCORD_MCP_HTTP_ALLOWED_HOSTS` (comma-separated hostnames; Render's external hostname is allowed by default)
- Optional MCP Origin allow-list: `DISCORD_MCP_HTTP_ALLOWED_ORIGINS` (comma-separated full origins for remote web-based MCP clients; localhost desktop clients are allowed by default)

The same Node process serves the health route, remote MCP endpoint and Discord Gateway connection. MCP uses the same gateway client as the bot; do not add a second bot process or configure Discord's HTTP Interactions Endpoint. No static MCP server token or extra paid service is required.

Render Free web services spin down after 15 minutes without qualifying incoming traffic. Create a free HTTP monitor in UptimeRobot targeting:

`https://one964-bot-worker-b1t0.onrender.com/healthz`

Use its five-minute Free check interval. This is a keep-alive workaround, not a production uptime guarantee. Render includes 750 free instance-hours per workspace per month; a continuously active instance can use almost all of that allowance in a 31-day month.

## Vercel dashboard

- Project: `1964-discord-bot`
- Root directory: `apps/dashboard`
- Framework: Next.js
- Node: 22.x
- Domain: `https://1964-discord-bot.vercel.app`
- Required environment variables: `DATABASE_URL`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, `APP_URL`, `SESSION_SECRET`

The project is configured to use Discord OAuth rather than Vercel team SSO so server administrators can log in without being Vercel team members. Add the exact callback URL in Discord Developer Portal OAuth2 Redirects. OAuth will return a configuration error until `DISCORD_CLIENT_SECRET` is added to Vercel.

Vercel Hobby is for personal, non-commercial use. Keep this as a development/testing dashboard unless the intended use and plan meet Vercel's terms.

## Bot permission setup

Re-authorize 1964 in the Discord server with the focused bot permissions required for enabled modules. Avoid Administrator unless intentionally granting broad access. Configure privileged intents only when you need message content or member join/leave event functionality; then set the matching Render flags and redeploy.

## Verification checklist

- Render deploy is live and logs contain `[ready] logged in as ...`.
- `https://one964-bot-worker-b1t0.onrender.com/healthz` reports `status: "ok"` and `discordReady: true`.
- The worker logs contain `[commands] registered ... global commands`.
- Vercel production build succeeds.
- Discord OAuth callback works after Client Secret and redirect URL are configured.
- Only manageable guilds with the bot installed are displayed.
- Each queued admin action is checked by the worker against current Discord permissions and role hierarchy.
- Confirm secrets never appear in GitHub or browser bundles.
