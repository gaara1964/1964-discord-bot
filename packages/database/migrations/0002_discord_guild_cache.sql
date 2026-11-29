CREATE TABLE IF NOT EXISTS discord_guild_cache (
  user_id text PRIMARY KEY,
  guilds jsonb NOT NULL DEFAULT '[]'::jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  retry_after timestamptz
);
