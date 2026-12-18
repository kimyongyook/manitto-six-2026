BEGIN;

-- Additive only; every player keeps a separate board. No existing inventory,
-- mission, wallet, or avatar state is reset or seeded by this migration.
CREATE TABLE IF NOT EXISTS manitto_merge_boards (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  board integer[] NOT NULL DEFAULT ARRAY[1,1,2,2,0,0,0,0,0,0,0,0,0,0,0,0],
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  merges integer NOT NULL DEFAULT 0 CHECK (merges >= 0),
  deliveries integer NOT NULL DEFAULT 0 CHECK (deliveries >= 0),
  best_level integer NOT NULL DEFAULT 2 CHECK (best_level BETWEEN 2 AND 10),
  ready_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name),
  CHECK (array_ndims(board) = 1 AND array_lower(board, 1) = 1 AND array_length(board, 1) = 16 AND array_position(board, NULL) IS NULL AND 0 <= ALL(board) AND 10 >= ALL(board))
);

-- Empty arrays make array_length/array_ndims return NULL, which a CHECK alone
-- accepts. Cardinality returns 0 instead. Also harden already-created tables.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'manitto_merge_boards'::regclass
      AND conname = 'manitto_merge_boards_cardinality_check'
  ) THEN
    ALTER TABLE manitto_merge_boards
      ADD CONSTRAINT manitto_merge_boards_cardinality_check CHECK (cardinality(board) = 16);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS manitto_merge_requests (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('spawn', 'move', 'deliver', 'discard')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name, request_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

COMMIT;
