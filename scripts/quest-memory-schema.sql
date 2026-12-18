BEGIN;

-- Additive linkage only: preserve existing memories, quest snapshots and completion.
ALTER TABLE manitto_memories
  ADD COLUMN IF NOT EXISTS source_quest_id uuid,
  ADD COLUMN IF NOT EXISTS quest_title text,
  ADD COLUMN IF NOT EXISTS quest_day date,
  ADD COLUMN IF NOT EXISTS quest_goal text;

CREATE UNIQUE INDEX IF NOT EXISTS manitto_daily_quests_memory_identity
  ON manitto_daily_quests (id, event_id, name, day);
CREATE UNIQUE INDEX IF NOT EXISTS manitto_memories_one_per_quest
  ON manitto_memories (source_quest_id) WHERE source_quest_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'manitto_memories_quest_snapshot' AND conrelid = 'manitto_memories'::regclass) THEN
    ALTER TABLE manitto_memories ADD CONSTRAINT manitto_memories_quest_snapshot CHECK (
      (source_quest_id IS NULL AND quest_title IS NULL AND quest_day IS NULL AND quest_goal IS NULL)
      OR
      (source_quest_id IS NOT NULL AND quest_title IS NOT NULL AND char_length(quest_title) BETWEEN 1 AND 100
        AND quest_day IS NOT NULL AND happened_on >= quest_day
        AND quest_goal IS NOT NULL AND char_length(quest_goal) BETWEEN 1 AND 500)
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'manitto_memories_quest_owner' AND conrelid = 'manitto_memories'::regclass) THEN
    ALTER TABLE manitto_memories ADD CONSTRAINT manitto_memories_quest_owner
      FOREIGN KEY (source_quest_id, event_id, giver_name, quest_day)
      REFERENCES manitto_daily_quests (id, event_id, name, day);
  END IF;
END $$;

COMMIT;
