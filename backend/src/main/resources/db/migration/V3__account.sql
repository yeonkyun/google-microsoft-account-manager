ALTER TABLE platform ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE account_ref (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider text NOT NULL REFERENCES platform,
    UNIQUE (id, provider)
);

CREATE TABLE managed_account (
    id bigint PRIMARY KEY,
    provider text NOT NULL,
    email text NOT NULL CHECK (btrim(email) <> ''),
    display_name text,
    country text,
    recovery_email text,
    phone text,
    memo text,
    allow_new boolean NOT NULL DEFAULT true,
    account_status text NOT NULL DEFAULT 'unverified'
        CHECK (account_status IN ('unverified', 'active', 'verification', 'recovery', 'suspended')),
    checked_at timestamptz,
    archived_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    FOREIGN KEY (id, provider) REFERENCES account_ref (id, provider),
    UNIQUE (id, provider)
);

CREATE UNIQUE INDEX service_email ON managed_account (provider, lower(btrim(email)));

CREATE TABLE account_event (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    operator_id bigint NOT NULL REFERENCES operator_user,
    provider text NOT NULL REFERENCES platform,
    account_id bigint,
    target text,
    item text NOT NULL,
    action text NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((account_id IS NULL) <> (target IS NULL)),
    FOREIGN KEY (account_id, provider) REFERENCES account_ref (id, provider)
);

CREATE INDEX activity_by_platform ON account_event (provider, occurred_at DESC, id DESC);
