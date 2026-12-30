package com.example.orbit.cash;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.billing.Quote;
import com.example.orbit.billing.RequestLog;
import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog;
import com.example.orbit.subscription.Subscriptions;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class CashController {
    record Rate(@JsonInclude(JsonInclude.Include.NON_NULL) String platformId, String currency, String date, Object unit, Object rate) {}
    record Input(String id, String platformId, String subscriptionId, Object version, String due, String date, Object cost,
                 Rate rate, @JsonProperty(required = true) Object won) {}
    record Charge(String id, String platformId, String subscriptionId, String name, String currency, String due, String date,
                  String cost, @JsonInclude(JsonInclude.Include.NON_NULL) Rate rate, Long won) {}
    record Schedule(String name, String currency, int version, LocalDate start, LocalDate next, LocalDate anchor,
                    LocalDate end, int cycle) {}

    private static final RowMapper<Charge> CHARGE = (row, i) -> {
        var currency = row.getString("currency");
        var rate = row.getString("rate") == null ? null : new Rate(null, currency, row.getString("rate_on"),
                row.getInt("unit"), row.getString("rate"));
        return new Charge(row.getString("id"), row.getString("provider"), row.getString("subscription_id"),
                row.getString("name"), currency, row.getString("due_on"), row.getString("paid_on"),
                row.getString("cost"), rate, row.getObject("actual_won", Long.class));
    };

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;
    private final RequestLog requests;

    CashController(JdbcTemplate jdbc, AccountRegistry registry, Activity activity, RequestLog requests) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
        this.requests = requests;
    }

    @GetMapping("/rates")
    List<Rate> rates(@RequestParam String platformId) {
        return jdbc.query("SELECT * FROM forecast_rate WHERE provider = ? ORDER BY currency",
                (row, i) -> new Rate(platformId, row.getString("currency"), row.getString("rate_on"),
                        row.getInt("unit"), row.getString("rate")), platformId);
    }

    @PutMapping("/rates")
    @Transactional
    Rate save(@RequestBody Rate rate) {
        var provider = rate.platformId();
        if (provider == null || provider.isBlank()) throw invalidRate();
        var date = validate(rate, registry.today());
        registry.lockPlatform(provider);
        jdbc.update("""
                INSERT INTO forecast_rate (provider, currency, rate_on, unit, rate) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (provider, currency) DO UPDATE SET rate_on = excluded.rate_on, unit = excluded.unit, rate = excluded.rate
                """, provider, rate.currency(), date, rate.unit(), new BigDecimal((String) rate.rate()));
        activity.record(provider, rate.currency(), "예상 환율", "저장");
        return rate;
    }

    private static LocalDate validate(Rate rate, LocalDate today) {
        var date = Quote.date(rate.date(), CashController::invalidRate);
        if (rate.currency() == null || rate.currency().equals("KRW") || !PlanCatalog.validCost("1", rate.currency())
                || date.isAfter(today) || !(rate.unit() instanceof Integer unit) || !List.of(1, 100, 1000).contains(unit)
                || !(rate.rate() instanceof String value) || !value.matches("[0-9]{1,10}(\\.[0-9]{1,6})?")
                || new BigDecimal(value).signum() == 0) throw invalidRate();
        return date;
    }

    @GetMapping("/charges")
    List<Charge> charges(@RequestParam String platformId) {
        return jdbc.query("SELECT * FROM supplier_charge WHERE provider = ? ORDER BY paid_on DESC, id", CHARGE, platformId);
    }

    @PostMapping("/charges")
    ResponseEntity<Charge> record(@RequestBody Input input, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return requests.once("charge", key, input, Charge.class, () -> {
            if (input.won() != null && !PlanCatalog.safeInteger(input.won())) throw invalid();
            var saved = input.id() == null ? create(input) : confirm(input);
            activity.record(saved.platformId(), saved.id(), "구독비", saved.won() == null ? "결제 기록" : "확정");
            return saved;
        });
    }

    private Charge confirm(Input input) {
        if (input.won() == null || input.subscriptionId() != null || input.version() != null
                || input.date() != null || input.due() != null || input.cost() != null || input.rate() != null) throw invalid();
        var rows = jdbc.query("""
                UPDATE supplier_charge SET actual_won = ? WHERE id = ? AND actual_won IS NULL
                AND (?::text IS NULL OR provider = ?) RETURNING *
                """, CHARGE, input.won(), input.id(), input.platformId(), input.platformId());
        if (rows.isEmpty()) throw conflict();
        return rows.getFirst();
    }

    private Charge create(Input input) {
        if (!(input.version() instanceof Integer version) || version < 0 || input.subscriptionId() == null) throw invalid();
        var id = input.subscriptionId();
        var providers = jdbc.queryForList("SELECT provider FROM subscription WHERE id = ?", String.class, id);
        if (providers.isEmpty()) throw conflict();
        var provider = providers.getFirst();
        if (input.platformId() != null && !provider.equals(input.platformId())) throw invalid();
        registry.lockPlatform(provider);
        var rows = jdbc.query("""
                SELECT p.name, p.currency, s.*
                FROM subscription s JOIN plan p ON p.id = s.plan_id JOIN managed_account a ON a.id = s.account_id
                WHERE s.id = ? FOR UPDATE OF s
                """, (row, i) -> new Schedule(row.getString("name"), row.getString("currency"), row.getInt("version"),
                row.getObject("starts_on", LocalDate.class), row.getObject("next_bill", LocalDate.class),
                row.getObject("billing_anchor", LocalDate.class), row.getObject("ends_on", LocalDate.class),
                row.getInt("cycle")), id);
        if (rows.isEmpty() || rows.getFirst().version() != version) throw conflict();
        var s = rows.getFirst();
        var today = registry.today();
        var date = Quote.date(input.date(), CashController::invalid);
        var due = Quote.date(input.due(), CashController::invalid);
        if (date.isAfter(today) || due.isBefore(s.start()) || due.isAfter(s.next() == null ? today : s.next())
                || s.end() != null && due.isAfter(s.end()) || !(input.cost() instanceof String value)
                || !PlanCatalog.validCost(value, s.currency())) throw invalid();
        var cost = new BigDecimal(value);
        var rate = input.rate();
        LocalDate rateOn = null;
        BigDecimal applied = null;
        if (rate != null) {
            rateOn = validate(rate, today);
            if (!rate.currency().equals(s.currency()) || rate.platformId() != null && !provider.equals(rate.platformId())) throw invalid();
            applied = new BigDecimal((String) rate.rate());
            var estimated = cost.multiply(applied).divide(BigDecimal.valueOf((int) rate.unit()), 0, RoundingMode.HALF_UP);
            if (estimated.compareTo(BigDecimal.valueOf(PlanCatalog.MAX_SAFE_INTEGER)) > 0) throw invalid();
        }
        var anchor = Subscriptions.billingAnchor(s.anchor(), s.cycle(), s.next());
        var period = Quote.cycle(s.start(), anchor, due, s.cycle());
        var end = period.end(1);
        // 기준일을 수정했어도 현재 회차 안에 이미 기록한 결제가 있으면 중복이다.
        var saved = jdbc.query("""
                INSERT INTO supplier_charge (provider, subscription_id, name, currency, cost, cycle_start, due_on,
                    paid_on, rate_on, unit, rate, actual_won)
                SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                WHERE NOT EXISTS (SELECT FROM supplier_charge WHERE subscription_id = ? AND due_on BETWEEN ? AND ?)
                ON CONFLICT DO NOTHING RETURNING *
                """, CHARGE, provider, id, s.name(), s.currency(), cost, period.start(), due, date, rateOn,
                rate == null ? null : rate.unit(), applied, input.won(), id, period.start(), end);
        if (saved.isEmpty()) throw conflict();
        if (due.equals(s.next())) {
            var next = end.plusDays(1);
            if (next.getYear() > 9999) throw invalid();
            jdbc.update("""
                    UPDATE subscription SET next_bill = ?, billing_anchor = ?, version = version + 1,
                        paid_through = CASE WHEN deal = 'regular' OR next_bill <= benefit_end
                            THEN greatest(paid_through, least(?::date, ends_on, benefit_end)) ELSE paid_through END
                    WHERE id = ?
                    """, next, anchor, end, id);
        }
        return saved.getFirst();
    }

    private static ApiProblem invalidRate() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_RATE", "환율, 고시 단위와 기준일을 확인하세요.");
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_COST", "대상 회차, 결제일, 원화 금액과 환율을 확인하세요.");
    }

    private static ApiProblem conflict() {
        return new ApiProblem(HttpStatus.CONFLICT, "CHARGE_CONFLICT", "이미 처리했거나 구독이 변경됐습니다. 내역을 다시 확인하세요.");
    }
}
