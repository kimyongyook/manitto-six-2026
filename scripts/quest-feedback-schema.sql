BEGIN;

-- Additive only. The composite foreign key binds feedback to its exact owner.
CREATE UNIQUE INDEX IF NOT EXISTS manitto_daily_quests_memory_identity
  ON manitto_daily_quests (id, event_id, name, day);

CREATE TABLE IF NOT EXISTS manitto_daily_quest_feedback (
  quest_id uuid PRIMARY KEY,
  event_id text NOT NULL,
  day date NOT NULL,
  name text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'okay', 'hard')),
  reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
  comment text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 300),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quest_id, event_id, name, day) REFERENCES manitto_daily_quests (id, event_id, name, day),
  CHECK (array_ndims(reasons) IS NULL OR array_ndims(reasons) = 1),
  CHECK (cardinality(reasons) <= 5 AND array_position(reasons, NULL) IS NULL),
  CHECK (reasons <@ ARRAY['unclear', 'time', 'cost', 'social', 'boring']::text[]),
  CHECK (cardinality(array_positions(reasons, 'unclear')) <= 1
    AND cardinality(array_positions(reasons, 'time')) <= 1
    AND cardinality(array_positions(reasons, 'cost')) <= 1
    AND cardinality(array_positions(reasons, 'social')) <= 1
    AND cardinality(array_positions(reasons, 'boring')) <= 1)
);

COMMIT;
