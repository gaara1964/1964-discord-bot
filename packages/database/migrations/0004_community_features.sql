CREATE TABLE IF NOT EXISTS ticket_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  name text NOT NULL,
  category_channel_id text,
  support_role_id text,
  description text NOT NULL DEFAULT '',
  emoji text NOT NULL DEFAULT '🎫',
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ticket_categories_guild_name_unique ON ticket_categories (guild_id, name);
CREATE INDEX IF NOT EXISTS ticket_categories_guild_enabled_idx ON ticket_categories (guild_id, enabled);

CREATE TABLE IF NOT EXISTS role_panels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  message_id text UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT 'Choose the roles you want.',
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS role_panels_guild_created_idx ON role_panels (guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS auto_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  trigger text NOT NULL,
  match_type text NOT NULL DEFAULT 'contains',
  response text NOT NULL,
  cooldown_seconds integer NOT NULL DEFAULT 30,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auto_responses_match_type_check CHECK (match_type IN ('exact','contains','starts_with'))
);
CREATE INDEX IF NOT EXISTS auto_responses_guild_enabled_idx ON auto_responses (guild_id, enabled);

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS category_id uuid;
