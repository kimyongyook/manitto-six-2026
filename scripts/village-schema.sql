BEGIN;

CREATE TABLE IF NOT EXISTS manitto_village_presence (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  x integer NOT NULL CHECK (x BETWEEN 0 AND 23),
  y integer NOT NULL CHECK (y BETWEEN 0 AND 15),
  direction text NOT NULL DEFAULT 'down' CHECK (direction IN ('up', 'down', 'left', 'right')),
  emote text CHECK (emote IN ('wave', 'heart')),
  emote_at timestamptz,
  last_seen timestamptz NOT NULL,
  chat_sent_at timestamptz[] NOT NULL DEFAULT '{}',
  post_last_at timestamptz,
  controller_epoch bigint NOT NULL DEFAULT 0 CHECK (controller_epoch >= 0),
  controller_seq bigint NOT NULL DEFAULT 0 CHECK (controller_seq >= 0),
  controller_seen_at timestamptz,
  controller_claimed_at timestamptz,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name),
  CHECK (cardinality(chat_sent_at) <= 60),
  CHECK ((emote IS NULL AND emote_at IS NULL) OR (emote IS NOT NULL AND emote_at IS NOT NULL))
);

-- Additive migration for existing villages; retain all positions and activity.
ALTER TABLE manitto_village_presence
  ADD COLUMN IF NOT EXISTS controller_epoch bigint NOT NULL DEFAULT 0 CHECK (controller_epoch >= 0),
  ADD COLUMN IF NOT EXISTS controller_seq bigint NOT NULL DEFAULT 0 CHECK (controller_seq >= 0),
  ADD COLUMN IF NOT EXISTS controller_seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS controller_claimed_at timestamptz;

CREATE TABLE IF NOT EXISTS manitto_village_messages (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
CREATE INDEX IF NOT EXISTS manitto_village_messages_recent
  ON manitto_village_messages (event_id, created_at DESC);

CREATE TABLE IF NOT EXISTS manitto_village_posts (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('notice', 'ideas', 'tea')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 40),
  body text NOT NULL CHECK (char_length(body) <= 500),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
CREATE INDEX IF NOT EXISTS manitto_village_posts_board ON manitto_village_posts (event_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS manitto_village_posts_owner ON manitto_village_posts (event_id, name);

-- Expand the existing check without replacing or backfilling any posted text.
ALTER TABLE manitto_village_posts
  DROP CONSTRAINT IF EXISTS manitto_village_posts_kind_check,
  ADD CONSTRAINT manitto_village_posts_kind_check CHECK (kind IN ('notice', 'ideas', 'tea'));

-- Immutable reward history: deliberately no post FK or cascading post deletion.
-- Only new notice/tea posts receive entries; old posts are never backfilled.
CREATE TABLE IF NOT EXISTS manitto_adventure_post_rewards (
  event_id text NOT NULL,
  name text NOT NULL,
  post_id uuid PRIMARY KEY,
  day date NOT NULL,
  created_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
CREATE INDEX IF NOT EXISTS manitto_adventure_post_rewards_daily
  ON manitto_adventure_post_rewards (event_id, name, day);

CREATE TABLE IF NOT EXISTS manitto_village_stars (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  star_id text NOT NULL CHECK (star_id IN ('north', 'west', 'east')),
  day date NOT NULL,
  collected_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id, name, day, star_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

COMMIT;
