CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

CREATE TABLE channel (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name text NOT NULL CHECK (btrim(name) <> ''),
    label text NOT NULL CHECK (btrim(label) <> ''),
    kind text NOT NULL CHECK (kind IN ('text', 'tel', 'email')),
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    position bigint GENERATED ALWAYS AS IDENTITY
);
CREATE UNIQUE INDEX channel_name ON channel (lower(btrim(name)));

INSERT INTO channel (id, name, label, kind) VALUES
    ('kakao', '카카오톡 일반채팅', '카카오톡 닉네임', 'text'),
    ('open', '카카오톡 오픈채팅', '오픈채팅 닉네임', 'text'),
    ('sms', '문자 메시지', '전화번호', 'tel'),
    ('email', '이메일', '연락용 이메일', 'email'),
    ('market', '중고나라 채팅', '중고나라 닉네임', 'text');

CREATE TABLE buyer (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    provider text NOT NULL REFERENCES platform,
    payer text NOT NULL CHECK (btrim(payer) <> ''),
    memo text NOT NULL DEFAULT '',
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    UNIQUE (id, provider)
);

CREATE TABLE contact (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    buyer_id text NOT NULL REFERENCES buyer,
    channel_id text NOT NULL REFERENCES channel,
    value text NOT NULL CHECK (btrim(value) <> ''),
    is_primary boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (buyer_id, channel_id, value)
);
CREATE UNIQUE INDEX primary_contact ON contact (buyer_id) WHERE is_primary;

ALTER TABLE family ADD UNIQUE (id, provider);
ALTER TABLE assignment
    ADD buyer_id text,
    ADD buyer_provider text,
    ADD CHECK ((buyer_id IS NULL) = (buyer_provider IS NULL)),
    ADD FOREIGN KEY (buyer_id, buyer_provider) REFERENCES buyer (id, provider),
    ADD FOREIGN KEY (family_id, buyer_provider) REFERENCES family (id, provider),
    ADD UNIQUE (id, buyer_id, family_id);

CREATE TABLE bill (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    buyer_id text NOT NULL,
    provider text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (buyer_id, provider) REFERENCES buyer (id, provider),
    UNIQUE (id, buyer_id),
    UNIQUE (id, buyer_id, provider)
);

CREATE TABLE term (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    bill_id text NOT NULL,
    buyer_id text NOT NULL,
    provider text NOT NULL,
    assignment_id text NOT NULL,
    family_id text NOT NULL,
    subscription_id text NOT NULL,
    name text NOT NULL CHECK (btrim(name) <> ''),
    starts_on date NOT NULL,
    ends_on date NOT NULL CHECK (ends_on >= starts_on),
    months integer NOT NULL CHECK (months BETWEEN 1 AND 12),
    monthly_won bigint NOT NULL CHECK (monthly_won BETWEEN 0 AND 9007199254740991 / months),
    cycle_start date NOT NULL,
    first_end date NOT NULL CHECK (starts_on BETWEEN cycle_start AND first_end AND first_end <= ends_on),
    basis date CHECK (basis BETWEEN cycle_start AND first_end),
    days_late integer NOT NULL CHECK (days_late = coalesce(basis - cycle_start, 0)),
    charge_won bigint GENERATED ALWAYS AS
        (div(monthly_won::numeric * (30 * months - least(days_late, 30)) + 15, 30)) STORED,
    position integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (bill_id, buyer_id, provider) REFERENCES bill (id, buyer_id, provider),
    FOREIGN KEY (assignment_id, buyer_id, family_id) REFERENCES assignment (id, buyer_id, family_id),
    FOREIGN KEY (family_id, subscription_id) REFERENCES sharing,
    FOREIGN KEY (subscription_id, provider) REFERENCES subscription (id, provider),
    EXCLUDE USING gist (assignment_id WITH =, subscription_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
);
CREATE INDEX term_bill ON term (bill_id);
CREATE INDEX term_family ON term (family_id, ends_on);
CREATE INDEX term_subscription ON term (subscription_id, ends_on);

CREATE TABLE payment (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    buyer_id text NOT NULL REFERENCES buyer,
    bill_id text UNIQUE,
    payer text NOT NULL CHECK (btrim(payer) <> ''),
    actual_won bigint NOT NULL CHECK (actual_won BETWEEN 1 AND 9007199254740991),
    paid_on date NOT NULL,
    confirmed_at timestamptz NOT NULL,
    memo text NOT NULL DEFAULT '',
    FOREIGN KEY (bill_id, buyer_id) REFERENCES bill (id, buyer_id)
);
CREATE INDEX payment_buyer ON payment (buyer_id);

CREATE TABLE request_log (
    operator_id bigint NOT NULL REFERENCES operator_user,
    operation text NOT NULL,
    request_key text NOT NULL,
    fingerprint bytea NOT NULL,
    response jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (operator_id, operation, request_key)
);
