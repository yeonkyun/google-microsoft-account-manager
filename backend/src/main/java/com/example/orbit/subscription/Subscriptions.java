package com.example.orbit.subscription;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.example.orbit.subscription.PlanCatalog.Plan;
import com.fasterxml.jackson.annotation.JsonCreator;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Subscriptions {
    public record Tier(String id, String name, Number count, String cost) {
        @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
        static Tier read(Map<String, Object> input) {
            return new Tier((String) input.get("id"), (String) input.get("name"),
                    (Number) input.get("count"), (String) input.get("cost"));
        }
    }
    public record Staff(String id, String label, String email, String role, String tierId, boolean pending) {}
    public record Subscription(String id, String platformId, String accountId, String planId, int version,
                               String start, String paidThrough, String nextBill, String billingAnchor,
                               String maintainUntil, String endsOn, String deal, String benefitEnd, String through,
                               int cycle, String cost, boolean sharing, boolean verified, Map<String, String> custom,
                               String workspaceName, List<Tier> tiers, List<Staff> team, String email, boolean archived, boolean deleted, Plan plan) {}

    private final JdbcTemplate jdbc;
    private final PlanCatalog catalog;

    Subscriptions(JdbcTemplate jdbc, PlanCatalog catalog) {
        this.jdbc = jdbc;
        this.catalog = catalog;
    }

    public static LocalDate billingAnchor(LocalDate anchor, int cycle, LocalDate next) {
        if (next == null) return anchor;
        if (cycle == 12 && next.getMonth() != anchor.getMonth()) return next;
        return next.getDayOfMonth() == Math.min(anchor.getDayOfMonth(), next.lengthOfMonth()) ? anchor : next;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<Subscription> list(String provider) {
        var plans = catalog.load(provider, null).stream().collect(Collectors.toMap(Plan::id, Function.identity()));
        return load(provider, null, plans);
    }

    Subscription one(Plan plan, String id) {
        return load(plan.platformId(), id, Map.of(plan.id(), plan)).getFirst();
    }

    private List<Subscription> load(String provider, String id, Map<String, Plan> plans) {
        var dates = new HashMap<String, Map<String, String>>();
        jdbc.query("""
                SELECT r.subscription_id, r.reminder_id, r.due_on FROM subscription_reminder r
                JOIN subscription s ON s.id = r.subscription_id
                JOIN plan_reminder p ON p.plan_id = s.plan_id AND p.reminder_id = r.reminder_id
                WHERE r.provider = ? AND (?::text IS NULL OR r.subscription_id = ?)
                """, row -> {
            dates.computeIfAbsent(row.getString("subscription_id"), key -> new LinkedHashMap<>())
                    .put(row.getString("reminder_id"), row.getString("due_on"));
        }, provider, id, id);
        var tiers = new HashMap<String, List<Tier>>();
        jdbc.query("""
                SELECT t.* FROM tier t JOIN subscription s ON s.id = t.subscription_id
                WHERE s.provider = ? AND (?::text IS NULL OR s.id = ?) ORDER BY t.position
                """, row -> {
            tiers.computeIfAbsent(row.getString("subscription_id"), key -> new ArrayList<>())
                    .add(new Tier(row.getString("id"), row.getString("name"), row.getLong("quantity"), row.getString("cost")));
        }, provider, id, id);
        var teams = new HashMap<String, List<Staff>>();
        jdbc.query("""
                SELECT r.* FROM roster r JOIN subscription s ON s.id = r.subscription_id
                WHERE s.provider = ? AND (?::text IS NULL OR s.id = ?) ORDER BY r.created_at, r.id
                """, row -> {
            teams.computeIfAbsent(row.getString("subscription_id"), key -> new ArrayList<>())
                    .add(new Staff(row.getString("id"), row.getString("label"), row.getString("email"),
                            row.getString("role"), Objects.toString(row.getString("tier_id"), ""), row.getBoolean("pending")));
        }, provider, id, id);
        return jdbc.query("""
                SELECT s.*, coalesce(a.email, '삭제된 계정') AS email, a.id IS NULL AS deleted,
                       a.id IS NULL OR a.archived_at IS NOT NULL AS archived
                FROM subscription_schedule s LEFT JOIN managed_account a ON s.account_id = a.id
                WHERE s.provider = ? AND (?::text IS NULL OR s.id = ?) ORDER BY s.created_at, s.id
                """, (row, i) -> {
            var key = row.getString("id");
            var planId = row.getString("plan_id");
            return new Subscription(key, provider, row.getString("account_id"), planId, row.getInt("version"),
                    row.getString("starts_on"), row.getString("paid_through"), Objects.toString(row.getString("next_bill"), ""),
                    row.getString("billing_anchor"), Objects.toString(row.getString("maintain_until"), ""),
                    Objects.toString(row.getString("ends_on"), ""), row.getString("deal"),
                    Objects.toString(row.getString("benefit_end"), ""), Objects.toString(row.getString("through_date"), ""),
                    row.getInt("cycle"), row.getString("cost"), row.getBoolean("sharing"), row.getBoolean("verified"),
                    dates.getOrDefault(key, Map.of()), Objects.toString(row.getString("workspace_name"), ""),
                    tiers.getOrDefault(key, List.of()), teams.getOrDefault(key, List.of()),
                    row.getString("email"), row.getBoolean("archived"), row.getBoolean("deleted"), plans.get(planId));
        }, provider, id, id);
    }
}
