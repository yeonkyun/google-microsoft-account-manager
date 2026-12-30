CREATE TABLE platform (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name text NOT NULL CHECK (name ~ '[^[:space:]]')
);

CREATE UNIQUE INDEX platform_name ON platform (lower(btrim(name)));

INSERT INTO platform (id, name) VALUES
    ('google', 'Google'),
    ('microsoft', 'Microsoft');
