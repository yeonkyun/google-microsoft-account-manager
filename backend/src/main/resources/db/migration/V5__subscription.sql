CREATE TABLE reminder (
    provider text NOT NULL REFERENCES platform,
    id text NOT NULL DEFAULT gen_random_uuid()::text,
    kind text NOT NULL DEFAULT 'custom' CHECK (kind IN ('buyer', 'billing', 'trial', 'benefit', 'custom')),
    name text NOT NULL CHECK (btrim(name) <> ''),
    days integer NOT NULL CHECK (days >= 0),
    active boolean NOT NULL DEFAULT true,
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, id),
    UNIQUE (provider, name),
    CHECK (kind = 'custom' OR id = kind)
);

CREATE VIEW default_reminder AS
SELECT p.id AS provider, r.kind AS id, r.kind, r.name, r.days
FROM platform p CROSS JOIN (VALUES
    ('buyer', '구매자 만료', 7), ('billing', '다음 결제', 3),
    ('trial', '무료 체험 종료', 7), ('benefit', '학생 혜택 종료', 30)
) AS r(kind, name, days);

INSERT INTO reminder (provider, id, kind, name, days) SELECT * FROM default_reminder;

CREATE FUNCTION add_platform_reminders() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO reminder (provider, id, kind, name, days) SELECT * FROM default_reminder WHERE provider = NEW.id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER platform_reminders AFTER INSERT ON platform
FOR EACH ROW EXECUTE FUNCTION add_platform_reminders();

CREATE TABLE plan (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    provider text NOT NULL REFERENCES platform,
    name text NOT NULL CHECK (btrim(name) <> ''),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    cost numeric NOT NULL CHECK (cost BETWEEN 0 AND 9007199254740991),
    monthly_won bigint NOT NULL CHECK (monthly_won BETWEEN 0 AND 9007199254740991),
    cycle integer NOT NULL CHECK (cycle IN (1, 12)),
    sharing_mode text NOT NULL CHECK (sharing_mode IN ('none', 'group', 'member')),
    workspace boolean NOT NULL,
    per_seat boolean NOT NULL,
    pending_seats text CHECK (pending_seats IN ('send', 'accept')),
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, provider),
    CHECK (workspace = (pending_seats IS NOT NULL)),
    CHECK (NOT workspace OR sharing_mode = 'member'),
    CHECK (NOT per_seat OR workspace)
);

CREATE UNIQUE INDEX plan_name ON plan (provider, lower(btrim(name)), currency);

CREATE TABLE plan_reminder (
    plan_id text NOT NULL,
    provider text NOT NULL,
    reminder_id text NOT NULL CHECK (reminder_id <> 'buyer'),
    position integer NOT NULL,
    PRIMARY KEY (plan_id, reminder_id),
    FOREIGN KEY (plan_id, provider) REFERENCES plan (id, provider),
    FOREIGN KEY (provider, reminder_id) REFERENCES reminder (provider, id)
);

CREATE TABLE subscription (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    provider text NOT NULL,
    account_id bigint NOT NULL,
    plan_id text NOT NULL,
    starts_on date NOT NULL,
    paid_through date NOT NULL CHECK (paid_through >= starts_on),
    next_bill date CHECK (next_bill >= starts_on),
    billing_anchor date NOT NULL CHECK (billing_anchor >= starts_on),
    maintain_until date CHECK (maintain_until >= starts_on),
    ends_on date CHECK (ends_on >= starts_on),
    cycle integer NOT NULL CHECK (cycle IN (1, 12)),
    cost numeric NOT NULL CHECK (cost BETWEEN 0 AND 9007199254740991),
    deal text NOT NULL CHECK (deal IN ('regular', 'trial', 'student')),
    benefit_end date CHECK (benefit_end IS NULL OR (benefit_end >= starts_on AND deal <> 'regular')),
    sharing boolean NOT NULL,
    verified boolean NOT NULL,
    workspace_name text,
    version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    active_period daterange GENERATED ALWAYS AS (daterange(starts_on, ends_on, '[]')) STORED,
    UNIQUE (id, provider),
    FOREIGN KEY (account_id, provider) REFERENCES account_ref (id, provider),
    FOREIGN KEY (plan_id, provider) REFERENCES plan (id, provider)
);

CREATE INDEX subscription_account ON subscription (account_id);
CREATE INDEX subscription_plan ON subscription (plan_id);

CREATE VIEW subscription_schedule AS
SELECT s.*, CASE WHEN p.sharing_mode <> 'none' AND (s.deal = 'regular' OR s.benefit_end IS NOT NULL)
                 THEN least(coalesce(s.maintain_until, s.paid_through), s.ends_on, s.benefit_end) END AS through_date
FROM subscription s JOIN plan p ON p.id = s.plan_id;

CREATE TABLE subscription_reminder (
    subscription_id text NOT NULL,
    provider text NOT NULL,
    reminder_id text NOT NULL,
    due_on date NOT NULL,
    PRIMARY KEY (subscription_id, reminder_id),
    FOREIGN KEY (subscription_id, provider) REFERENCES subscription (id, provider),
    FOREIGN KEY (provider, reminder_id) REFERENCES reminder (provider, id)
);

CREATE TABLE tier (
    subscription_id text NOT NULL REFERENCES subscription,
    id text NOT NULL CHECK (btrim(id) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    quantity bigint NOT NULL CHECK (quantity BETWEEN 1 AND 9007199254740991),
    cost numeric NOT NULL CHECK (cost BETWEEN 0 AND 9007199254740991),
    position integer NOT NULL,
    PRIMARY KEY (subscription_id, id),
    UNIQUE (subscription_id, name)
);
