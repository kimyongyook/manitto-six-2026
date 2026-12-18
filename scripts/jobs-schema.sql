BEGIN;

-- Additive only: completed rows retain one-payment history independently of
-- request UUID retries. Existing wallets, inventories and pranks are unchanged.
CREATE TABLE IF NOT EXISTS manitto_jobs_runs (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('care', 'cabbage', 'carrot', 'wood')),
  sequence integer[] NOT NULL CHECK (array_length(sequence, 1) BETWEEN 3 AND 6 AND 0 <= ALL(sequence) AND 8 >= ALL(sequence)),
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= array_length(sequence, 1)),
  status text NOT NULL CHECK (status IN ('active', 'completed', 'cancelled')),
  start_x integer NOT NULL CHECK (start_x BETWEEN 0 AND 23),
  start_y integer NOT NULL CHECK (start_y BETWEEN 0 AND 15),
  created_at timestamptz NOT NULL,
  ready_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK (expires_at = created_at + INTERVAL '5 minutes'),
  CHECK ((kind = 'care' AND sequence = ARRAY[0,1,2]) OR (kind <> 'care' AND array_length(sequence, 1) = 6)),
  CHECK ((status = 'active' AND progress < array_length(sequence, 1)) OR status = 'cancelled' OR (status = 'completed' AND progress = array_length(sequence, 1))),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
CREATE UNIQUE INDEX IF NOT EXISTS manitto_jobs_one_active ON manitto_jobs_runs(event_id, name) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS manitto_jobs_owner ON manitto_jobs_runs(event_id, name, created_at DESC);

CREATE TABLE IF NOT EXISTS manitto_jobs_requests (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('start', 'step', 'cancel', 'clean')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name, request_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

COMMIT;
