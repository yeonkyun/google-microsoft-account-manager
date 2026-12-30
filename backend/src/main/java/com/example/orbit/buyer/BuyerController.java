package com.example.orbit.buyer;

import java.time.Instant;
import java.util.ArrayList;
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
    record Term(String id, String orderId, String memberId, String subscriptionId, String name, String start,
                String end, long monthlyWon, long amount, Quote quote, String expectedPayer) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Payment(String id, String orderId, long amount, String date, String payer, String memo, Instant confirmedAt) {}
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
                SELECT t.*, b.expected_payer FROM term t JOIN bill b ON b.id = t.bill_id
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
            var quote = new Quote(sub, name, start, end, months, row.getString("first_end"), row.getString("cycle_start"),
                    basis == null ? "full" : basis, row.getInt("days_late"), monthly, monthly * months, monthly * months - amount, amount);
            result.get(row.getString("buyer_id")).terms().add(new Term(row.getString("id"), row.getString("bill_id"),
                    row.getString("assignment_id"), sub, name, start, end, monthly, amount, quote, row.getString("expected_payer")));
        }, platformId);
        jdbc.query("""
                SELECT p.* FROM payment p JOIN buyer b ON b.id = p.buyer_id
                WHERE b.provider = ? ORDER BY p.confirmed_at, p.id
                """, row -> {
            result.get(row.getString("buyer_id")).payments().add(new Payment(row.getString("id"), row.getString("bill_id"),
                    row.getLong("actual_won"), row.getString("paid_on"), row.getString("payer"), row.getString("memo"),
                    row.getTimestamp("confirmed_at").toInstant()));
        }, platformId);
        jdbc.query("""
                SELECT e.* FROM account_event e JOIN buyer b ON b.id = e.target
                WHERE e.provider = ? AND b.provider = e.provider ORDER BY e.id
                """, row -> {
            result.get(row.getString("target")).events().add(new Event(row.getTimestamp("occurred_at").toInstant(),
                    row.getString("item") + " " + row.getString("action")));
        }, platformId);
        return List.copyOf(result.values());
    }
}
