package com.example.orbit.subscription;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Currency;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog.Plan;
import com.example.orbit.subscription.Subscriptions.Subscription;
import com.example.orbit.subscription.Subscriptions.Tier;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/subscriptions")
class SubscriptionController {
    // 문자열 "true"를 공급 권한 확인으로 해석하지 않도록 JSON 원래 자료형을 검사한다.
    record Input(@NotBlank String platformId, @NotBlank String accountId, @NotBlank String planId, Object planVersion, Object version,
                 @NotBlank String start, @NotBlank String paidThrough, String nextBill, String maintainUntil,
                 String endsOn, @NotBlank String deal, String benefitEnd, Object cycle, Object cost, Object sharing,
                 Object verified, @NotNull Map<String, String> custom, String workspaceName, List<Tier> tiers) {}
    record Existing(String accountId, String planId, int version, LocalDate start, LocalDate end, int cycle, LocalDate anchor) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final PlanCatalog catalog;
    private final Subscriptions subscriptions;
    private final Activity activity;

    SubscriptionController(JdbcTemplate jdbc, AccountRegistry registry, PlanCatalog catalog,
                           Subscriptions subscriptions, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.catalog = catalog;
        this.subscriptions = subscriptions;
        this.activity = activity;
    }

    @GetMapping
    List<Subscription> list(@RequestParam String platformId) {
        return subscriptions.list(platformId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Subscription create(@Valid @RequestBody Input input) {
        return save(null, input);
    }

    @PatchMapping("/{id}")
    @Transactional
    Subscription update(@PathVariable String id, @Valid @RequestBody Input input) {
        return save(id, input);
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_SUBSCRIPTION", "관리 계정, 요금제, 비용과 일정 순서를 확인하세요.");
    }

    private static LocalDate date(String value, LocalDate start) {
        if (value == null || value.isEmpty()) return null;
        try {
            var date = LocalDate.parse(value);
            if (value.length() != 10 || date.getYear() < 1 || date.isBefore(start)) throw invalid();
            return date;
        } catch (DateTimeParseException error) {
            throw invalid();
        }
    }

    private Existing existing(String id, Input input) {
        if (id == null) return null;
        if (!(input.version() instanceof Integer)) throw invalid();
        var rows = jdbc.query("""
                SELECT account_id, plan_id, version, starts_on, ends_on, cycle, billing_anchor
                FROM subscription WHERE id = ? AND provider = ? FOR UPDATE
                """, (row, i) -> new Existing(row.getString("account_id"), row.getString("plan_id"), row.getInt("version"),
                row.getObject("starts_on", LocalDate.class), row.getObject("ends_on", LocalDate.class),
                row.getInt("cycle"), row.getObject("billing_anchor", LocalDate.class)),
                id, input.platformId());
        if (rows.isEmpty() || !input.version().equals(rows.getFirst().version())) {
            throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "구독 일정이 변경되었습니다.");
        }
        var current = rows.getFirst();
        if (!current.accountId().equals(input.accountId()) || !current.planId().equals(input.planId())) throw invalid();
        return current;
    }

    private static LocalDate billingAnchor(Existing current, LocalDate start, int cycle, LocalDate next) {
        var anchor = current != null && current.start().equals(start) && current.cycle() == cycle
                && (next == null || !next.isBefore(current.anchor())) ? current.anchor() : start;
        return Subscriptions.billingAnchor(anchor, cycle, next);
    }

    private Subscription save(String id, Input input) {
        var provider = input.platformId();
        registry.lockPlatform(provider);
        var current = existing(id, input);
        var owners = jdbc.queryForList("""
                SELECT id FROM managed_account WHERE provider = ? AND id::text = ? AND (? OR archived_at IS NULL)
                """, Long.class, provider, input.accountId(), current != null);
        var plans = catalog.load(provider, input.planId());
        if (owners.isEmpty() || plans.isEmpty() || !(input.cycle() instanceof Integer cycle) || (cycle != 1 && cycle != 12)
                || !List.of("regular", "trial", "student").contains(input.deal())) throw invalid();
        var plan = plans.getFirst();
        if (!(input.planVersion() instanceof Integer version) || version < 0) throw invalid();
        if (version != plan.version()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "요금제가 변경됐습니다. 최신 정보를 확인한 뒤 다시 저장하세요.");
        }
        if (!(input.sharing() instanceof Boolean sharing) || !(input.verified() instanceof Boolean confirmed)
                || sharing && (plan.workspace() || plan.mode().equals("none"))) throw invalid();
        var start = date(input.start(), LocalDate.MIN);
        var paid = date(input.paidThrough(), start);
        var next = date(input.nextBill(), start);
        if (current != null && next != null && jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM supplier_charge WHERE subscription_id = ? AND due_on >= ?)
                """, Boolean.class, id, next)) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CHARGE_CONFLICT", "다음 결제일은 이미 기록한 회차 기준일보다 늦어야 합니다.");
        }
        var anchor = billingAnchor(current, start, cycle, next);
        var maintain = date(input.maintainUntil(), start);
        var end = date(input.endsOn(), start);
        var benefit = date(input.benefitEnd(), start);
        if (input.deal().equals("regular") && benefit != null) throw invalid();
        var workspaceName = plan.workspace() && input.workspaceName() != null ? input.workspaceName().strip() : null;
        var tiers = input.tiers() == null ? List.<Tier>of() : input.tiers();
        if (plan.workspace()) {
            if (tiers.isEmpty() || workspaceName == null || workspaceName.isEmpty() || workspaceName.contains("\0")) throw invalid();
        } else if (!tiers.isEmpty()) throw invalid();
        var cost = cost(input, plan, tiers);
        if (current != null && plan.workspace()) {
            var quantities = new HashMap<String, Long>();
            for (var tier : tiers) quantities.put(tier.id(), tier.count().longValue());
            jdbc.query("""
                    SELECT tier_id, count(*) AS used FROM roster
                    WHERE subscription_id = ? AND tier_id IS NOT NULL GROUP BY tier_id
                    """, row -> {
                if (row.getLong("used") > quantities.getOrDefault(row.getString("tier_id"), 0L)) {
                    throw new ApiProblem(HttpStatus.CONFLICT, "SEATS_IN_USE", "배정 중인 좌석을 먼저 변경하세요.");
                }
            }, id);
        }
        var custom = new HashMap<String, LocalDate>();
        for (var entry : input.custom().entrySet()) {
            var key = entry.getKey();
            if (!plan.reminderIds().contains(key) || List.of("billing", "trial", "benefit").contains(key)) throw invalid();
            var due = date(entry.getValue(), start);
            if (due != null) custom.put(key, due);
        }
        String saved;
        boolean verified = sharing && confirmed;
        if (current == null) {
            saved = jdbc.queryForObject("""
                    INSERT INTO subscription (provider, account_id, plan_id, starts_on, paid_through, next_bill,
                        billing_anchor, maintain_until, ends_on, deal, benefit_end, cycle, cost, sharing, verified, workspace_name)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                    """, String.class, provider, owners.getFirst(), plan.id(), start, paid, next, anchor, maintain, end,
                    input.deal(), benefit, cycle, cost, sharing, verified, workspaceName);
        } else {
            saved = id;
            jdbc.update("""
                    UPDATE subscription SET starts_on = ?, paid_through = ?, next_bill = ?, billing_anchor = ?,
                        maintain_until = ?, ends_on = ?, deal = ?, benefit_end = ?, cycle = ?, cost = ?, sharing = ?,
                        verified = ?, workspace_name = ?, version = version + 1 WHERE id = ?
                    """, start, paid, next, anchor, maintain, end, input.deal(), benefit, cycle, cost, sharing,
                    verified, workspaceName, id);
            if (jdbc.queryForObject("""
                    SELECT EXISTS (
                        SELECT FROM term t JOIN subscription_schedule s ON s.id = t.subscription_id
                        WHERE s.id = ? AND NOT t.canceled AND t.ends_on >= ? AND (NOT s.sharing OR NOT s.verified
                            OR s.through_date IS NULL OR s.through_date < t.ends_on OR s.starts_on > t.starts_on)
                    )
                    """, Boolean.class, id, registry.today())) {
                throw new ApiProblem(HttpStatus.CONFLICT, "LIVE_TERM", "남은 이용 기간과 공유 조건을 먼저 확인하세요.");
            }
            jdbc.update("""
                    DELETE FROM subscription_reminder WHERE subscription_id = ?
                        AND reminder_id IN (SELECT reminder_id FROM plan_reminder WHERE plan_id = ?)
                    """, id, plan.id());
            jdbc.update("DELETE FROM tier WHERE subscription_id = ?", id);
        }
        // 이미 겹친 구독도 기간을 늘리지 않으면 종료하거나 정정할 수 있다.
        boolean extendsPeriod = current == null || start.isBefore(current.start())
                || current.end() != null && (end == null || end.isAfter(current.end()));
        if (provider.equals("google") && extendsPeriod) checkStoragePlans(saved, plan.name());
        if (!custom.isEmpty()) {
            jdbc.batchUpdate("INSERT INTO subscription_reminder (subscription_id, provider, reminder_id, due_on) VALUES (?, ?, ?, ?)",
                    custom.entrySet().stream().map(e -> new Object[]{saved, provider, e.getKey(), e.getValue()}).toList());
        }
        if (!tiers.isEmpty()) {
            var batch = new ArrayList<Object[]>();
            for (var tier : tiers) {
                batch.add(new Object[]{saved, tier.id(), tier.name().strip(), tier.count(),
                        plan.perSeat() ? new BigDecimal(tier.cost()) : BigDecimal.ZERO, batch.size()});
            }
            jdbc.batchUpdate("INSERT INTO tier (subscription_id, id, name, quantity, cost, position) VALUES (?, ?, ?, ?, ?, ?)", batch);
        }
        activity.record(provider, saved, "계정 구독", id == null ? "등록" : "수정");
        return subscriptions.one(catalog.load(provider, plan.id()).getFirst(), saved);
    }

    private static final Pattern STORAGE_PLAN = Pattern.compile("(?i)Google (One|AI Pro)(?: [0-9]+(?:\\.[0-9]+)? ?(?:GB|TB))?");

    private static String storagePlan(String name) {
        var match = STORAGE_PLAN.matcher(name.replaceAll("(?U)\\s+", " "));
        return match.matches() ? match.group(1) : "";
    }

    private void checkStoragePlans(String id, String name) {
        var product = storagePlan(name);
        if (product.isEmpty()) return;
        var other = product.equalsIgnoreCase("One") ? "AI Pro" : "One";
        var plans = jdbc.queryForList("""
                SELECT p.name FROM subscription s
                JOIN subscription o ON o.account_id = s.account_id AND o.provider = s.provider
                    AND o.id <> s.id AND o.active_period && s.active_period
                JOIN plan p ON p.id = o.plan_id WHERE s.id = ?
                """, String.class, id);
        if (plans.stream().map(SubscriptionController::storagePlan).anyMatch(other::equalsIgnoreCase)) {
            throw new ApiProblem(HttpStatus.CONFLICT, "GOOGLE_STORAGE_OVERLAP",
                    "같은 계정에서 Google AI Pro와 Google One의 구독 기간이 겹칩니다. 기존 구독의 실제 종료일 다음 날부터 새 구독을 등록하세요.");
        }
    }

    private static BigDecimal cost(Input input, Plan plan, List<Tier> tiers) {
        var names = new HashSet<String>();
        var ids = new HashSet<String>();
        var total = BigDecimal.ZERO;
        for (var tier : tiers) {
            if (tier == null || tier.id() == null || tier.id().isBlank() || tier.id().contains("\0") || !ids.add(tier.id())
                    || tier.name() == null || tier.name().isBlank() || tier.name().contains("\0") || !names.add(tier.name().strip())
                    || !PlanCatalog.safeInteger(tier.count()) || tier.count().longValue() == 0) throw invalid();
            if (plan.perSeat()) {
                if (!PlanCatalog.validCost(tier.cost(), plan.currency())) throw invalid();
                total = total.add(new BigDecimal(tier.cost()).multiply(BigDecimal.valueOf(tier.count().longValue())));
            }
        }
        var cost = plan.perSeat() ? total.setScale(Currency.getInstance(plan.currency()).getDefaultFractionDigits()).toPlainString()
                : input.cost();
        if (!(cost instanceof String value) || !PlanCatalog.validCost(value, plan.currency())) throw invalid();
        return new BigDecimal(value);
    }
}
