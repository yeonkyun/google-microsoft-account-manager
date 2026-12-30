package com.example.orbit.billing;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.buyer.Buyers;
import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/buyers/{id}")
class Terms {
    record Line(@NotBlank String previous, @NotBlank String start, @NotBlank String end, @NotBlank String name,
                Object months, Object monthlyWon, Object amount, Object credit) {}
    record Renewal(Object version, @NotEmpty List<@NotNull @Valid Line> lines, @Valid Payments.Input payment) {}
    record Saved(String id, String orderId) {}
    record Correction(@NotBlank String id, Object version, String end, Object declined, Object cancel,
                      @Size(max = 300) String reason) {}
    record Changed(int version) {}

    private final JdbcTemplate jdbc;
    private final Buyers buyers;
    private final Payments payments;
    private final RequestLog requests;
    private final AccountRegistry registry;

    Terms(JdbcTemplate jdbc, Buyers buyers, Payments payments, RequestLog requests, AccountRegistry registry) {
        this.jdbc = jdbc;
        this.buyers = buyers;
        this.payments = payments;
        this.requests = requests;
        this.registry = registry;
    }

    @PostMapping("/renewals")
    ResponseEntity<Saved> renew(@PathVariable String id, @Valid @RequestBody Renewal input,
                                @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return requests.once("renewal", key, List.of(id, input), Saved.class, () -> {
            var buyer = buyers.lock(id, input.version());
            var bill = jdbc.queryForObject("""
                    INSERT INTO bill (buyer_id, provider, expected_payer)
                    SELECT id, provider, payer FROM buyer WHERE id = ? RETURNING id
                    """, String.class, id);
            long total = 0;
            var previous = new HashSet<String>();
            for (var line : input.lines()) {
                if (!previous.add(line.previous())) throw changed();
                total += extend(id, bill, line, previous.size() - 1);
                if (!PlanCatalog.safeInteger(total)) throw changed();
            }
            var payment = input.payment();
            if ((payment == null) != (total == 0)) throw changed();
            if (payment != null) {
                if (payment.version() != null || payment.orderId() != null) throw changed();
                payments.record(id, bill, total, payment);
            }
            buyers.changed(buyer, "구매자 연장", payment != null && payment.paymentId() != null ? "기존 입금 연결 및 확정" : "확정");
            return new Saved(id, bill);
        });
    }

    private long extend(String buyer, String bill, Line line, int position) {
        if (!(line.months() instanceof Integer months) || months < 1 || months > 12
                || !PlanCatalog.safeInteger(line.monthlyWon()) || !PlanCatalog.safeInteger(line.credit())
                || !PlanCatalog.safeInteger(line.amount())) throw changed();
        var start = Quote.date(line.start());
        var end = Quote.date(line.end());
        var periods = jdbc.query("""
                SELECT t.supply_start, t.anchor FROM latest_term t LEFT JOIN adjustment a ON a.term_id = t.id
                WHERE t.id = ? AND t.buyer_id = ? AND t.available AND NOT t.declined
                    AND (t.charge_won = 0 OR EXISTS (SELECT FROM payment WHERE bill_id = t.bill_id))
                    AND t.ends_on < ? AND t.supply_start <= ? AND t.through_date >= ?
                    AND t.plan_name = ? AND t.price = ?
                    AND CASE WHEN a.decision = 'credit' AND NOT a.applied THEN a.difference ELSE 0 END = ?
                """, (row, i) -> Quote.cycle(row.getObject("supply_start", LocalDate.class),
                row.getObject("anchor", LocalDate.class), start), line.previous(), buyer, start, start, end,
                line.name(), line.monthlyWon(), line.credit());
        long base = ((Number) line.monthlyWon()).longValue() * months;
        long amount = base - ((Number) line.credit()).longValue();
        if (periods.isEmpty() || !PlanCatalog.safeInteger(base) || amount != ((Number) line.amount()).longValue()) throw changed();
        var period = periods.getFirst();
        if (!period.end(months).equals(end)) throw changed();
        jdbc.update("""
                INSERT INTO term (bill_id, buyer_id, provider, assignment_id, family_id, subscription_id, name, starts_on,
                    ends_on, months, monthly_won, cycle_start, first_end, days_late, position, previous_id, credit_won)
                SELECT ?, buyer_id, provider, assignment_id, family_id, subscription_id, ?, ?, ?, ?, ?, ?, ?, 0, ?, id, ?
                FROM term WHERE id = ?
                """, bill, line.name(), start, end, months, line.monthlyWon(), period.start(), period.end(1),
                position, line.credit(), line.previous());
        return amount;
    }

