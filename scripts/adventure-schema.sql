BEGIN;

CREATE TABLE IF NOT EXISTS manitto_adventure_world (
  event_id text PRIMARY KEY REFERENCES manitto_events(id),
  key_claimed_by text,
  key_claimed_at timestamptz,
  FOREIGN KEY (event_id, key_claimed_by) REFERENCES manitto_participants(event_id, name),
  CHECK ((key_claimed_by IS NULL) = (key_claimed_at IS NULL))
);
INSERT INTO manitto_adventure_world (event_id) VALUES ('manitto-2026') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS manitto_adventure_weapons (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  weapon_id text NOT NULL CHECK (weapon_id IN ('club', 'mace', 'sword', 'bow', 'pistol', 'popgun', 'maple-club', 'copper-mace', 'silver-sword', 'reed-bow', 'brass-pistol', 'acorn-popgun', 'thorn-club', 'moon-mace', 'frost-sword', 'comet-bow', 'dusk-pistol', 'firefly-popgun', 'aurora-club', 'thunder-mace', 'dawn-sword', 'milkyway-bow', 'eclipse-pistol', 'dream-popgun', 'worldtree-club', 'stardust-mace', 'winterking-sword', 'constellation-bow', 'eternity-pistol', 'wish-popgun', 'baguette-baton', 'leek-baton', 'toilet-plunger', 'frying-pan', 'ruler-blade', 'fly-swatter', 'rubber-band-bow', 'hanger-bow', 'ketchup-blaster', 'mustard-blaster', 'party-popper', 'pea-shooter', 'lint-roller', 'selfie-stick', 'soup-ladle', 'rubber-duck-hammer', 'pizza-cutter', 'spatula-sword', 'noodle-slingshot', 'clothespin-bow', 'soap-bubble-pistol', 'water-spray-pistol', 'popcorn-popper', 'toy-camera', 'giant-fish', 'mop-scepter', 'watermelon-mace', 'dumpling-flail', 'ice-pop-blade', 'salmon-sashimi-blade', 'banana-bow', 'shrimp-bow', 'mayo-cannon', 'hairdryer-blaster', 'toothpaste-popper', 'soda-shaker', 'traffic-cone-baton', 'vacuum-wand', 'disco-ball-flail', 'rice-cooker-mace', 'keyboard-sword', 'parking-barrier-blade', 'umbrella-launcher', 'paper-plane-crossbow', 'receipt-printer-gun', 'stapler-blaster', 'confetti-calculator', 'tissue-launcher', 'cosmic-toothbrush', 'planet-lollipop', 'blackhole-toilet', 'tiny-planet-mace', 'overtime-excalibur', 'rainbow-pizza-sword', 'crescent-croissant-bow', 'galaxy-fishing-rod', 'infinite-coffee-cannon', 'overtime-stamp-blaster', 'rainbow-sneeze-horn', 'galactic-pudding-popper', 'marshmallow-hammer', 'starlight-spoon', 'carrot-sword')),
  level integer NOT NULL DEFAULT 0 CHECK (level BETWEEN 0 AND 15),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
-- Retain legacy identifiers: old deployments and existing ownership remain valid.
ALTER TABLE manitto_adventure_weapons
  DROP CONSTRAINT IF EXISTS manitto_adventure_weapons_weapon_id_check,
  ADD CONSTRAINT manitto_adventure_weapons_weapon_id_check CHECK (weapon_id IN ('club', 'mace', 'sword', 'bow', 'pistol', 'popgun', 'maple-club', 'copper-mace', 'silver-sword', 'reed-bow', 'brass-pistol', 'acorn-popgun', 'thorn-club', 'moon-mace', 'frost-sword', 'comet-bow', 'dusk-pistol', 'firefly-popgun', 'aurora-club', 'thunder-mace', 'dawn-sword', 'milkyway-bow', 'eclipse-pistol', 'dream-popgun', 'worldtree-club', 'stardust-mace', 'winterking-sword', 'constellation-bow', 'eternity-pistol', 'wish-popgun', 'baguette-baton', 'leek-baton', 'toilet-plunger', 'frying-pan', 'ruler-blade', 'fly-swatter', 'rubber-band-bow', 'hanger-bow', 'ketchup-blaster', 'mustard-blaster', 'party-popper', 'pea-shooter', 'lint-roller', 'selfie-stick', 'soup-ladle', 'rubber-duck-hammer', 'pizza-cutter', 'spatula-sword', 'noodle-slingshot', 'clothespin-bow', 'soap-bubble-pistol', 'water-spray-pistol', 'popcorn-popper', 'toy-camera', 'giant-fish', 'mop-scepter', 'watermelon-mace', 'dumpling-flail', 'ice-pop-blade', 'salmon-sashimi-blade', 'banana-bow', 'shrimp-bow', 'mayo-cannon', 'hairdryer-blaster', 'toothpaste-popper', 'soda-shaker', 'traffic-cone-baton', 'vacuum-wand', 'disco-ball-flail', 'rice-cooker-mace', 'keyboard-sword', 'parking-barrier-blade', 'umbrella-launcher', 'paper-plane-crossbow', 'receipt-printer-gun', 'stapler-blaster', 'confetti-calculator', 'tissue-launcher', 'cosmic-toothbrush', 'planet-lollipop', 'blackhole-toilet', 'tiny-planet-mace', 'overtime-excalibur', 'rainbow-pizza-sword', 'crescent-croissant-bow', 'galaxy-fishing-rod', 'infinite-coffee-cannon', 'overtime-stamp-blaster', 'rainbow-sneeze-horn', 'galactic-pudding-popper', 'marshmallow-hammer', 'starlight-spoon', 'carrot-sword'));
ALTER TABLE manitto_adventure_weapons ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0);
ALTER TABLE manitto_adventure_weapons
  DROP CONSTRAINT IF EXISTS manitto_adventure_weapons_level_check,
  ADD CONSTRAINT manitto_adventure_weapons_level_check CHECK (level BETWEEN 0 AND 15);

