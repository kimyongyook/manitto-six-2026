-- Bounded rolling-window auth limits; keys are HMACs, not emails or IP addresses.
CREATE TABLE IF NOT EXISTS manitto_auth_limits (
  scope text NOT NULL CHECK (scope IN ('send-global', 'send-ip', 'verify-global', 'verify-ip', 'verify-email')),
  key text NOT NULL CHECK (key ~ '^[a-f0-9]{64}$'),
  attempts timestamptz[] NOT NULL CHECK (cardinality(attempts) BETWEEN 1 AND 300),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (scope, key)
);
CREATE INDEX IF NOT EXISTS manitto_auth_limits_expiry_idx ON manitto_auth_limits (expires_at);
