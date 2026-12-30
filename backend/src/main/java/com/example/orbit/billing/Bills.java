package com.example.orbit.billing;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;

import com.example.orbit.shared.ApiProblem;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Service;

@Service
public class Bills {
    private final JdbcTemplate jdbc;

    Bills(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean current(String family, List<Quote> lines) {
        var requests = new HashMap<String, Quote>();
        for (var line : lines) requests.put(line.subscriptionId(), line);
        var verified = jdbc.query("""
                SELECT s.id, s.starts_on, s.through_date, p.name, p.monthly_won,
                    CASE WHEN s.cycle = 1 THEN s.billing_anchor ELSE s.starts_on END AS anchor,
                    h.active AND s.sharing AND s.verified AND NOT p.workspace AS available
                FROM sharing h JOIN subscription_schedule s ON s.id = h.subscription_id
                JOIN plan p ON p.id = s.plan_id
                WHERE h.family_id = ? AND s.id = ANY(?)
                """, (row, i) -> {
            var request = requests.get(row.getString("id"));
            return row.getBoolean("available") && request.equals(Quote.calculate(request, row.getString("name"),
                    row.getLong("monthly_won"), row.getObject("starts_on", LocalDate.class),
                    row.getObject("anchor", LocalDate.class), row.getObject("through_date", LocalDate.class)));
        }, family, new SqlArrayValue("text", requests.keySet().toArray()));
        if (verified.size() != lines.size()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_LINES", "선택한 그룹의 구독을 확인하세요.");
        }
        return !verified.contains(false);
    }

    public String create(String provider, String buyer, String payer, String family, String assignment, List<Quote> lines) {
        var bill = jdbc.queryForObject("INSERT INTO bill (buyer_id, provider, expected_payer) VALUES (?, ?, ?) RETURNING id",
                String.class, buyer, provider, payer);
        var batch = new ArrayList<Object[]>();
        for (var line : lines) {
            batch.add(new Object[]{bill, buyer, provider, assignment, family, line.subscriptionId(), line.name(),
                    Quote.date(line.start()), Quote.date(line.end()), line.months(), line.monthlyWon(),
                    Quote.date(line.cycleStart()), Quote.date(line.firstEnd()),
                    line.basis().equals("full") ? null : Quote.date(line.basis()), line.days(), batch.size()});
        }
        jdbc.batchUpdate("""
                INSERT INTO term (bill_id, buyer_id, provider, assignment_id, family_id, subscription_id, name,
                    starts_on, ends_on, months, monthly_won, cycle_start, first_end, basis, days_late, position)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, batch);
        return bill;
    }
}
