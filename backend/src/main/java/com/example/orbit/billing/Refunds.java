package com.example.orbit.billing;

import java.sql.Timestamp;
import java.time.InstantSource;
import java.time.LocalDate;
import java.util.List;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.buyer.Buyers;
import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
class Refunds {
    record Input(Object version, @NotBlank String paymentId, @NotBlank String action, String id, String termId,
                 String reason, String due, @Size(max = 300) String memo, Object used, Object amount, Object fee, Object loss,
                 @Size(max = 300) String basis, Object verified, String date) {}
    record Saved(String id) {}
    record Payment(String bill, LocalDate paid, long remaining, String pending, String status, String reason, long amount,
                   String term) {}

    private final JdbcTemplate jdbc;
    private final Buyers buyers;
    private final RequestLog requests;
    private final AccountRegistry registry;
    private final InstantSource time;

    Refunds(JdbcTemplate jdbc, Buyers buyers, RequestLog requests, AccountRegistry registry, InstantSource time) {
        this.jdbc = jdbc;
        this.buyers = buyers;
        this.requests = requests;
        this.registry = registry;
        this.time = time;
    }

    @PostMapping("/api/v1/buyers/{id}/refunds")
    ResponseEntity<Saved> record(@PathVariable String id, @Valid @RequestBody Input input,
                                 @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return requests.once("refund", key, List.of(id, input), Saved.class, () -> {
            var buyer = buyers.lock(id, input.version());
            var rows = jdbc.query("""
                    SELECT p.bill_id, p.paid_on, p.balance - p.credits AS remaining,
                        r.id, r.status, r.reason, r.amount_won, r.term_id
                    FROM payment_balance p LEFT JOIN refund r ON r.payment_id = p.id AND r.status IN ('requested', 'confirmed')
                    WHERE p.id = ? AND p.buyer_id = ?
                    """, (row, i) -> new Payment(row.getString("bill_id"), row.getObject("paid_on", LocalDate.class),
                    row.getLong("remaining"), row.getString("id"), row.getString("status"), row.getString("reason"),
                    row.getLong("amount_won"), row.getString("term_id")), input.paymentId(), id);
            if (rows.isEmpty()) throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "입금·환불 내역을 다시 확인하세요.");
            var payment = rows.getFirst();
            if (input.action().equals("request")) {
                var saved = request(payment, input);
                buyers.changed(buyer, "환불", "접수");
                return new Saved(saved);
            }
            if (payment.pending() == null || !payment.pending().equals(input.id())) throw invalid();
            String action = switch (input.action()) {
                case "withdraw" -> {
                    jdbc.update("UPDATE refund SET status = 'withdrawn', withdrawn = ? WHERE id = ?", memo(input), input.id());
                    yield "요청 철회";
                }
                case "confirm" -> {
                    confirm(payment, input);
                    yield "금액 확정";
                }
                case "send" -> {
                    var date = Quote.date(input.date(), Refunds::invalid);
                    if (!payment.status().equals("confirmed") || !Boolean.TRUE.equals(input.verified())
                            || date.isBefore(payment.paid()) || date.isAfter(registry.today())
                            || money(input.amount()) != payment.amount() || payment.amount() > payment.remaining()) throw invalid();
                    jdbc.update("UPDATE refund SET status = 'sent', sent_on = ? WHERE id = ?", date, input.id());
                    yield "송금 확인";
                }
                default -> throw invalid();
            };
            buyers.changed(buyer, "환불", action);
            return new Saved(input.id());
        });
    }

    private String request(Payment payment, Input input) {
        if (payment.pending() != null || payment.remaining() <= 0 || input.reason() == null || !List.of(
                "failure", "withdrawal", "outage", "cancel", "excess", "delay").contains(input.reason())) throw invalid();
        var due = Quote.date(input.due(), Refunds::invalid);
        String term = null;
        long amount = 0;
        if (input.reason().equals("delay")) {
            record Target(String id, long difference, boolean handled) {}
            var prices = jdbc.query("""
                    SELECT a.term_id, a.difference, a.decision IS NOT NULL OR EXISTS (
                        SELECT FROM refund WHERE term_id = a.term_id AND status <> 'withdrawn'
                    ) AS handled FROM adjustment a WHERE a.bill_id = ? AND NOT a.canceled
                    """, (row, i) -> new Target(row.getString("term_id"), row.getLong("difference"),
                    row.getBoolean("handled")), payment.bill());
            if (!prices.isEmpty() || input.termId() != null) {
                var target = prices.stream().filter(t -> t.id().equals(input.termId())).findFirst().orElse(null);
                if (target == null || target.handled() || target.difference() <= 0 || target.difference() > payment.remaining()) {
                    throw new ApiProblem(HttpStatus.CONFLICT, "ALREADY_HANDLED", "초대 차액과 기존 처리 내역을 확인하세요.");
                }
                term = target.id();
                amount = target.difference();
            }
        }
        return jdbc.queryForObject("""
                INSERT INTO refund (payment_id, term_id, reason, requested_at, due_on, memo, amount_won)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, String.class, input.paymentId(), term, input.reason(), Timestamp.from(time.instant()), due, memo(input), amount);
    }

    private void confirm(Payment payment, Input input) {
        long amount = money(input.amount());
        long used = money(input.used());
        long fee = money(input.fee());
        long loss = input.loss() == null ? 0 : money(input.loss());
        var basis = input.basis() == null ? "" : input.basis().strip();
        if (!payment.status().equals("requested") || amount == 0 || amount + used + fee > payment.remaining()
                || payment.term() != null && amount != payment.amount() || basis.contains("\0")) throw invalid();
        if (fee > 0 && (!payment.reason().equals("cancel") || !Boolean.TRUE.equals(input.verified())
                || basis.isEmpty() || fee > loss || fee > (payment.remaining() - used) / 10)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_DEDUCTION", "공제 근거, 확인한 손실과 내부 한도를 확인하세요.");
        }
        jdbc.update("""
                UPDATE refund SET status = 'confirmed', amount_won = ?, used_won = ?, fee_won = ?, loss_won = ?, basis = ?
                WHERE id = ?
                """, amount, used, fee, loss, basis, input.id());
    }

    private static long money(Object value) {
        if (!PlanCatalog.safeInteger(value)) throw invalid();
        return ((Number) value).longValue();
    }

    private static String memo(Input input) {
        if (input.memo() == null || input.memo().isBlank() || input.memo().contains("\0")) throw invalid();
        return input.memo().strip();
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REFUND", "환불 상태, 금액과 처리 날짜를 확인하세요.");
    }
}
