package com.example.orbit.subscription;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.Currency;
import java.util.List;

import com.example.orbit.account.AccountRegistry;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class PlanCatalog {
    public record Plan(String id, String platformId, String name, String currency, String cost, long monthlyWon, int cycle,
                String mode, boolean workspace, boolean perSeat, @JsonInclude(JsonInclude.Include.NON_NULL) String pendingSeats,
                List<String> reminderIds, int version, int accountCount, boolean hasSubscriptions) {}

    public static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;
    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;

    PlanCatalog(JdbcTemplate jdbc, AccountRegistry registry) {
        this.jdbc = jdbc;
        this.registry = registry;
    }

    public static boolean safeInteger(Object number) {
        return number instanceof Integer i && i >= 0 || number instanceof Long l && l >= 0 && l <= MAX_SAFE_INTEGER;
    }

    public static boolean validCost(String amount, String currency) {
        if (amount == null || !amount.matches("[0-9]+(\\.[0-9]+)?")) return false;
        try {
            var value = new BigDecimal(amount);
            return value.scale() <= Currency.getInstance(currency).getDefaultFractionDigits()
                    && value.unscaledValue().compareTo(BigInteger.valueOf(MAX_SAFE_INTEGER)) <= 0;
        } catch (IllegalArgumentException error) {
            return false;
        }
    }

    List<Plan> load(String provider, String id) {
        return jdbc.query("""
                SELECT p.*, count(s.id) > 0 AS referenced,
                    count(DISTINCT s.account_id) FILTER (WHERE ?::date <@ s.active_period) AS accounts,
                    ARRAY(SELECT reminder_id FROM plan_reminder WHERE plan_id = p.id ORDER BY position) AS reminders
                FROM plan p LEFT JOIN subscription s ON s.plan_id = p.id
                WHERE p.provider = ? AND (?::text IS NULL OR p.id = ?)
                GROUP BY p.id ORDER BY p.created_at, p.id
                """, (row, i) -> new Plan(row.getString("id"), provider, row.getString("name"), row.getString("currency"),
                row.getString("cost"), row.getLong("monthly_won"), row.getInt("cycle"), row.getString("sharing_mode"),
                row.getBoolean("workspace"), row.getBoolean("per_seat"), row.getString("pending_seats"),
                List.of((String[]) row.getArray("reminders").getArray()), row.getInt("version"), row.getInt("accounts"),
                row.getBoolean("referenced")), registry.today(), provider, id, id);
    }
}
