BEGIN;

CREATE TABLE IF NOT EXISTS manitto_jam_rooms (
  event_id text PRIMARY KEY REFERENCES manitto_events(id),
  song_id text NOT NULL DEFAULT 'winter-stage' CHECK (song_id IN ('winter-stage', 'far-away-jam')),
  epoch_at timestamptz NOT NULL DEFAULT '2026-01-01T00:00:00Z',
  song_revision integer NOT NULL DEFAULT 0 CHECK (song_revision >= 0)
);
-- Preserve the old global grid for existing performances until a song changes.
INSERT INTO manitto_jam_rooms (event_id) SELECT id FROM manitto_events ON CONFLICT (event_id) DO NOTHING;

-- Additive room state only: no inventory, balances, assignments or village
-- positions are changed. Selling an owned instrument atomically ends its part.
CREATE TABLE IF NOT EXISTS manitto_jam_members (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  instrument_id uuid NOT NULL,
  playing boolean NOT NULL DEFAULT false,
  starts_at timestamptz,
  last_seen timestamptz NOT NULL,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name),
  FOREIGN KEY (event_id, name, instrument_id) REFERENCES manitto_progression_instruments(event_id, name, id) ON DELETE CASCADE,
  CHECK (playing = (starts_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS manitto_jam_limits (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  action_times timestamptz[] NOT NULL DEFAULT '{}',
  heartbeat_at timestamptz,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name),
  CHECK (cardinality(action_times) <= 30)
);

CREATE TABLE IF NOT EXISTS manitto_jam_requests (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('enter', 'leave', 'play', 'stop', 'select-instrument', 'select-song')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name, request_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
ALTER TABLE manitto_jam_requests
  DROP CONSTRAINT IF EXISTS manitto_jam_requests_action_check,
  ADD CONSTRAINT manitto_jam_requests_action_check CHECK (action IN ('enter', 'leave', 'play', 'stop', 'select-instrument', 'select-song'));

COMMIT;
