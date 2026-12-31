package com.example.orbit.billing;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

import com.example.orbit.buyer.Buyers;
import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
public class Adjustments {
    record Decision(Object version, @NotBlank String termId, @NotBlank String kind, Object agreed, @Size(max = 300) String memo) {}

    private final JdbcTemplate jdbc;
    private final Buyers buyers;
    private final RequestLog requests;

    Adjustments(JdbcTemplate jdbc, Buyers buyers, RequestLog requests) {
        this.jdbc = jdbc;
        this.buyers = buyers;
        this.requests = requests;
    }

    public void firstSend(String buyer, String assignment, LocalDate sent) {
        jdbc.query("""
                SELECT t.*, s.starts_on AS supply_start, s.through_date,
                    CASE WHEN s.cycle = 1 THEN s.billing_anchor ELSE s.starts_on END AS anchor
                FROM term t JOIN subscription_schedule s ON s.id = t.subscription_id
                WHERE t.assignment_id = ? AND NOT t.canceled AND t.previous_id IS NULL AND t.starts_on <> ?
                """, row -> {
            var cycle = row.getObject("cycle_start", LocalDate.class);
            var months = row.getInt("months");
            Long amount = null;
            LocalDate proposed = null;
            if (sent.isBefore(cycle) || sent.isAfter(row.getObject("first_end", LocalDate.class))) {
                var start = row.getObject("supply_start", LocalDate.class);
                var limit = row.getObject("through_date", LocalDate.class);
                if (!sent.isBefore(start) && limit != null) {
                    var next = Quote.cycle(start, row.getObject("anchor", LocalDate.class), sent);
                    while (months > 0 && next.end(months).isAfter(limit)) months--;
                    if (months > 0) proposed = next.end(months);
                }
            } else {
                if (!row.getObject("starts_on", LocalDate.class).equals(row.getObject("basis", LocalDate.class))) return;
                amount = Quote.prorated(row.getLong("monthly_won"), months, ChronoUnit.DAYS.between(cycle, sent));
                if (amount == row.getLong("charge_won")) return;
            }
            jdbc.update("""
                    INSERT INTO invitation_price (term_id, sent_on, amount_won, proposed_end) VALUES (?, ?, ?, ?)
                    """, row.getString("id"), sent, amount, proposed);
        }, assignment, sent);
        jdbc.update("UPDATE buyer SET version = version + 1 WHERE id = ?", buyer);
    }

    @PostMapping("/api/v1/buyers/{id}/adjustments")
    ResponseEntity<Terms.Changed> decide(@PathVariable String id, @Valid @RequestBody Decision input,
                                         @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return requests.once("adjustment", key, List.of(id, input), Terms.Changed.class, () -> {
            var buyer = buyers.lock(id, input.version());
            var invalid = new ApiProblem(HttpStatus.CONFLICT, "CHECK_ADJUSTMENT", "차액과 합의 내용, 연장 및 환불 내역을 다시 확인하세요.");
            if (!Boolean.TRUE.equals(input.agreed()) || input.memo() == null || input.memo().isBlank()
                    || input.memo().contains("\0")) throw invalid;
            record Change(String decision, boolean applied, boolean eligible) {}
            var rows = jdbc.query("""
                    SELECT a.decision, a.applied, NOT t.declined AND NOT p.pending AND a.difference > 0
                        AND a.difference <= p.balance - p.credits AS eligible
                    FROM adjustment a JOIN bill b ON b.id = a.bill_id
                    LEFT JOIN latest_term t ON t.id = a.term_id
                    LEFT JOIN payment_balance p ON p.bill_id = a.bill_id
                    WHERE a.term_id = ? AND b.buyer_id = ? AND NOT a.canceled
                    AND NOT EXISTS (SELECT FROM refund WHERE term_id = a.term_id AND status <> 'withdrawn')
                    """, (row, i) -> new Change(row.getString("decision"), row.getBoolean("applied"),
                    row.getBoolean("eligible")), input.termId(), id);
            if (rows.isEmpty()) throw invalid;
            var current = rows.getFirst();
            String action = switch (input.kind()) {
                case "credit" -> current.decision() == null && current.eligible() ? "다음 연장 차감" : null;
                case "keep" -> current.decision() == null ? "협의 완료" : null;
                case "reopen" -> current.decision() != null && !current.applied() ? "처리 결정 취소" : null;
                default -> null;
            };
            if (action == null) throw invalid;
            var event = buyers.changed(buyer, "초대 차액", action);
            jdbc.update("""
                    INSERT INTO term_change (event_id, term_id, kind, reason) VALUES (?, ?, ?, ?)
                    """, event, input.termId(), input.kind(), input.memo().strip());
            return new Terms.Changed(buyer.version() + 1);
        });
    }
}
