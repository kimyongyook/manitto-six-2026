BEGIN;

-- Additive: no existing accounts, pairings, albums, wallets or inventory change.
CREATE TABLE IF NOT EXISTS manitto_daily_quest_days (
  event_id text NOT NULL REFERENCES manitto_events(id),
  day date NOT NULL,
  available_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id, day),
  CHECK (day >= DATE '2026-11-11' AND day < DATE '2026-12-16'),
  CHECK (EXTRACT(ISODOW FROM day) BETWEEN 1 AND 5),
  CHECK ((available_at AT TIME ZONE 'Asia/Seoul')::date = day),
  CHECK ((available_at AT TIME ZONE 'Asia/Seoul')::time BETWEEN TIME '07:00:00' AND TIME '08:30:00')
);

CREATE TABLE IF NOT EXISTS manitto_daily_quests (
  id uuid PRIMARY KEY,
  event_id text NOT NULL,
  day date NOT NULL,
  name text NOT NULL,
  mission_id text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 1000),
  category text NOT NULL CHECK (char_length(category) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at timestamptz,
  FOREIGN KEY (event_id, day) REFERENCES manitto_daily_quest_days(event_id, day),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name),
  UNIQUE (event_id, day, name),
  -- Once used, a mission cannot be assigned to anyone else on any later day.
  UNIQUE (event_id, mission_id)
);

CREATE TABLE IF NOT EXISTS manitto_daily_quest_notifications (
  id uuid PRIMARY KEY,
  quest_id uuid NOT NULL UNIQUE REFERENCES manitto_daily_quests(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempted_at timestamptz,
  finished_at timestamptz,
  CHECK ((status = 'pending') = (attempted_at IS NULL)),
  CHECK ((status IN ('sent', 'failed')) = (finished_at IS NOT NULL))
);

COMMIT;
