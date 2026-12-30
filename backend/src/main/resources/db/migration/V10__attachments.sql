CREATE TABLE attachment (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    subscription_id text NOT NULL,
    account_id bigint NOT NULL REFERENCES managed_account ON DELETE CASCADE,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 255),
    media_type text NOT NULL CHECK (media_type IN ('application/pdf', 'image/jpeg', 'image/png')),
    content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 10485760),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (subscription_id, account_id) REFERENCES subscription (id, account_id)
);

CREATE UNIQUE INDEX attachment_once ON attachment (subscription_id, name, sha256(content));
CREATE INDEX attachment_owner ON attachment (account_id);
