ALTER TABLE term
    ADD original_end date,
    ADD canceled boolean NOT NULL DEFAULT false,
    ADD declined boolean NOT NULL DEFAULT false,
    ADD previous_id text,
    ADD credit_won bigint NOT NULL DEFAULT 0 CHECK (credit_won >= 0),
    ADD UNIQUE (id, assignment_id, subscription_id),
    ADD FOREIGN KEY (previous_id, assignment_id, subscription_id) REFERENCES term (id, assignment_id, subscription_id),
    ADD CHECK (previous_id IS NOT NULL OR credit_won = 0),
    DROP CONSTRAINT term_check2,
    ADD CHECK (starts_on BETWEEN cycle_start AND first_end AND first_end <= coalesce(original_end, ends_on)),
    DROP CONSTRAINT term_assignment_id_subscription_id_daterange_excl,
    ADD EXCLUDE USING gist (assignment_id WITH =, subscription_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
        WHERE (NOT canceled),
    DROP COLUMN charge_won;

-- 기존 약정의 금액은 같은 계산식으로 복원하고 연장할 때 합의한 차액만 제외한다.
ALTER TABLE term ADD charge_won bigint GENERATED ALWAYS AS
    (div(monthly_won::numeric * (30 * months - least(days_late, 30)) + 15, 30) - credit_won) STORED
    CHECK (charge_won >= 0);

CREATE UNIQUE INDEX renewal_credit_once ON term (previous_id) WHERE credit_won > 0;
CREATE UNIQUE INDEX single_renewal ON term (previous_id) WHERE previous_id IS NOT NULL AND NOT canceled;

CREATE TABLE term_change (
    event_id bigint PRIMARY KEY REFERENCES account_event,
    term_id text NOT NULL REFERENCES term,
    kind text NOT NULL CHECK (kind IN ('edit', 'cancel', 'keep', 'credit', 'reopen')),
    reason text NOT NULL CHECK (btrim(reason) <> ''),
    previous_end date,
    new_end date,
    previous_declined boolean,
    declined boolean
);
CREATE INDEX term_history ON term_change (term_id, event_id);

CREATE TABLE invitation_price (
    term_id text PRIMARY KEY REFERENCES term,
    sent_on date NOT NULL,
    amount_won bigint CHECK (amount_won BETWEEN 0 AND 9007199254740991),
    proposed_end date,
    CHECK (proposed_end IS NULL OR amount_won IS NULL)
);

CREATE VIEW adjustment AS
SELECT i.*, t.bill_id, t.canceled, nullif(d.kind, 'reopen') AS decision, d.reason,
       greatest(0, t.charge_won - i.amount_won) AS difference,
       EXISTS (SELECT FROM term n WHERE n.previous_id = t.id AND n.credit_won > 0) AS applied
FROM invitation_price i JOIN term t ON t.id = i.term_id
LEFT JOIN LATERAL (
    SELECT kind, reason FROM term_change
    WHERE term_id = i.term_id AND kind IN ('keep', 'credit', 'reopen')
    ORDER BY event_id DESC LIMIT 1
) d ON true;

CREATE TABLE refund (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    payment_id text NOT NULL REFERENCES payment,
    term_id text REFERENCES invitation_price,
    status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'confirmed', 'sent', 'withdrawn')),
    reason text NOT NULL CHECK (reason IN ('failure', 'withdrawal', 'outage', 'cancel', 'excess', 'delay')),
    requested_at timestamptz NOT NULL,
    due_on date NOT NULL,
    memo text NOT NULL CHECK (btrim(memo) <> ''),
    amount_won bigint NOT NULL CHECK (amount_won BETWEEN 0 AND 9007199254740991),
    used_won bigint NOT NULL DEFAULT 0 CHECK (used_won >= 0),
    fee_won bigint NOT NULL DEFAULT 0 CHECK (fee_won >= 0),
    loss_won bigint CHECK (loss_won >= 0),
    basis text,
    sent_on date,
    withdrawn text,
    CHECK (term_id IS NULL OR reason = 'delay'),
    CHECK (status NOT IN ('confirmed', 'sent') OR amount_won > 0),
    CHECK (fee_won = 0 OR (reason = 'cancel' AND fee_won <= coalesce(loss_won, 0) AND btrim(coalesce(basis, '')) <> '')),
    CHECK ((status = 'sent') = (sent_on IS NOT NULL)),
    CHECK ((status = 'withdrawn') = (withdrawn IS NOT NULL))
);
CREATE INDEX payment_refunds ON refund (payment_id);
CREATE UNIQUE INDEX pending_refund ON refund (payment_id) WHERE status IN ('requested', 'confirmed');
CREATE UNIQUE INDEX delay_refund ON refund (term_id) WHERE term_id IS NOT NULL AND status <> 'withdrawn';

CREATE VIEW payment_balance AS
SELECT p.*, p.actual_won - coalesce((SELECT sum(amount_won) FROM refund
                                    WHERE payment_id = p.id AND status = 'sent'), 0) AS balance,
       coalesce((SELECT sum(difference) FROM adjustment WHERE bill_id = p.bill_id AND decision = 'credit'), 0) AS credits,
       EXISTS (SELECT FROM refund WHERE payment_id = p.id AND status IN ('requested', 'confirmed')) AS pending
FROM payment p;

CREATE VIEW latest_term AS
SELECT t.*, s.starts_on AS supply_start, s.through_date,
       CASE WHEN s.cycle = 1 THEN s.billing_anchor ELSE s.starts_on END AS anchor,
       p.name AS plan_name, p.monthly_won AS price,
       a.released_at IS NULL AND h.active AND s.sharing AND s.verified AND NOT p.workspace
           AND m.archived_at IS NULL AND m.account_status = 'active' AS available
FROM term t JOIN assignment a ON a.id = t.assignment_id
JOIN sharing h ON h.family_id = t.family_id AND h.subscription_id = t.subscription_id
JOIN subscription_schedule s ON s.id = t.subscription_id
JOIN plan p ON p.id = s.plan_id LEFT JOIN managed_account m ON m.id = s.account_id
WHERE NOT t.canceled AND NOT EXISTS (
    SELECT FROM term n WHERE n.assignment_id = t.assignment_id AND n.subscription_id = t.subscription_id
    AND NOT n.canceled AND n.ends_on > t.ends_on
);