    @PatchMapping("/terms")
    @Transactional
    Changed edit(@PathVariable String id, @Valid @RequestBody Correction input) {
        var buyer = buyers.lock(id, input.version());
        if (input.reason() == null || input.reason().isBlank() || input.reason().contains("\0")) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "REASON", "변경 사유를 기록하세요.");
        }
        if (input.cancel() != null && !(input.cancel() instanceof Boolean)
                || input.declined() != null && !(input.declined() instanceof Boolean)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "취소와 연장 여부를 확인하세요.");
        }
        var today = registry.today();
        record Before(LocalDate start, LocalDate end, LocalDate limit, boolean declined, boolean unpaid, boolean free, boolean refunded) {}
        var terms = jdbc.query("""
                SELECT t.starts_on, t.ends_on, t.declined,
                    CASE WHEN t.available AND t.supply_start <= t.starts_on THEN t.through_date END AS supply_limit,
                    t.charge_won > 0 AND p.id IS NULL AS unpaid, t.charge_won = 0 AS free,
                    p.balance = 0 AND (t.starts_on >= ? OR EXISTS (SELECT FROM refund
                        WHERE payment_id = p.id AND status = 'sent' AND reason = 'failure')) AS refunded
                FROM latest_term t LEFT JOIN payment_balance p ON p.bill_id = t.bill_id
                WHERE t.id = ? AND t.buyer_id = ?
                """, (row, i) -> new Before(row.getObject("starts_on", LocalDate.class), row.getObject("ends_on", LocalDate.class),
                row.getObject("supply_limit", LocalDate.class), row.getBoolean("declined"), row.getBoolean("unpaid"),
                row.getBoolean("free"), row.getBoolean("refunded")), today, input.id(), id);
        if (terms.isEmpty()) throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "최근 이용 내역을 다시 확인하세요.");
        var before = terms.getFirst();
        boolean cancel = Boolean.TRUE.equals(input.cancel());
        boolean declined = cancel ? before.declined() : Boolean.TRUE.equals(input.declined());
        var end = before.end();
        String action;
        if (cancel) {
            boolean unusedFree = before.free() && !before.start().isBefore(today);
            if (!before.unpaid() && !before.refunded() && !unusedFree) {
                throw new ApiProblem(HttpStatus.CONFLICT, "PAID", "입금 대기, 이용 전 0원 또는 전액 환불한 신청만 취소할 수 있습니다.");
            }
            action = before.refunded() ? "전액 환불 후 신청 취소" : "신청 취소";
        } else {
            end = Quote.date(input.end(), Terms::invalidDate);
            if (end.isBefore(before.start()) || end.isAfter(before.end())
                    && (before.limit() == null || end.isAfter(before.limit()))) throw invalidDate();
            action = declined ? "연장 안 함" : "기간 변경";
        }
        jdbc.update("""
                UPDATE term SET original_end = CASE WHEN ends_on <> ? THEN coalesce(original_end, ends_on) ELSE original_end END,
                    ends_on = ?, declined = ?, canceled = ? WHERE id = ?
                """, end, end, declined, cancel, input.id());
        var event = buyers.changed(buyer, "이용 기간", action);
        jdbc.update("""
                INSERT INTO term_change (event_id, term_id, kind, reason, previous_end, new_end, previous_declined, declined)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, event, input.id(), cancel ? "cancel" : "edit", input.reason().strip(), before.end(), end, before.declined(), declined);
        return new Changed(buyer.version() + 1);
    }

    private static ApiProblem invalidDate() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_DATE", "이용 시작일과 제공 가능 기한을 확인하세요.");
    }

    private ApiProblem changed() {
        return new ApiProblem(HttpStatus.CONFLICT, "QUOTE_CHANGED", "이용 기간과 금액, 공유 상태 및 입금 내역을 다시 확인하세요.");
    }
}
