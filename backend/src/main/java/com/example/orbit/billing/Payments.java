package com.example.orbit.billing;

import java.sql.Timestamp;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.buyer.Buyers;
import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
public class Payments {
    public record Receipt(Object amount, String date, @Size(max = 300) String memo) {}
    record Input(Object version, String orderId, @Size(max = 80) String payer, Object amount, String date,
                 @Size(max = 300) String memo, String paymentId, Object agreed) {}
    record Saved(String id) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Buyers buyers;
    private final RequestLog requests;
    private final InstantSource time;

    Payments(JdbcTemplate jdbc, AccountRegistry registry, Buyers buyers, RequestLog requests, InstantSource time) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.buyers = buyers;
        this.requests = requests;
        this.time = time;
    }

    @PostMapping("/api/v1/buyers/{id}/payments")
    ResponseEntity<Saved> add(@PathVariable String id, @Valid @RequestBody Input input,
                              @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return requests.once("payment", key, List.of(id, input), Saved.class, () -> {
            var buyer = buyers.lock(id, input.version());
            var bill = input.orderId() == null || input.orderId().isEmpty() ? null : input.orderId();
            var total = bill == null ? null : jdbc.queryForObject("""
                    SELECT sum(charge_won) FROM term WHERE buyer_id = ? AND bill_id = ?
                    AND NOT EXISTS (SELECT FROM payment WHERE bill_id = ?)
                    """, Long.class, id, bill, bill);
            if (bill != null && (total == null || total == 0)) {
                throw new ApiProblem(HttpStatus.CONFLICT, "BILL_CLOSED", "입금 대기 중인 청구만 선택하세요.");
            }
            boolean link = input.paymentId() != null;
            var payment = link ? link(id, bill, total, input)
                    : receive(id, bill, total, input.payer(), new Receipt(input.amount(), input.date(), input.memo()));
            buyers.changed(buyer, bill == null ? "미배정 입금" : "입금", link ? "연결" : "확인");
            return new Saved(payment);
        });
    }

    public String receive(String buyer, String bill, Long total, String payer, Receipt receipt) {
        var memo = receipt.memo() == null ? "" : receipt.memo().strip();
        if (!PlanCatalog.safeInteger(receipt.amount()) || payer == null || payer.isBlank() || payer.contains("\0")
                || receipt.date() == null || memo.contains("\0")) throw invalid();
        long actual = ((Number) receipt.amount()).longValue();
        if (actual == 0 || total != null && (total == 0 || actual != total && memo.isEmpty())) throw invalid();
        LocalDate date;
        try {
            date = LocalDate.parse(receipt.date());
        } catch (DateTimeParseException error) {
            throw invalid();
        }
        if (receipt.date().length() != 10 || date.getYear() < 1000 || date.isAfter(registry.today())) throw invalid();
        return jdbc.queryForObject("""
                INSERT INTO payment (buyer_id, bill_id, actual_won, payer, paid_on, confirmed_at, memo)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, String.class, buyer, bill, actual, payer.strip(), date, Timestamp.from(time.instant()), memo);
    }

    private String link(String buyer, String bill, Long total, Input input) {
        var memo = input.memo() == null ? "" : input.memo().strip();
        if (bill == null || !Boolean.TRUE.equals(input.agreed()) || input.amount() != null || input.payer() != null
                || input.date() != null || memo.contains("\0") || jdbc.update("""
                UPDATE payment SET bill_id = ?, memo = concat_ws(' · ', nullif(memo, ''), nullif(?, ''))
                WHERE id = ? AND buyer_id = ? AND bill_id IS NULL AND (actual_won = ? OR ? <> '')
                """, bill, memo, input.paymentId(), buyer, total, memo) != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "INVALID_LINK", "본인의 미배정 입금과 연결 동의, 차액 처리 메모를 확인하세요.");
        }
        return input.paymentId();
    }

    private ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_PAYMENT", "실제 입금일과 금액을 확인하고 차이가 있으면 메모를 남기세요.");
    }
}
