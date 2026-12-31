package com.example.orbit.buyer;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;

import com.example.orbit.billing.Quote;
import com.example.orbit.group.Members;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import jakarta.validation.Valid;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/buyers")
class BuyerController {
    record Contact(String id, String channelId, String channel, String value) {}
    record Seat(@JsonUnwrapped Members.Member member, String groupId, String group) {}
    record Decision(String kind, String memo, boolean applied) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Adjustment(String sentOn, boolean review, Long amount, String end, Decision decision) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Term(String id, String orderId, String memberId, String subscriptionId, String name, String start,
                String end, long monthlyWon, long amount, Quote quote, String expectedPayer, String previous,
                int months, long credit, String originalEnd, boolean declined, boolean canceled, Adjustment adjustment) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Refund(String id, String status, String reason, Instant requestedAt, String due, String memo, long amount,
                  long used, long fee, Long loss, String basis, String date, String withdrawn, String termId) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Payment(String id, String orderId, long amount, String date, String payer, String memo, Instant confirmedAt,
                   List<Refund> refunds) {}
    record Event(Instant time, String title) {}
    record Buyer(String id, String number, String platformId, int version, String payer, String memo,
                 List<Contact> contacts, List<Seat> seats, List<Term> terms, List<Payment> payments, List<Event> events) {}
    record Saved(String id, int version) {}

    private final JdbcTemplate jdbc;
    private final Buyers buyers;
    private final Members members;

    BuyerController(JdbcTemplate jdbc, Buyers buyers, Members members) {
        this.jdbc = jdbc;
        this.buyers = buyers;
        this.members = members;
    }

    @PatchMapping("/{id}/profile")
    @Transactional
    Saved edit(@PathVariable String id, @Valid @RequestBody Buyers.Profile input) {
        var buyer = buyers.lock(id, input.version());
        buyers.edit(buyer, input);
        return new Saved(id, buyer.version() + 1);
    }

    @GetMapping
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    List<Buyer> list(@RequestParam String platformId) {
        var result = new LinkedHashMap<String, Buyer>();
        jdbc.query("SELECT * FROM buyer WHERE provider = ? ORDER BY number", row -> {
            var id = row.getString("id");
            result.put(id, new Buyer(id, "%05d".formatted(row.getLong("number")), platformId, row.getInt("version"),
                    row.getString("payer"), row.getString("memo"), new ArrayList<>(), new ArrayList<>(),
                    new ArrayList<>(), new ArrayList<>(), new ArrayList<>()));
        }, platformId);
        if (result.isEmpty()) return List.of();
        jdbc.query("""
                SELECT c.*, ch.name FROM contact c JOIN channel ch ON ch.id = c.channel_id JOIN buyer b ON b.id = c.buyer_id
                WHERE b.provider = ? ORDER BY c.is_primary DESC, c.created_at, c.id
                """, row -> {
            result.get(row.getString("buyer_id")).contacts().add(new Contact(row.getString("id"), row.getString("channel_id"),
                    row.getString("name"), row.getString("value")));
        }, platformId);
        var people = members.load(platformId, null, null);
        jdbc.query("SELECT id, name FROM family WHERE provider = ? ORDER BY created_at, id", row -> {
            var family = row.getString("id");
            for (var member : people.getOrDefault(family, List.of())) {
                if (member.buyerId() != null) {
                    result.get(member.buyerId()).seats().add(new Seat(member, family, row.getString("name")));
                }
            }
        }, platformId);
        jdbc.query("""
                SELECT t.*, b.expected_payer, a.sent_on, a.amount_won, a.proposed_end, a.decision, a.reason, a.applied
                FROM term t JOIN bill b ON b.id = t.bill_id LEFT JOIN adjustment a ON a.term_id = t.id
                WHERE t.provider = ? ORDER BY t.created_at, t.bill_id, t.position
                """, row -> {
            var sub = row.getString("subscription_id");
            var name = row.getString("name");
            var start = row.getString("starts_on");
            var end = row.getString("ends_on");
            int months = row.getInt("months");
            long monthly = row.getLong("monthly_won");
            long amount = row.getLong("charge_won");
            var basis = row.getString("basis");
            var original = row.getString("original_end");
            var previous = row.getString("previous_id");
            var quote = previous == null ? new Quote(sub, name, start, original == null ? end : original, months,
                    row.getString("first_end"), row.getString("cycle_start"), basis == null ? "full" : basis,
                    row.getInt("days_late"), monthly, monthly * months, monthly * months - amount, amount) : null;
            var decision = row.getString("decision");
            var sent = row.getString("sent_on");
            var price = row.getObject("amount_won", Long.class);
            var adjustment = sent == null ? null : new Adjustment(sent, price == null, price, row.getString("proposed_end"),
                    decision == null ? null : new Decision(decision, row.getString("reason"), row.getBoolean("applied")));
            result.get(row.getString("buyer_id")).terms().add(new Term(row.getString("id"), row.getString("bill_id"),
                    row.getString("assignment_id"), sub, name, start, end, monthly, amount, quote, row.getString("expected_payer"),
                    previous, months, row.getLong("credit_won"), original, row.getBoolean("declined"), row.getBoolean("canceled"), adjustment));
        }, platformId);
        var refunds = new HashMap<String, List<Refund>>();
        jdbc.query("""
                SELECT r.* FROM refund r JOIN payment p ON p.id = r.payment_id JOIN buyer b ON b.id = p.buyer_id
                WHERE b.provider = ? ORDER BY r.requested_at, r.id
                """, row -> {
            refunds.computeIfAbsent(row.getString("payment_id"), k -> new ArrayList<>()).add(new Refund(
                    row.getString("id"), row.getString("status"), row.getString("reason"), row.getTimestamp("requested_at").toInstant(),
                    row.getString("due_on"), row.getString("memo"), row.getLong("amount_won"), row.getLong("used_won"),
                    row.getLong("fee_won"), row.getObject("loss_won", Long.class), row.getString("basis"), row.getString("sent_on"),
                    row.getString("withdrawn"), row.getString("term_id")));
        }, platformId);
        jdbc.query("""
                SELECT p.* FROM payment p JOIN buyer b ON b.id = p.buyer_id
                WHERE b.provider = ? ORDER BY p.confirmed_at, p.id
                """, row -> {
            result.get(row.getString("buyer_id")).payments().add(new Payment(row.getString("id"), row.getString("bill_id"),
                    row.getLong("actual_won"), row.getString("paid_on"), row.getString("payer"), row.getString("memo"),
                    row.getTimestamp("confirmed_at").toInstant(), refunds.getOrDefault(row.getString("id"), List.of())));
        }, platformId);
        jdbc.query("""
                SELECT e.*, concat_ws(' ', t.name,
                    CASE WHEN c.kind IN ('edit', 'cancel') THEN e.action ELSE e.item || ' ' || e.action END,
                    '(' || CASE WHEN c.previous_end IS NULL THEN ''
                                WHEN c.previous_end = c.new_end THEN '만료일 ' || c.new_end || ', '
                                ELSE '만료일 ' || c.previous_end || ' → ' || c.new_end || ', ' END || c.reason || ')') AS title
                FROM account_event e JOIN buyer b ON b.id = e.target
                LEFT JOIN term_change c ON c.event_id = e.id LEFT JOIN term t ON t.id = c.term_id
                WHERE e.provider = ? AND b.provider = e.provider ORDER BY e.id
                """, row -> {
            result.get(row.getString("target")).events().add(new Event(row.getTimestamp("occurred_at").toInstant(),
                    row.getString("title")));
        }, platformId);
        return List.copyOf(result.values());
    }
}
