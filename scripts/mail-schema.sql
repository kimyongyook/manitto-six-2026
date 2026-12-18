-- Durable per-email cooldown and rolling hourly send limit. No OTPs are stored here.
CREATE TABLE IF NOT EXISTS manitto_mail_limits (
  email text PRIMARY KEY,
  sent_at timestamptz[] NOT NULL,
  next_allowed_at timestamptz NOT NULL,
  CONSTRAINT manitto_mail_limit_size CHECK (cardinality(sent_at) BETWEEN 1 AND 6)
);
