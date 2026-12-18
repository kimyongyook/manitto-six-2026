BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Add Hachiware to existing boss identifiers. This migration never inserts,
-- updates or deletes player data, equipment, balances or historical rewards.
-- Existing identifiers stay valid, and the migration can be rerun safely.
ALTER TABLE manitto_adventure_requests
  DROP CONSTRAINT IF EXISTS manitto_adventure_requests_boss_id_check,
  ADD CONSTRAINT manitto_adventure_requests_boss_id_check CHECK (boss_id IN ('momonga', 'chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware'));
ALTER TABLE manitto_adventure_boss_raids
  DROP CONSTRAINT IF EXISTS manitto_adventure_boss_raids_boss_id_check,
  ADD CONSTRAINT manitto_adventure_boss_raids_boss_id_check CHECK (boss_id IN ('chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware'));
ALTER TABLE manitto_adventure_boss_contributions
  DROP CONSTRAINT IF EXISTS manitto_adventure_boss_contributions_boss_id_check,
  ADD CONSTRAINT manitto_adventure_boss_contributions_boss_id_check CHECK (boss_id IN ('chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware'));
ALTER TABLE manitto_adventure_boss_combat_events
  DROP CONSTRAINT IF EXISTS manitto_adventure_boss_combat_events_boss_id_check,
  ADD CONSTRAINT manitto_adventure_boss_combat_events_boss_id_check CHECK (boss_id IN ('chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware'));

COMMIT;
