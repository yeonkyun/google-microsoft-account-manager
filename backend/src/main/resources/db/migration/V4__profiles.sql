CREATE TABLE profile (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    provider text NOT NULL REFERENCES platform,
    name text NOT NULL CHECK (btrim(name) <> ''),
    kind text NOT NULL CHECK (kind IN ('server', 'local')),
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, provider),
    UNIQUE (provider, kind, name)
);

ALTER TABLE managed_account
    ADD COLUMN checked_profile_id text,
    ADD FOREIGN KEY (checked_profile_id, provider) REFERENCES profile (id, provider);

CREATE VIEW profile_label AS
SELECT id, provider, created_at,
       CASE WHEN count(*) OVER (PARTITION BY provider, name) = 1 THEN name
            WHEN kind = 'server' THEN '서버 · ' || name ELSE '로컬 · ' || name END AS name
FROM profile;

CREATE TABLE profile_member (
    profile_id text NOT NULL,
    provider text NOT NULL,
    account_id bigint NOT NULL,
    position integer NOT NULL CHECK (position > 0),
    PRIMARY KEY (profile_id, account_id),
    UNIQUE (profile_id, position),
    FOREIGN KEY (profile_id, provider) REFERENCES profile (id, provider),
    FOREIGN KEY (account_id, provider) REFERENCES managed_account (id, provider) ON DELETE CASCADE
);

CREATE INDEX profile_member_account ON profile_member (account_id);

-- 보관한 계정의 원래 위치는 남기고 표시할 순번만 다시 센다.
CREATE VIEW profile_position AS
SELECT m.profile_id, m.account_id, a.archived_at, a.email, a.account_status,
       CASE WHEN a.archived_at IS NOT NULL THEN m.position
            ELSE row_number() OVER (PARTITION BY m.profile_id, a.archived_at ORDER BY m.position) END AS slot
FROM profile_member m JOIN managed_account a ON m.account_id = a.id;