CREATE TABLE IF NOT EXISTS manitto_adventure_draws (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  day date NOT NULL,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  PRIMARY KEY (event_id, name, day),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

CREATE TABLE IF NOT EXISTS manitto_adventure_enhancements (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  day date NOT NULL,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  PRIMARY KEY (event_id, name, day),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

CREATE TABLE IF NOT EXISTS manitto_adventure_collection (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  weapon_id text NOT NULL CHECK (weapon_id IN ('club', 'mace', 'sword', 'bow', 'pistol', 'popgun', 'maple-club', 'copper-mace', 'silver-sword', 'reed-bow', 'brass-pistol', 'acorn-popgun', 'thorn-club', 'moon-mace', 'frost-sword', 'comet-bow', 'dusk-pistol', 'firefly-popgun', 'aurora-club', 'thunder-mace', 'dawn-sword', 'milkyway-bow', 'eclipse-pistol', 'dream-popgun', 'worldtree-club', 'stardust-mace', 'winterking-sword', 'constellation-bow', 'eternity-pistol', 'wish-popgun', 'baguette-baton', 'leek-baton', 'toilet-plunger', 'frying-pan', 'ruler-blade', 'fly-swatter', 'rubber-band-bow', 'hanger-bow', 'ketchup-blaster', 'mustard-blaster', 'party-popper', 'pea-shooter', 'lint-roller', 'selfie-stick', 'soup-ladle', 'rubber-duck-hammer', 'pizza-cutter', 'spatula-sword', 'noodle-slingshot', 'clothespin-bow', 'soap-bubble-pistol', 'water-spray-pistol', 'popcorn-popper', 'toy-camera', 'giant-fish', 'mop-scepter', 'watermelon-mace', 'dumpling-flail', 'ice-pop-blade', 'salmon-sashimi-blade', 'banana-bow', 'shrimp-bow', 'mayo-cannon', 'hairdryer-blaster', 'toothpaste-popper', 'soda-shaker', 'traffic-cone-baton', 'vacuum-wand', 'disco-ball-flail', 'rice-cooker-mace', 'keyboard-sword', 'parking-barrier-blade', 'umbrella-launcher', 'paper-plane-crossbow', 'receipt-printer-gun', 'stapler-blaster', 'confetti-calculator', 'tissue-launcher', 'cosmic-toothbrush', 'planet-lollipop', 'blackhole-toilet', 'tiny-planet-mace', 'overtime-excalibur', 'rainbow-pizza-sword', 'crescent-croissant-bow', 'galaxy-fishing-rod', 'infinite-coffee-cannon', 'overtime-stamp-blaster', 'rainbow-sneeze-horn', 'galactic-pudding-popper')),
  acquired_count integer NOT NULL DEFAULT 1 CHECK (acquired_count >= 1),
  first_acquired_at timestamptz NOT NULL,
  best_level integer NOT NULL DEFAULT 0 CHECK (best_level BETWEEN 0 AND 15),
  PRIMARY KEY (event_id, name, weapon_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
ALTER TABLE manitto_adventure_collection
  DROP CONSTRAINT IF EXISTS manitto_adventure_collection_weapon_id_check,
  ADD CONSTRAINT manitto_adventure_collection_weapon_id_check CHECK (weapon_id IN ('club', 'mace', 'sword', 'bow', 'pistol', 'popgun', 'maple-club', 'copper-mace', 'silver-sword', 'reed-bow', 'brass-pistol', 'acorn-popgun', 'thorn-club', 'moon-mace', 'frost-sword', 'comet-bow', 'dusk-pistol', 'firefly-popgun', 'aurora-club', 'thunder-mace', 'dawn-sword', 'milkyway-bow', 'eclipse-pistol', 'dream-popgun', 'worldtree-club', 'stardust-mace', 'winterking-sword', 'constellation-bow', 'eternity-pistol', 'wish-popgun', 'baguette-baton', 'leek-baton', 'toilet-plunger', 'frying-pan', 'ruler-blade', 'fly-swatter', 'rubber-band-bow', 'hanger-bow', 'ketchup-blaster', 'mustard-blaster', 'party-popper', 'pea-shooter', 'lint-roller', 'selfie-stick', 'soup-ladle', 'rubber-duck-hammer', 'pizza-cutter', 'spatula-sword', 'noodle-slingshot', 'clothespin-bow', 'soap-bubble-pistol', 'water-spray-pistol', 'popcorn-popper', 'toy-camera', 'giant-fish', 'mop-scepter', 'watermelon-mace', 'dumpling-flail', 'ice-pop-blade', 'salmon-sashimi-blade', 'banana-bow', 'shrimp-bow', 'mayo-cannon', 'hairdryer-blaster', 'toothpaste-popper', 'soda-shaker', 'traffic-cone-baton', 'vacuum-wand', 'disco-ball-flail', 'rice-cooker-mace', 'keyboard-sword', 'parking-barrier-blade', 'umbrella-launcher', 'paper-plane-crossbow', 'receipt-printer-gun', 'stapler-blaster', 'confetti-calculator', 'tissue-launcher', 'cosmic-toothbrush', 'planet-lollipop', 'blackhole-toilet', 'tiny-planet-mace', 'overtime-excalibur', 'rainbow-pizza-sword', 'crescent-croissant-bow', 'galaxy-fishing-rod', 'infinite-coffee-cannon', 'overtime-stamp-blaster', 'rainbow-sneeze-horn', 'galactic-pudding-popper'));
-- Seed only ownership already present. Never reroll, rewrite the held weapon,
-- increment an existing collection count, or retroactively spend daily draws.
INSERT INTO manitto_adventure_collection (event_id, name, weapon_id, acquired_count, first_acquired_at, best_level)
SELECT event_id, name,
  CASE weapon_id WHEN 'marshmallow-hammer' THEN 'mace' WHEN 'starlight-spoon' THEN 'club' WHEN 'carrot-sword' THEN 'sword' ELSE weapon_id END,
  1, created_at, level FROM manitto_adventure_weapons
ON CONFLICT (event_id, name, weapon_id) DO UPDATE SET
  first_acquired_at = LEAST(manitto_adventure_collection.first_acquired_at, EXCLUDED.first_acquired_at),
  best_level = GREATEST(manitto_adventure_collection.best_level, EXCLUDED.best_level);

CREATE TABLE IF NOT EXISTS manitto_adventure_raids (
  event_id text NOT NULL DEFAULT 'manitto-2026' REFERENCES manitto_events(id),
  day date NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'defeated')),
  hp integer NOT NULL CHECK (hp BETWEEN 0 AND 1800),
  max_hp integer NOT NULL DEFAULT 1800 CHECK (max_hp BETWEEN 1 AND 1800),
  opened_by text NOT NULL,
  opened_at timestamptz NOT NULL,
  defeated_at timestamptz,
  PRIMARY KEY (event_id, day),
  FOREIGN KEY (event_id, opened_by) REFERENCES manitto_participants(event_id, name),
  CHECK ((status = 'active' AND hp > 0 AND defeated_at IS NULL) OR (status = 'defeated' AND hp = 0 AND defeated_at IS NOT NULL))
);
-- The legacy default lets an older deployment finish its in-flight insert.
ALTER TABLE manitto_adventure_raids ADD COLUMN IF NOT EXISTS max_hp integer NOT NULL DEFAULT 1800 CHECK (max_hp BETWEEN 1 AND 1800);
ALTER TABLE manitto_adventure_raids
  DROP CONSTRAINT IF EXISTS manitto_adventure_raids_hp_max_check,
  ADD CONSTRAINT manitto_adventure_raids_hp_max_check CHECK (hp <= max_hp);

CREATE TABLE IF NOT EXISTS manitto_adventure_contributions (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  day date NOT NULL,
  name text NOT NULL,
  damage integer NOT NULL DEFAULT 0 CHECK (damage BETWEEN 0 AND 1800),
  hits integer NOT NULL DEFAULT 0 CHECK (hits >= 0),
  last_attack_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, day, name),
  FOREIGN KEY (event_id, day) REFERENCES manitto_adventure_raids(event_id, day),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);

CREATE TABLE IF NOT EXISTS manitto_adventure_requests (
  event_id text NOT NULL DEFAULT 'manitto-2026',
  name text NOT NULL,
  request_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('claim-key', 'claim-weapon', 'reroll-weapon', 'enhance', 'open-raid', 'attack')),
  expected_weapon_revision integer CHECK (expected_weapon_revision >= 0),
  outcome jsonb NOT NULL CHECK (jsonb_typeof(outcome) = 'object'),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (event_id, name, request_id),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
ALTER TABLE manitto_adventure_requests ADD COLUMN IF NOT EXISTS expected_weapon_revision integer CHECK (expected_weapon_revision >= 0);
ALTER TABLE manitto_adventure_requests ADD COLUMN IF NOT EXISTS boss_id text CHECK (boss_id IN ('momonga', 'chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware'));
ALTER TABLE manitto_adventure_requests
  DROP CONSTRAINT IF EXISTS manitto_adventure_requests_boss_id_check,
  ADD CONSTRAINT manitto_adventure_requests_boss_id_check CHECK (boss_id IN ('momonga', 'chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware'));
ALTER TABLE manitto_adventure_requests
  DROP CONSTRAINT IF EXISTS manitto_adventure_requests_action_check,
  ADD CONSTRAINT manitto_adventure_requests_action_check CHECK (action IN ('claim-key', 'claim-weapon', 'reroll-weapon', 'enhance', 'open-raid', 'attack'));

CREATE TABLE IF NOT EXISTS manitto_adventure_messages (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026' REFERENCES manitto_events(id),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 240),
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS manitto_adventure_messages_recent ON manitto_adventure_messages(event_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS manitto_adventure_combat_events (
  id uuid PRIMARY KEY,
  event_id text NOT NULL DEFAULT 'manitto-2026',
  day date NOT NULL,
  name text NOT NULL,
  weapon_id text NOT NULL CHECK (weapon_id IN ('club', 'mace', 'sword', 'bow', 'pistol', 'popgun', 'maple-club', 'copper-mace', 'silver-sword', 'reed-bow', 'brass-pistol', 'acorn-popgun', 'thorn-club', 'moon-mace', 'frost-sword', 'comet-bow', 'dusk-pistol', 'firefly-popgun', 'aurora-club', 'thunder-mace', 'dawn-sword', 'milkyway-bow', 'eclipse-pistol', 'dream-popgun', 'worldtree-club', 'stardust-mace', 'winterking-sword', 'constellation-bow', 'eternity-pistol', 'wish-popgun', 'baguette-baton', 'leek-baton', 'toilet-plunger', 'frying-pan', 'ruler-blade', 'fly-swatter', 'rubber-band-bow', 'hanger-bow', 'ketchup-blaster', 'mustard-blaster', 'party-popper', 'pea-shooter', 'lint-roller', 'selfie-stick', 'soup-ladle', 'rubber-duck-hammer', 'pizza-cutter', 'spatula-sword', 'noodle-slingshot', 'clothespin-bow', 'soap-bubble-pistol', 'water-spray-pistol', 'popcorn-popper', 'toy-camera', 'giant-fish', 'mop-scepter', 'watermelon-mace', 'dumpling-flail', 'ice-pop-blade', 'salmon-sashimi-blade', 'banana-bow', 'shrimp-bow', 'mayo-cannon', 'hairdryer-blaster', 'toothpaste-popper', 'soda-shaker', 'traffic-cone-baton', 'vacuum-wand', 'disco-ball-flail', 'rice-cooker-mace', 'keyboard-sword', 'parking-barrier-blade', 'umbrella-launcher', 'paper-plane-crossbow', 'receipt-printer-gun', 'stapler-blaster', 'confetti-calculator', 'tissue-launcher', 'cosmic-toothbrush', 'planet-lollipop', 'blackhole-toilet', 'tiny-planet-mace', 'overtime-excalibur', 'rainbow-pizza-sword', 'crescent-croissant-bow', 'galaxy-fishing-rod', 'infinite-coffee-cannon', 'overtime-stamp-blaster', 'rainbow-sneeze-horn', 'galactic-pudding-popper')),
  damage integer NOT NULL CHECK (damage BETWEEN 1 AND 1800),
  hp_after integer NOT NULL CHECK (hp_after >= 0),
  max_hp integer NOT NULL CHECK (max_hp BETWEEN 1 AND 1800),
  defeated boolean NOT NULL,
  created_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, day) REFERENCES manitto_adventure_raids(event_id, day),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name),
  CHECK (hp_after <= max_hp),
  CHECK (defeated = (hp_after = 0))
);
CREATE INDEX IF NOT EXISTS manitto_adventure_combat_recent ON manitto_adventure_combat_events(event_id, day, created_at DESC, id DESC);
ALTER TABLE manitto_adventure_combat_events
  DROP CONSTRAINT IF EXISTS manitto_adventure_combat_events_weapon_id_check,
  ADD CONSTRAINT manitto_adventure_combat_events_weapon_id_check CHECK (weapon_id IN ('club', 'mace', 'sword', 'bow', 'pistol', 'popgun', 'maple-club', 'copper-mace', 'silver-sword', 'reed-bow', 'brass-pistol', 'acorn-popgun', 'thorn-club', 'moon-mace', 'frost-sword', 'comet-bow', 'dusk-pistol', 'firefly-popgun', 'aurora-club', 'thunder-mace', 'dawn-sword', 'milkyway-bow', 'eclipse-pistol', 'dream-popgun', 'worldtree-club', 'stardust-mace', 'winterking-sword', 'constellation-bow', 'eternity-pistol', 'wish-popgun', 'baguette-baton', 'leek-baton', 'toilet-plunger', 'frying-pan', 'ruler-blade', 'fly-swatter', 'rubber-band-bow', 'hanger-bow', 'ketchup-blaster', 'mustard-blaster', 'party-popper', 'pea-shooter', 'lint-roller', 'selfie-stick', 'soup-ladle', 'rubber-duck-hammer', 'pizza-cutter', 'spatula-sword', 'noodle-slingshot', 'clothespin-bow', 'soap-bubble-pistol', 'water-spray-pistol', 'popcorn-popper', 'toy-camera', 'giant-fish', 'mop-scepter', 'watermelon-mace', 'dumpling-flail', 'ice-pop-blade', 'salmon-sashimi-blade', 'banana-bow', 'shrimp-bow', 'mayo-cannon', 'hairdryer-blaster', 'toothpaste-popper', 'soda-shaker', 'traffic-cone-baton', 'vacuum-wand', 'disco-ball-flail', 'rice-cooker-mace', 'keyboard-sword', 'parking-barrier-blade', 'umbrella-launcher', 'paper-plane-crossbow', 'receipt-printer-gun', 'stapler-blaster', 'confetti-calculator', 'tissue-launcher', 'cosmic-toothbrush', 'planet-lollipop', 'blackhole-toilet', 'tiny-planet-mace', 'overtime-excalibur', 'rainbow-pizza-sword', 'crescent-croissant-bow', 'galaxy-fishing-rod', 'infinite-coffee-cannon', 'overtime-stamp-blaster', 'rainbow-sneeze-horn', 'galactic-pudding-popper'));

-- Expand bounds without rewriting any existing Momonga raid or combat history.
ALTER TABLE manitto_adventure_raids
  DROP CONSTRAINT IF EXISTS manitto_adventure_raids_hp_check,
  ADD CONSTRAINT manitto_adventure_raids_hp_check CHECK (hp BETWEEN 0 AND 1000000000),
  DROP CONSTRAINT IF EXISTS manitto_adventure_raids_max_hp_check,
  ADD CONSTRAINT manitto_adventure_raids_max_hp_check CHECK (max_hp BETWEEN 1 AND 1000000000);
ALTER TABLE manitto_adventure_contributions
  DROP CONSTRAINT IF EXISTS manitto_adventure_contributions_damage_check,
  ADD CONSTRAINT manitto_adventure_contributions_damage_check CHECK (damage BETWEEN 0 AND 1000000000);
ALTER TABLE manitto_adventure_combat_events
  DROP CONSTRAINT IF EXISTS manitto_adventure_combat_events_damage_check,
  ADD CONSTRAINT manitto_adventure_combat_events_damage_check CHECK (damage BETWEEN 1 AND 1000000000),
  DROP CONSTRAINT IF EXISTS manitto_adventure_combat_events_max_hp_check,
  ADD CONSTRAINT manitto_adventure_combat_events_max_hp_check CHECK (max_hp BETWEEN 1 AND 1000000000);

-- Momonga stays in its original tables. Additional daily encounters are
-- independent rows; adding them never moves or resets the original records.
CREATE TABLE IF NOT EXISTS manitto_adventure_boss_raids (
  LIKE manitto_adventure_raids INCLUDING DEFAULTS INCLUDING CONSTRAINTS,
  boss_id text NOT NULL CHECK (boss_id IN ('chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware')),
  PRIMARY KEY (event_id, boss_id, day),
  FOREIGN KEY (event_id) REFERENCES manitto_events(id),
  FOREIGN KEY (event_id, opened_by) REFERENCES manitto_participants(event_id, name)
);
CREATE TABLE IF NOT EXISTS manitto_adventure_boss_contributions (
  LIKE manitto_adventure_contributions INCLUDING DEFAULTS INCLUDING CONSTRAINTS,
  boss_id text NOT NULL CHECK (boss_id IN ('chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware')),
  PRIMARY KEY (event_id, boss_id, day, name),
  FOREIGN KEY (event_id, boss_id, day) REFERENCES manitto_adventure_boss_raids(event_id, boss_id, day),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
CREATE TABLE IF NOT EXISTS manitto_adventure_boss_combat_events (
  LIKE manitto_adventure_combat_events INCLUDING DEFAULTS INCLUDING CONSTRAINTS,
  boss_id text NOT NULL CHECK (boss_id IN ('chiikawa', 'usagi', 'postmaster', 'cocoa', 'hachiware')),
  PRIMARY KEY (id),
  FOREIGN KEY (event_id, boss_id, day) REFERENCES manitto_adventure_boss_raids(event_id, boss_id, day),
  FOREIGN KEY (event_id, name) REFERENCES manitto_participants(event_id, name)
);
ALTER TABLE manitto_adventure_boss_combat_events
  DROP CONSTRAINT IF EXISTS manitto_adventure_combat_events_weapon_id_check,
  DROP CONSTRAINT IF EXISTS manitto_adventure_boss_combat_events_weapon_id_check,
  ADD CONSTRAINT manitto_adventure_boss_combat_events_weapon_id_check CHECK (weapon_id IN ('club', 'mace', 'sword', 'bow', 'pistol', 'popgun', 'maple-club', 'copper-mace', 'silver-sword', 'reed-bow', 'brass-pistol', 'acorn-popgun', 'thorn-club', 'moon-mace', 'frost-sword', 'comet-bow', 'dusk-pistol', 'firefly-popgun', 'aurora-club', 'thunder-mace', 'dawn-sword', 'milkyway-bow', 'eclipse-pistol', 'dream-popgun', 'worldtree-club', 'stardust-mace', 'winterking-sword', 'constellation-bow', 'eternity-pistol', 'wish-popgun', 'baguette-baton', 'leek-baton', 'toilet-plunger', 'frying-pan', 'ruler-blade', 'fly-swatter', 'rubber-band-bow', 'hanger-bow', 'ketchup-blaster', 'mustard-blaster', 'party-popper', 'pea-shooter', 'lint-roller', 'selfie-stick', 'soup-ladle', 'rubber-duck-hammer', 'pizza-cutter', 'spatula-sword', 'noodle-slingshot', 'clothespin-bow', 'soap-bubble-pistol', 'water-spray-pistol', 'popcorn-popper', 'toy-camera', 'giant-fish', 'mop-scepter', 'watermelon-mace', 'dumpling-flail', 'ice-pop-blade', 'salmon-sashimi-blade', 'banana-bow', 'shrimp-bow', 'mayo-cannon', 'hairdryer-blaster', 'toothpaste-popper', 'soda-shaker', 'traffic-cone-baton', 'vacuum-wand', 'disco-ball-flail', 'rice-cooker-mace', 'keyboard-sword', 'parking-barrier-blade', 'umbrella-launcher', 'paper-plane-crossbow', 'receipt-printer-gun', 'stapler-blaster', 'confetti-calculator', 'tissue-launcher', 'cosmic-toothbrush', 'planet-lollipop', 'blackhole-toilet', 'tiny-planet-mace', 'overtime-excalibur', 'rainbow-pizza-sword', 'crescent-croissant-bow', 'galaxy-fishing-rod', 'infinite-coffee-cannon', 'overtime-stamp-blaster', 'rainbow-sneeze-horn', 'galactic-pudding-popper'));
CREATE INDEX IF NOT EXISTS manitto_adventure_boss_combat_recent ON manitto_adventure_boss_combat_events(event_id, day, boss_id, created_at DESC, id DESC);

-- Expand only the accepted boss identifiers; existing encounters, equipment,
-- request ledgers and rewards remain untouched when this schema is rerun.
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
