BEGIN;
CREATE TABLE IF NOT EXISTS "user" (
  id text PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL,
  "emailVerified" boolean NOT NULL DEFAULT false, image text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS session (
  id text PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text UNIQUE NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "ipAddress" text, "userAgent" text, "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS session_user_idx ON session("userId");
CREATE TABLE IF NOT EXISTS account (
  id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text,
  "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz,
  scope text, password text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_user_idx ON account("userId");
CREATE TABLE IF NOT EXISTS verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL,
  "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_identifier_idx ON verification(identifier);
CREATE TABLE IF NOT EXISTS profile (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  handle text UNIQUE NOT NULL CHECK (handle ~ '^[a-z0-9_]{3,24}$')
);
CREATE TABLE IF NOT EXISTS clock (
  id integer PRIMARY KEY CHECK(id=1), real_epoch timestamptz NOT NULL,
  virtual_epoch timestamptz NOT NULL, speed numeric NOT NULL CHECK(speed > 0 AND speed <= 10000)
);
INSERT INTO clock VALUES(1,clock_timestamp(),clock_timestamp(),1) ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION tradr_now() RETURNS timestamptz LANGUAGE sql VOLATILE AS $$
 SELECT virtual_epoch + (clock_timestamp()-real_epoch)*speed::double precision FROM clock WHERE id=1
$$;
CREATE TABLE IF NOT EXISTS dataset (
  id text PRIMARY KEY, asset text NOT NULL CHECK(asset IN ('BTC/USD','ETH/USD','SOL/USD')),
  data jsonb NOT NULL CHECK(jsonb_typeof(data)='array' AND jsonb_array_length(data)=50),
  source_label text NOT NULL, authorized boolean NOT NULL DEFAULT false,
  min_stop numeric NOT NULL DEFAULT 0.01 CHECK(min_stop>0),
  content_hash text UNIQUE NOT NULL, source_start timestamptz NOT NULL, source_end timestamptz NOT NULL,
  interval_ms integer NOT NULL CHECK(interval_ms>0), created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(source_start<source_end)
);
CREATE TABLE IF NOT EXISTS challenge (
  id text PRIMARY KEY, asset text NOT NULL CHECK(asset IN ('BTC/USD','ETH/USD','SOL/USD')),
  label text NOT NULL, start_at timestamptz NOT NULL, end_at timestamptz NOT NULL,
  fee_rate numeric NOT NULL DEFAULT 0.003 CHECK(fee_rate=0.003),
  engine_version text NOT NULL DEFAULT 'tradr-tape-v1',
  quantity_step numeric NOT NULL DEFAULT 0.000001 CHECK(quantity_step>0),
  reference_risk numeric NOT NULL DEFAULT 100 CHECK(reference_risk=100),
  reference_capital numeric NOT NULL DEFAULT 10000 CHECK(reference_capital=10000),
  data_label text NOT NULL, draw_log jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), CHECK(end_at=start_at+interval '1 hour')
);
CREATE TABLE IF NOT EXISTS round (
  id text PRIMARY KEY, challenge_id text NOT NULL REFERENCES challenge(id),
  number integer NOT NULL CHECK(number BETWEEN 1 AND 3), dataset_id text NOT NULL UNIQUE REFERENCES dataset(id),
  open_at timestamptz NOT NULL, lock_at timestamptz NOT NULL,
  replay_end_at timestamptz NOT NULL, end_at timestamptz NOT NULL,
  settled_at timestamptz, UNIQUE(challenge_id,number),
  CHECK(lock_at=open_at+interval '4 minutes'),
  CHECK(replay_end_at=lock_at+interval '12 minutes'),
  CHECK(end_at=replay_end_at+interval '4 minutes')
);
CREATE TABLE IF NOT EXISTS plan (
  id text PRIMARY KEY, user_id text NOT NULL REFERENCES "user"(id), round_id text NOT NULL REFERENCES round(id),
  side text NOT NULL CHECK(side IN ('LONG','SHORT','PASS')), stop numeric, target numeric,
  thesis text NOT NULL CHECK(char_length(thesis)<=140), submitted_at timestamptz NOT NULL,
  UNIQUE(user_id,round_id), CHECK((side='PASS' AND stop IS NULL AND target IS NULL) OR (side!='PASS' AND stop>0 AND target>0))
);
CREATE TABLE IF NOT EXISTS result (
  id text PRIMARY KEY, plan_id text NOT NULL UNIQUE REFERENCES plan(id), payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS follow (
  follower_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  followed_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  PRIMARY KEY(follower_id,followed_id), CHECK(follower_id<>followed_id)
);
CREATE TABLE IF NOT EXISTS metric (name text PRIMARY KEY, value bigint NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS quota (
  key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS schedule_log (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), payload jsonb NOT NULL
);
COMMIT;
CREATE UNIQUE INDEX IF NOT EXISTS user_name_lower_unique ON "user"(lower(name));
CREATE TABLE IF NOT EXISTS "rateLimit" (
  id text PRIMARY KEY, key text UNIQUE NOT NULL, count integer NOT NULL, "lastRequest" bigint NOT NULL
);
