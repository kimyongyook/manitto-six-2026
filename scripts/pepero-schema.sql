BEGIN;

-- Free one-day overlays stay separate from permanent inventory and equipment.
-- Expiry is enforced by the application clock; old rows are inert afterwards.
CREATE TABLE IF NOT EXISTS manitto_pepero_outfits (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  outfit_id text CHECK (outfit_id IN ('cocoa', 'strawberry', 'mint', 'vanilla')),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

COMMIT;
