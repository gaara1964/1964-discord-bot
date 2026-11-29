CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id text PRIMARY KEY, prefix text NOT NULL DEFAULT '!',
  xp_enabled boolean NOT NULL DEFAULT false, economy_enabled boolean NOT NULL DEFAULT false,
  automod_enabled boolean NOT NULL DEFAULT false, tickets_enabled boolean NOT NULL DEFAULT false,
  ai_enabled boolean NOT NULL DEFAULT false, welcome_channel_id text, goodbye_channel_id text,
  log_channel_id text, settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS member_xp (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL, user_id text NOT NULL,
  xp bigint NOT NULL DEFAULT 0, level integer NOT NULL DEFAULT 0,
  last_message_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS member_xp_guild_user_unique ON member_xp (guild_id, user_id);
CREATE INDEX IF NOT EXISTS member_xp_guild_xp_idx ON member_xp (guild_id, xp);
CREATE TABLE IF NOT EXISTS economy_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL, user_id text NOT NULL,
  wallet bigint NOT NULL DEFAULT 0, bank bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS economy_accounts_guild_user_unique ON economy_accounts (guild_id, user_id);
CREATE TABLE IF NOT EXISTS economy_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL, user_id text NOT NULL,
  transaction_type text NOT NULL, amount bigint NOT NULL, balance_after bigint,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS economy_transactions_guild_user_created_idx ON economy_transactions (guild_id, user_id, created_at);
CREATE TABLE IF NOT EXISTS moderation_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL, target_user_id text NOT NULL,
  moderator_user_id text NOT NULL, action text NOT NULL, reason text, expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moderation_cases_guild_created_idx ON moderation_cases (guild_id, created_at);
CREATE TABLE IF NOT EXISTS tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL, channel_id text,
  owner_user_id text NOT NULL, status text NOT NULL DEFAULT 'open', subject text,
  created_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz
);
CREATE INDEX IF NOT EXISTS tickets_guild_status_idx ON tickets (guild_id, status);
CREATE TABLE IF NOT EXISTS custom_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL, name text NOT NULL,
  response text NOT NULL, enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS custom_commands_guild_name_unique ON custom_commands (guild_id, name);
CREATE TABLE IF NOT EXISTS ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL, user_id text NOT NULL,
  messages jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_conversations_guild_user_idx ON ai_conversations (guild_id, user_id);
CREATE TABLE IF NOT EXISTS premium_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text NOT NULL UNIQUE,
  plan text NOT NULL DEFAULT 'free', status text NOT NULL DEFAULT 'inactive',
  provider text, provider_reference text, starts_at timestamptz, expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), guild_id text, actor_user_id text,
  action text NOT NULL, target_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_guild_created_idx ON audit_logs (guild_id, created_at);
CREATE TABLE IF NOT EXISTS jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), queue text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0, max_attempts integer NOT NULL DEFAULT 8,
  available_at timestamptz NOT NULL DEFAULT now(), locked_until timestamptz, last_error text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_pending_available_idx ON jobs (status, available_at);
