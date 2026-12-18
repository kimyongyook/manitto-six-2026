-- Run before deploying code that reads the independent mask slot.
-- Additive only: no ownership, balance, equipment or reward rows are rewritten.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE manitto_progression_equipment ADD COLUMN IF NOT EXISTS mask text;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'manitto_progression_equipment'::regclass
      AND conname = 'manitto_progression_equipment_mask_fkey'
  ) THEN
    ALTER TABLE manitto_progression_equipment
      ADD CONSTRAINT manitto_progression_equipment_mask_fkey
      FOREIGN KEY (event_id, name, mask) REFERENCES manitto_progression_cosmetics(event_id, name, cosmetic_id);
  END IF;
END $$;

COMMIT;
