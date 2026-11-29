ALTER TABLE tickets ADD COLUMN IF NOT EXISTS claimed_by text;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS close_reason text;

CREATE TABLE IF NOT EXISTS ticket_transcripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  transcript text NOT NULL,
  closed_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_transcripts_ticket_created_idx
  ON ticket_transcripts(ticket_id, created_at DESC);

CREATE TABLE IF NOT EXISTS giveaways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  message_id text UNIQUE,
  prize text NOT NULL,
  winner_count integer NOT NULL DEFAULT 1,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_by text NOT NULL,
  winners jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS giveaways_active_ends_idx ON giveaways(status, ends_at);

CREATE TABLE IF NOT EXISTS giveaway_entries (
  giveaway_id uuid NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(giveaway_id, user_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  user_id text NOT NULL,
  product text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  notes text NOT NULL DEFAULT '',
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_guild_user_created_idx ON orders(guild_id, user_id, created_at DESC);
