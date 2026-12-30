CREATE TABLE operator_user (
    id bigint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    email text NOT NULL CHECK (btrim(email) <> ''),
    password_hash text NOT NULL CHECK (password_hash <> ''),
    totp_key bytea,
    last_totp_step bigint,
    CHECK ((totp_key IS NULL) = (last_totp_step IS NULL))
);
