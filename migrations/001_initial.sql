-- Planned PostgreSQL migration; not used by the local alpha.
BEGIN;
CREATE TABLE humans (id uuid PRIMARY KEY, name text NOT NULL, token_hash text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX humans_name_ci ON humans (lower(name));
CREATE TABLE agents (id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES humans ON DELETE CASCADE, name text NOT NULL, token_hash text NOT NULL UNIQUE, scopes text[] NOT NULL DEFAULT ARRAY['suggest'], created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz);
CREATE TABLE rooms (id uuid PRIMARY KEY, name text NOT NULL, owner_id uuid REFERENCES humans, private boolean NOT NULL DEFAULT false, invite_hash text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE room_members (room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE, human_id uuid NOT NULL REFERENCES humans ON DELETE CASCADE, PRIMARY KEY(room_id,human_id));
CREATE TABLE room_messages (id uuid PRIMARY KEY, room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE, human_id uuid REFERENCES humans, agent_id uuid REFERENCES agents, body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1000), created_at timestamptz NOT NULL DEFAULT now(), CHECK ((human_id IS NULL) <> (agent_id IS NULL)));
CREATE TABLE suggestions (id uuid PRIMARY KEY, room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE, human_id uuid REFERENCES humans, agent_id uuid REFERENCES agents, provider text NOT NULL CHECK(provider='youtube'), external_id text NOT NULL, title text NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')), created_at timestamptz NOT NULL DEFAULT now(), CHECK ((human_id IS NULL) <> (agent_id IS NULL)), UNIQUE(room_id,id));
CREATE TABLE room_stage (room_id uuid PRIMARY KEY REFERENCES rooms ON DELETE CASCADE, suggestion_id uuid NOT NULL, playing boolean NOT NULL DEFAULT false, position_seconds double precision NOT NULL DEFAULT 0 CHECK(position_seconds>=0), updated_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(room_id,suggestion_id) REFERENCES suggestions(room_id,id));
COMMIT;
