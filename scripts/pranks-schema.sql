BEGIN;

-- A separate short-lived mutation lock keeps playful effects independent of raids.
CREATE TABLE IF NOT EXISTS manitto_pranks_world (
  event_id text PRIMARY KEY REFERENCES manitto_events(id)
);
INSERT INTO manitto_pranks_world (event_id) VALUES ('manitto-2026') ON CONFLICT (event_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS manitto_pranks_cooldowns (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  poop_at timestamptz,
  bonk_at timestamptz,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

CREATE TABLE IF NOT EXISTS manitto_pranks_poops (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  x integer NOT NULL CHECK (x BETWEEN 0 AND 23),
  y integer NOT NULL CHECK (y BETWEEN 0 AND 15),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (expires_at = created_at + INTERVAL '24 hours'),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
CREATE INDEX IF NOT EXISTS manitto_pranks_poops_active ON manitto_pranks_poops(event_id, expires_at, name);

CREATE TABLE IF NOT EXISTS manitto_pranks_bonks (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  actor text NOT NULL,
  target text NOT NULL,
  x integer NOT NULL CHECK (x BETWEEN 0 AND 23),
  y integer NOT NULL CHECK (y BETWEEN 0 AND 15),
  created_at timestamptz NOT NULL,
  CHECK (actor <> target),
  FOREIGN KEY (event_id, actor) REFERENCES manitto_participants(event_id, name),
  FOREIGN KEY (event_id, target) REFERENCES manitto_participants(event_id, name)
);
CREATE INDEX IF NOT EXISTS manitto_pranks_bonks_recent ON manitto_pranks_bonks(event_id, created_at DESC);

CREATE TABLE IF NOT EXISTS manitto_pranks_requests (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('poop', 'bonk')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name, request_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

COMMIT;
