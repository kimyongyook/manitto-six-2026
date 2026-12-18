BEGIN;

-- Additive only: no participant, position, inventory or draw data is rewritten.
CREATE TABLE IF NOT EXISTS manitto_village_leash_world (
  event_id text PRIMARY KEY REFERENCES manitto_events(id)
);
INSERT INTO manitto_village_leash_world (event_id)
  SELECT id FROM manitto_events ON CONFLICT (event_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS manitto_village_leashes (
  event_id text NOT NULL,
  owner text NOT NULL,
  target text NOT NULL,
  attached_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, owner),
  UNIQUE (event_id, target),
  FOREIGN KEY (event_id, owner) REFERENCES manitto_participants(event_id, name),
  FOREIGN KEY (event_id, target) REFERENCES manitto_participants(event_id, name),
  CHECK (owner <> target)
);

COMMIT;
