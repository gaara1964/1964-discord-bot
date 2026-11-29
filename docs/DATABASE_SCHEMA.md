# Database schema

Neon project: `1964-discord-bot`.

| Table | Purpose | Scope |
| --- | --- | --- |
| guild_settings | Feature switches and channel configuration | guild_id |
| member_xp | XP and level state | guild_id + user_id |
| economy_accounts | Wallet and bank | guild_id + user_id |
| economy_transactions | Economy ledger | guild_id + user_id |
| moderation_cases | Moderation action history | guild_id |
| tickets | Support ticket lifecycle | guild_id |
| custom_commands | Custom command responses | guild_id + name |
| ai_conversations | Conversation state | guild_id + user_id |
| premium_entitlements | Plan and entitlement state | guild_id |
| audit_logs | Administrative event history | guild_id |
| jobs | Leased background jobs | queue |

All feature queries must be scoped to the current guild. Verify user permissions server-side before a dashboard mutation. Economy changes must run as a transaction and write an accompanying ledger row. External credits/payments require idempotency keys before activation.
