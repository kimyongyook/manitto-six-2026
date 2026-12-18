BEGIN;

CREATE TABLE IF NOT EXISTS manitto_memories (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  giver_name text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80 AND title = btrim(title)),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1200),
  happened_on date NOT NULL,
  photo_pathname text UNIQUE,
  photo_content_type text,
  photo_size integer,
  photo_width integer,
  photo_height integer,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (event_id, giver_name) REFERENCES manitto_assignments(event_id, giver_name),
  CHECK (
    (photo_pathname IS NULL AND photo_content_type IS NULL AND photo_size IS NULL AND photo_width IS NULL AND photo_height IS NULL)
    OR
    (photo_pathname IS NOT NULL AND photo_pathname ~ '^manitto-2026/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$'
      AND photo_content_type IS NOT NULL AND photo_content_type = 'image/webp'
      AND photo_size IS NOT NULL AND photo_size BETWEEN 1 AND 1048576
      AND photo_width IS NOT NULL AND photo_width BETWEEN 1 AND 1600
      AND photo_height IS NOT NULL AND photo_height BETWEEN 1 AND 1600)
  ),
  CHECK (updated_at >= created_at)
);

CREATE INDEX IF NOT EXISTS manitto_memories_owner_order
  ON manitto_memories (event_id, giver_name, happened_on DESC, created_at DESC);

COMMIT;
