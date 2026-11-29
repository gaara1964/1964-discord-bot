# Product roadmap

## Phase 1 — Platform foundation
- [x] Monorepo and deployment split
- [x] Persistent Discord Gateway worker
- [x] Basic slash commands
- [x] Per-guild feature flags
- [x] Neon schema and initial SQL migration
- [x] Leased durable-job foundation
- [x] Dashboard shell and health endpoint

## Phase 2 — Guild administration
- [ ] Discord OAuth2 login and signed sessions
- [ ] Show only guilds where the user has Manage Server and the bot is installed
- [ ] Guild settings APIs with server-side permission checks
- [ ] Welcome/goodbye channel configuration
- [ ] Audit log and moderation case viewer

## Phase 3 — Bot modules
- [ ] warn, timeout, kick, ban, purge and moderation case commands
- [ ] Configurable AutoMod rules, exemptions and escalation
- [ ] Economy commands with atomic ledger transactions and idempotency
- [ ] XP progression, levels, leaderboards and rewards
- [ ] Ticket creation, staff routing, transcripts and closing
- [ ] Custom command builder and safe response templating

## Phase 4 — AI and premium
- [ ] OpenAI adapter with timeouts, budgets, and per-guild quotas
- [ ] Conversation retention and moderation controls
- [ ] Subscription checkout, verified payment webhooks and entitlements
- [ ] Owner-level operations, analytics and premium controls

A module is not production-ready until it has tests, tenant checks, permissions, rate limits, idempotency, audit coverage and deployment verification.
