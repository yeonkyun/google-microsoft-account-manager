CREATE TABLE forecast_rate (
    provider text NOT NULL REFERENCES platform,
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$' AND currency <> 'KRW'),
    rate_on date NOT NULL,
    unit integer NOT NULL CHECK (unit IN (1, 100, 1000)),
    rate numeric NOT NULL CHECK (rate > 0 AND rate < 10000000000 AND scale(rate) <= 6),
    PRIMARY KEY (provider, currency)
);

-- 요금제 이름과 환율이 바뀌어도 결제 당시의 원금과 적용 기준을 보존한다.
CREATE TABLE supplier_charge (
    id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
    provider text NOT NULL,
    subscription_id text NOT NULL,
    name text NOT NULL CHECK (btrim(name) <> ''),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    cost numeric NOT NULL CHECK (cost BETWEEN 0 AND 9007199254740991),
    cycle_start date NOT NULL,
    due_on date NOT NULL CHECK (due_on >= cycle_start),
    paid_on date NOT NULL,
    rate_on date,
    unit integer CHECK (unit IN (1, 100, 1000)),
    rate numeric CHECK (rate > 0 AND rate < 10000000000 AND scale(rate) <= 6),
    actual_won bigint CHECK (actual_won BETWEEN 0 AND 9007199254740991),
    CHECK ((rate IS NULL) = (unit IS NULL) AND (rate IS NULL) = (rate_on IS NULL)),
    CHECK (currency <> 'KRW' OR rate IS NULL),
    FOREIGN KEY (subscription_id, provider) REFERENCES subscription (id, provider),
    UNIQUE (subscription_id, cycle_start),
    UNIQUE (subscription_id, due_on)
);

CREATE INDEX charge_history ON supplier_charge (provider, paid_on DESC, id);
