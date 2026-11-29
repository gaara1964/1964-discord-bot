# Product roadmap

A feature is complete only when its UI/API/worker path, tenant isolation, Discord permissions, audit behavior and failure paths are tested.

## Phase 1 — Foundation
- [x] Monorepo and Render/Vercel/Neon deployment split
- [x] Persistent Discord Gateway worker and health endpoint
- [x] Database schema and initial migration
- [x] Durable leased job processor
- [x] Basic global slash commands and feature flags

## Phase 2 — Admin control plane foundations
- [x] Discord OAuth2 entry and callback foundation
- [x] Encrypted HttpOnly sessions and OAuth state validation
- [x] Signed-in user profile and manageable guild directory
- [x] Guild-scoped settings APIs
- [x] Dashboard overview and feature switches
- [x] Moderation action form, moderation-case viewer and worker execution
- [x] Server tools: create/delete/edit channels, create/edit roles, assign/remove roles, rename guild
- [x] Welcome/goodbye/log channel settings
- [x] Basic blocked-term AutoMod and XP hooks
- [x] Ticket settings, panel publishing, private channel creation and close button
- [x] Ticket departments with independent Discord categories, support roles and multi-button routing
- [x] Self-service role panels with safe add/remove buttons and per-panel guild scoping
- [x] Configurable join auto-roles and welcome/goodbye templates
- [x] Keyword-triggered automatic customer support replies with match types and cooldowns
- [x] Member support and staff slash commands (help, support, report, suggest, rules, info, rank, purge, lock/unlock, slowmode, announce)
- [x] MCP community tools for ticket categories, role panels, join roles, auto replies and support messaging
- [x] Custom command create/enable/disable/delete
- [x] Audit log API and viewer
- [x] Remote MCP endpoint based on MIT-licensed discord.js MCP modules
- [x] Guild-scoped, hashed MCP credentials with read/admin scopes, expiry and revocation
- [x] MCP tools for existing Discord operations and 1964 ticket records
- [x] MCP audit logging and per-connection request limits
- [x] Discord OAuth sign-in verified in the dashboard
- [ ] Add tests and verify end-to-end action authorization and role hierarchy
- [ ] Add channel, role and member pickers using live Discord guild resources
- [ ] Add moderation purge/bulk actions, bot-permission diagnostics and confirmation dialogs
- [x] Add ticket transcript persistence, claim/status/close controls, participant management, rename and AI-assisted summary/reply drafts (staff notes and reopen flow remain future work)
- [ ] Add custom-command response editing, visual slash-command builder and response variables
- [ ] Add a generative AI support agent with provider configuration, staff handoff, consent and usage budgets
- [ ] Add member/role/channel live pickers and searchable pagination in the dashboard
- [ ] Extend rate limits across dashboard APIs and add broader abuse controls
- [ ] Expand audit coverage to all Discord-side events and settings writes
- [ ] Add MCP connection-specific fine-grained tool selection and admin approval UX

## Manager bot feature port
- [x] Port server bootstrap, role verification, ticket department setup and modal intake
- [x] Port ticket claim/waiting/resolved/close lifecycle and transcript persistence to Neon
- [x] Port self-role menu builder with protected-role and role-hierarchy checks
- [x] Port giveaway entry buttons, scheduled winner selection and reroll
- [x] Port order records, status updates and Verified Customer role assignment
- [x] Port warning, timeout, purge, channel trap, anti-invite, mass-mention and message-burst moderation
- [x] Port welcome banners/templates and server metadata backup export
- [x] Add optional OpenAI-compatible ticket drafting, knowledge-channel Q&A and owner-only MCP tool agent
- [ ] Run CI/typecheck and test every component workflow against a real Discord test server before enabling production intents
- [ ] Add staff notes and ticket reopen controls
- [ ] Add richer order/customer dashboard screens and giveaway management UI

## Phase 3 — Complete bot modules
- [ ] XP levels, leaderboards, rewards and per-server cooldowns
- [ ] Economy commands, atomic ledger transactions and idempotency
- [ ] Rich AutoMod rules, exclusions, escalation and per-channel policy
- [ ] Welcome/goodbye templates, embeds, role assignment and onboarding
- [ ] Staff support workflows, ticket transcripts and retention controls
- [ ] Scheduled announcements and other server automation

## Phase 4 — AI, owner operations and commercial readiness
- [ ] Provider-independent OpenAI adapter with timeouts, quotas and usage budgets
- [ ] Conversation retention and moderation controls
- [ ] Owner-level operations and usage analytics
- [ ] Subscription checkout, verified payment webhooks and premium entitlements
- [ ] Production hosting, alerting, backups, rate limits, security review and service-level monitoring

## Cost constraint

The current deployment uses free hobby tiers only. These tiers have resource limits and no production uptime guarantee. Vercel Hobby is intended for personal, non-commercial use; commercial launch requires a compliant hosting and billing review.
