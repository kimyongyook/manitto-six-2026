BEGIN;

-- Only add nullable snapshots. Old active runs, payment receipts and player
-- state retain their original 5-coin / 700-ms contract without any backfill.
ALTER TABLE manitto_jobs_runs ADD COLUMN IF NOT EXISTS care_activity text;
ALTER TABLE manitto_jobs_runs ADD COLUMN IF NOT EXISTS care_reward integer;
ALTER TABLE manitto_jobs_runs ADD COLUMN IF NOT EXISTS care_step_ms integer;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'manitto_jobs_care_snapshot' AND conrelid = 'manitto_jobs_runs'::regclass) THEN
    ALTER TABLE manitto_jobs_runs ADD CONSTRAINT manitto_jobs_care_snapshot CHECK (
      (care_activity IS NULL AND care_reward IS NULL AND care_step_ms IS NULL)
      OR (
        kind = 'care'
        AND care_activity IS NOT NULL AND care_reward IS NOT NULL AND care_step_ms IS NOT NULL
        AND care_activity IN (
          'pet', 'praise', 'cuddle', 'massage', 'water', 'meal', 'treat', 'puzzle-feed',
          'brush', 'bath', 'paws', 'teeth', 'walk', 'sniff', 'fetch', 'tug',
          'potty', 'bedding', 'bowls', 'toys', 'body-check', 'ears-eyes', 'nail-care', 'vet-visit',
          'sit', 'recall', 'carrier', 'safe-home',
          'paw', 'foot', 'roll', 'spin', 'bow', 'high-five', 'wait', 'play-dead', 'ear-sniff', 'paw-sniff'
        )
        AND care_reward BETWEEN 1 AND 100
        AND care_step_ms BETWEEN 700 AND 30000
      )
    );
  END IF;
END $$;

COMMIT;
