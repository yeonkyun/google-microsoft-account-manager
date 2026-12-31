ALTER TABLE platform
    ADD COLUMN renewal_message text CHECK (renewal_message ~ '[^[:space:]]' AND length(renewal_message) <= 2000),
    ADD COLUMN renewal_message_version integer NOT NULL DEFAULT 0 CHECK (renewal_message_version >= 0);
