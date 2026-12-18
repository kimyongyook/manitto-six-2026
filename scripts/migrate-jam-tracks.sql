-- Add shared song transport before deploying the version-2 score client/API.
-- Existing participants, ownership, positions, requests and active performances
-- stay untouched; the default epoch matches the original global music grid.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS manitto_jam_rooms (
  event_id text PRIMARY KEY REFERENCES manitto_events(id),
  song_id text NOT NULL DEFAULT 'winter-stage' CHECK (song_id IN ('winter-stage', 'far-away-jam')),
  epoch_at timestamptz NOT NULL DEFAULT '2026-01-01T00:00:00Z',
  song_revision integer NOT NULL DEFAULT 0 CHECK (song_revision >= 0)
);
INSERT INTO manitto_jam_rooms (event_id) SELECT id FROM manitto_events ON CONFLICT (event_id) DO NOTHING;

ALTER TABLE manitto_jam_requests
  DROP CONSTRAINT IF EXISTS manitto_jam_requests_action_check,
  ADD CONSTRAINT manitto_jam_requests_action_check CHECK (action IN ('enter', 'leave', 'play', 'stop', 'select-instrument', 'select-song'));

COMMIT;
