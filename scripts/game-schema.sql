BEGIN;

CREATE TABLE IF NOT EXISTS manitto_events (
  id text PRIMARY KEY CHECK (id = 'manitto-2026'),
  reveal_at timestamptz NOT NULL DEFAULT '2026-12-16 16:00:00+09',
  drawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (reveal_at = '2026-12-16 16:00:00+09'::timestamptz)
);

CREATE TABLE IF NOT EXISTS manitto_participants (
  event_id text NOT NULL DEFAULT 'manitto-2026' REFERENCES manitto_events(id),
  name text NOT NULL CHECK (name IN ('가람', '나래', '다온', '라온', '마루', '바다')),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  joined_at timestamptz,
  PRIMARY KEY (event_id, name),
  UNIQUE (event_id, email)
);

CREATE TABLE IF NOT EXISTS manitto_assignments (
  event_id text NOT NULL DEFAULT 'manitto-2026' REFERENCES manitto_events(id),
  giver_name text NOT NULL,
  recipient_name text NOT NULL,
  PRIMARY KEY (event_id, giver_name),
  UNIQUE (event_id, recipient_name),
  CHECK (giver_name <> recipient_name),
  FOREIGN KEY (event_id, giver_name) REFERENCES manitto_participants(event_id, name),
  FOREIGN KEY (event_id, recipient_name) REFERENCES manitto_participants(event_id, name)
);

INSERT INTO manitto_events (id) VALUES ('manitto-2026') ON CONFLICT (id) DO NOTHING;

-- Participant emails are seeded separately from server-only configuration.
-- Never update that roster or expose assignments through a browser database SDK.
COMMIT;
