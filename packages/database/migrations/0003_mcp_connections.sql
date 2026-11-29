CREATE TABLE IF NOT EXISTS mcp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  label text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  toolsets jsonb NOT NULL DEFAULT '[]'::jsonb,
  read_only boolean NOT NULL DEFAULT true,
  allow_destructive boolean NOT NULL DEFAULT false,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS mcp_connections_guild_created_idx ON mcp_connections (guild_id, created_at DESC);
