-- The original event constrained both the stored value and the default to midnight.
-- Keep every deployment on the same deadline without touching the draw or memories.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '15s';
LOCK TABLE manitto_events IN ACCESS EXCLUSIVE MODE;
DO $block$
BEGIN
  IF (SELECT count(*) FROM manitto_events) <> 1 OR NOT EXISTS (
    SELECT 1 FROM manitto_events WHERE id = 'manitto-2026'
    AND reveal_at IN ('2026-12-16 00:00:00+09', '2026-12-16 16:00:00+09')
  ) THEN
    RAISE EXCEPTION 'Unexpected event or reveal date';
  END IF;
END $block$;
ALTER TABLE manitto_events DROP CONSTRAINT manitto_events_reveal_at_check;
ALTER TABLE manitto_events ALTER COLUMN reveal_at SET DEFAULT '2026-12-16 16:00:00+09';
UPDATE manitto_events SET reveal_at = '2026-12-16 16:00:00+09'
WHERE id = 'manitto-2026' AND reveal_at = '2026-12-16 00:00:00+09';
ALTER TABLE manitto_events ADD CONSTRAINT manitto_events_reveal_at_check
  CHECK (reveal_at = '2026-12-16 16:00:00+09'::timestamptz);
COMMIT;
