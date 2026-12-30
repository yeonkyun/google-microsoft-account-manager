CREATE TABLE family (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    provider text NOT NULL,
    owner_id bigint NOT NULL UNIQUE,
    name text NOT NULL CHECK (btrim(name) <> ''),
    capacity bigint NOT NULL CHECK (capacity BETWEEN 1 AND 9007199254740991),
    extra bigint CHECK (extra BETWEEN 0 AND capacity),
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, owner_id),
    FOREIGN KEY (owner_id, provider) REFERENCES account_ref (id, provider)
);

ALTER TABLE subscription ADD UNIQUE (id, account_id);

CREATE TABLE sharing (
    family_id text NOT NULL,
    owner_id bigint NOT NULL,
    subscription_id text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    position integer NOT NULL DEFAULT 0,
    PRIMARY KEY (family_id, subscription_id),
    FOREIGN KEY (family_id, owner_id) REFERENCES family (id, owner_id),
    FOREIGN KEY (subscription_id, owner_id) REFERENCES subscription (id, account_id)
);

-- 첫 배정 때 자리를 만들고 반환한 뒤에도 이력의 참조를 유지한다.
CREATE TABLE seat (
    family_id text NOT NULL REFERENCES family,
    seat_no bigint NOT NULL CHECK (seat_no > 0),
    PRIMARY KEY (family_id, seat_no)
);

CREATE TABLE assignment (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    family_id text NOT NULL,
    seat_no bigint NOT NULL,
    label text NOT NULL CHECK (btrim(label) <> ''),
    email text NOT NULL DEFAULT '',
    status text NOT NULL CHECK (status IN ('ready', 'sent', 'joined', 'expired', 'failed', 'released')),
    created_at timestamptz NOT NULL DEFAULT now(),
    released_at timestamptz,
    UNIQUE (id, family_id),
    FOREIGN KEY (family_id, seat_no) REFERENCES seat,
    CHECK ((status = 'released') = (released_at IS NOT NULL)),
    CHECK (email <> '' OR status IN ('ready', 'released'))
);

CREATE UNIQUE INDEX occupied_seat ON assignment (family_id, seat_no) WHERE released_at IS NULL;
CREATE UNIQUE INDEX occupied_email ON assignment (family_id, lower(email)) WHERE released_at IS NULL AND email <> '';
CREATE INDEX family_history ON assignment (family_id, created_at);

CREATE VIEW family_usage AS
SELECT f.*, count(a.id) AS used, coalesce(max(a.seat_no), 0) AS last_seat
FROM family f LEFT JOIN assignment a ON a.family_id = f.id AND a.released_at IS NULL
GROUP BY f.id;

CREATE TABLE invitation (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assignment_id text NOT NULL REFERENCES assignment,
    status text NOT NULL CHECK (status IN ('ready', 'sent', 'joined', 'expired', 'failed', 'released')),
    email text NOT NULL,
    previous text,
    reason text,
    confirmation text,
    sent_on date,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, assignment_id),
    CHECK ((status = 'sent') = (sent_on IS NOT NULL)),
    CHECK (previous IS NULL OR (reason IS NOT NULL AND confirmation IS NOT NULL))
);

CREATE INDEX assignment_history ON invitation (assignment_id, id);

CREATE TABLE member_access (
    invitation_id bigint NOT NULL,
    assignment_id text NOT NULL,
    family_id text NOT NULL,
    subscription_id text NOT NULL,
    state text NOT NULL CHECK (state IN ('unknown', 'active', 'off')),
    PRIMARY KEY (invitation_id, subscription_id),
    FOREIGN KEY (invitation_id, assignment_id) REFERENCES invitation (id, assignment_id),
    FOREIGN KEY (assignment_id, family_id) REFERENCES assignment (id, family_id),
    FOREIGN KEY (family_id, subscription_id) REFERENCES sharing
);

CREATE TABLE roster (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    subscription_id text NOT NULL REFERENCES subscription,
    label text NOT NULL CHECK (btrim(label) <> ''),
    email text NOT NULL CHECK (btrim(email) <> ''),
    role text NOT NULL CHECK (btrim(role) <> ''),
    pending boolean NOT NULL,
    tier_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    -- 구독 수정 시 같은 트랜잭션에서 등급을 다시 삽입한다.
    FOREIGN KEY (subscription_id, tier_id) REFERENCES tier DEFERRABLE INITIALLY DEFERRED
);

CREATE UNIQUE INDEX roster_email ON roster (subscription_id, lower(email));
