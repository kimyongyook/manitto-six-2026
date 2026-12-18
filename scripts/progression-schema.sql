BEGIN;

CREATE TABLE IF NOT EXISTS manitto_progression_world (
  event_id text PRIMARY KEY REFERENCES manitto_events(id),
  shop_key_claimed_by text,
  shop_key_claimed_at timestamptz,
  FOREIGN KEY (event_id, shop_key_claimed_by) REFERENCES manitto_participants(event_id, name),
  CHECK ((shop_key_claimed_by IS NULL) = (shop_key_claimed_at IS NULL))
);
INSERT INTO manitto_progression_world (event_id) VALUES ('manitto-2026') ON CONFLICT (event_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS manitto_progression_wallets (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  coins integer NOT NULL DEFAULT 0 CHECK (coins >= 0),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

CREATE TABLE IF NOT EXISTS manitto_progression_cosmetics (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  cosmetic_id text NOT NULL CHECK (cosmetic_id ~ '^[a-z0-9-]{1,80}$'),
  acquired_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name, cosmetic_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

CREATE TABLE IF NOT EXISTS manitto_progression_instruments (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  catalog_id text NOT NULL CHECK (catalog_id ~ '^[a-z0-9-]{1,80}$'),
  acquired_at timestamptz NOT NULL,
  UNIQUE (event_id, name, id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
CREATE INDEX IF NOT EXISTS manitto_progression_instruments_owner ON manitto_progression_instruments(event_id, name, acquired_at, id);

CREATE TABLE IF NOT EXISTS manitto_progression_equipment (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  hat text,
  top text,
  bottom text,
  shoes text,
  gloves text,
  mask text,
  instrument_id uuid,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name),
  FOREIGN KEY (event_id, name, hat) REFERENCES manitto_progression_cosmetics(event_id, name, cosmetic_id),
  FOREIGN KEY (event_id, name, top) REFERENCES manitto_progression_cosmetics(event_id, name, cosmetic_id),
  FOREIGN KEY (event_id, name, bottom) REFERENCES manitto_progression_cosmetics(event_id, name, cosmetic_id),
  FOREIGN KEY (event_id, name, shoes) REFERENCES manitto_progression_cosmetics(event_id, name, cosmetic_id),
  FOREIGN KEY (event_id, name, gloves) REFERENCES manitto_progression_cosmetics(event_id, name, cosmetic_id),
  CONSTRAINT manitto_progression_equipment_mask_fkey FOREIGN KEY (event_id, name, mask) REFERENCES manitto_progression_cosmetics(event_id, name, cosmetic_id),
  FOREIGN KEY (event_id, name, instrument_id) REFERENCES manitto_progression_instruments(event_id, name, id)
);
-- Existing equipment keeps every previous slot and gains an empty mask slot.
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

-- One boss clear pays each participant once per Korean day. This ledger is
-- written by the same transaction that commits the boss's final hit.
CREATE TABLE IF NOT EXISTS manitto_progression_boss_rewards (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  day date NOT NULL,
  boss_id text NOT NULL CHECK (boss_id ~ '^[a-z0-9-]{1,80}$'),
  name text NOT NULL,
  clear_index integer NOT NULL CHECK (clear_index >= 1),
  coins integer NOT NULL CHECK (coins > 0),
  cosmetic_id text NOT NULL CHECK (cosmetic_id ~ '^[a-z0-9-]{1,80}$'),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, day, boss_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

CREATE TABLE IF NOT EXISTS manitto_progression_requests (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('claim-shop-key', 'equip-cosmetic', 'equip-instrument', 'buy-instrument', 'sell-instrument', 'buy-cosmetic')),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name, request_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
ALTER TABLE manitto_progression_requests
  DROP CONSTRAINT IF EXISTS manitto_progression_requests_action_check,
  ADD CONSTRAINT manitto_progression_requests_action_check CHECK (action IN ('claim-shop-key', 'equip-cosmetic', 'equip-instrument', 'buy-instrument', 'sell-instrument', 'buy-cosmetic'));

COMMIT;
