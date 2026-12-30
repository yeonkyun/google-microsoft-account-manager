package com.example.orbit;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class EnrollmentTest {
    private ConfigurableApplicationContext app;
    private TestClient api;
    private JdbcTemplate jdbc;
    private String csrf, provider, owner, subscription, family;
    private int sequence;
    private Map<String, Object> contract, group, line, input;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(EnrollmentTest.class);
        api = new TestClient(app).login();
        jdbc = app.getBean(JdbcTemplate.class);
        csrf = api.get("/csrf").get("token").asString();
    }

    @AfterAll
    void close() {
        if (api != null) api.close();
        if (app != null) app.close();
    }

    @BeforeEach
    void setup() throws Exception {
        provider = create("/platforms", Map.of("name", "Enrollment " + ++sequence));
        owner = create("/accounts", Map.of("platformId", provider, "email", "owner@example.invalid", "accountStatus", "active"));
        var plan = create("/plans", Map.of("platformId", provider, "name", "Family", "currency", "KRW", "cost", "100",
                "monthlyWon", 4800, "mode", "group", "cycle", 1, "workspace", false, "perSeat", false));
        contract = new HashMap<>(Map.of("platformId", provider, "accountId", owner, "planId", plan, "planVersion", 0,
                "deal", "regular", "start", "2025-12-01", "paidThrough", "2026-01-31", "cycle", 1, "cost", "100"));
        contract.putAll(Map.of("custom", Map.of(), "sharing", true, "verified", true, "maintainUntil", "2026-12-31"));
        subscription = create("/subscriptions", contract);
        group = new HashMap<>(Map.of("platformId", provider, "accountId", owner, "name", "Family",
                "capacity", 1, "extra", 0, "subscriptionIds", List.of(subscription)));
        family = create("/groups", group);
        line = new HashMap<>(Map.of("subscriptionId", subscription, "name", "Family", "start", "2026-01-02",
                "end", "2026-03-31", "cycleStart", "2026-01-01", "firstEnd", "2026-01-31", "basis", "2026-01-02"));
        line.putAll(Map.of("monthlyWon", 4800, "days", 1, "months", 3, "base", 14400, "deduction", 160, "amount", 14240));
        input = new HashMap<>(Map.of("platformId", provider, "groupId", family, "version", 0, "payer", "입금자",
                "contact", Map.of("channelId", "open", "value", "하늘"), "email", "", "lines", List.of(line)));
    }

    private String create(String path, Object body) throws Exception {
        return api.post(path, body, 201).get("id").asString();
    }

    private JsonNode patch(String path, Object body, int status) throws Exception {
        return api.send("PATCH", path, body, csrf, status);
    }

    private JsonNode post(String path, Object body, String key, int status) throws Exception {
        return api.send("POST", path, body, csrf, status, provider + key);
    }

    private JsonNode enroll(String key, int status) throws Exception {
        return post("/enrollments", input, key, status);
    }

    private JsonNode buyers() throws Exception {
        return api.get("/buyers?platformId=" + provider);
    }

    private Map<String, Object> payment(int amount) {
        return Map.of("amount", amount, "date", "2025-12-31", "memo", "");
    }

    private void race(String left, String right, int expected) throws Exception {
        var a = api.sendAsync("POST", "/enrollments", input, csrf, provider + left);
        var b = api.sendAsync("POST", "/enrollments", input, csrf, provider + right);
        assertEquals(Stream.of(201, expected).sorted().toList(),
                Stream.of(a.get().statusCode(), b.get().statusCode()).sorted().toList());
        assertEquals(1, buyers().size());
    }

    @Test
    void oneBuyerGetsTheLastSeatAndTwoTermsShareOnePayment() throws Exception {
        var second = create("/subscriptions", contract);
        group.putAll(Map.of("version", 0, "subscriptionIds", List.of(subscription, second)));
        patch("/groups/" + family, group, 200);
        var extra = new HashMap<>(line);
        extra.put("subscriptionId", second);
        input.putAll(Map.of("version", 1, "lines", List.of(line, extra), "payment", payment(28480)));
        race("same", "same", 200);
        var buyer = buyers().get(0);
        assertEquals(1, buyer.get("version").asInt());
        assertTrue(buyer.get("number").asString().matches("[0-9]{5,}"));
        assertEquals(2, buyer.get("terms").size());
        var first = buyer.get("terms").get(0);
        assertEquals(14240, first.get("amount").asLong());
        assertEquals(160, first.get("quote").get("deduction").asLong());
        assertEquals("2026-03-31", first.get("end").asString());
        assertEquals(1, buyer.get("seats").size());
        assertEquals(1, buyer.get("payments").size());
        var received = buyer.get("payments").get(0);
        assertEquals(28480, received.get("amount").asLong());
        assertEquals("2025-12-31", received.get("date").asString());
        assertTrue(received.get("confirmedAt").asString().startsWith("2026-01-01T"));
        for (var term : buyer.get("terms")) {
            assertEquals(first.get("memberId"), term.get("memberId"));
            assertEquals(received.get("orderId"), term.get("orderId"));
        }
        assertEquals(buyer.get("id"), enroll("same", 200).get("id"));
        input.put("payer", "변경");
        assertEquals("REQUEST_KEY_REUSED", enroll("same", 409).get("code").asString());
        assertEquals(buyer, buyers().get(0));
        api.post("/accounts/" + owner + "/archive", Map.of("version", 0), 200);
        var archive = api.get("/archive?platformId=" + provider).get(0);
        assertEquals(1, archive.get("trades").asInt());
        assertTrue(archive.get("blockers").toString().contains("남은 이용 기간"));
    }

    @Test
    void unpaidRaceCreatesNoOrphanAndAConfirmedTransferCanBeReassignedOnce() throws Exception {
        race("a", "b", 409);
        assertEquals("SEAT_TAKEN", enroll("c", 409).get("code").asString());
        input.put("payment", payment(14240));
        var saved = enroll("d", 201);
        assertTrue(saved.get("unassigned").asBoolean());
        assertEquals(saved, enroll("d", 200));
        var buyer = buyers().get(1);
        assertEquals(saved.get("id"), buyer.get("id"));
        assertTrue(buyer.get("terms").isEmpty());
        assertTrue(buyer.get("seats").isEmpty());
        var payment = buyer.get("payments").get(0);
        assertFalse(payment.has("orderId"));
        group.putAll(Map.of("version", 1, "capacity", 2));
        patch("/groups/" + family, group, 200);
        var id = saved.get("id").asString();
        input.remove("payment");
        input.remove("contact");
        input.putAll(Map.of("buyerId", id, "version", 2, "confirmed", true));
        assertFalse(enroll("e", 201).get("unassigned").asBoolean());
        var order = buyers().get(1).get("terms").get(0).get("orderId").asString();
        var path = "/buyers/" + id + "/payments";
        var link = new HashMap<String, Object>(Map.of("orderId", order, "paymentId", payment.get("id").asString(),
                "version", 2, "agreed", "true", "memo", ""));
        assertEquals("INVALID_LINK", post(path, link, "f", 409).get("code").asString());
        link.put("agreed", true);
        var result = post(path, link, "f", 201);
        assertEquals(payment.get("id"), result.get("id"));
        assertEquals(result, post(path, link, "f", 200));
        link.put("version", 3);
        assertEquals("BILL_CLOSED", post(path, link, "g", 409).get("code").asString());
        var payments = buyers().get(1).get("payments");
        assertEquals(1, payments.size());
        assertEquals(order, payments.get(0).get("orderId").asString());
        assertEquals(payment.get("confirmedAt"), payments.get(0).get("confirmedAt"));
    }

    @Test
    void delayedEmailNeedsNoReasonButSendingAndChangingAnAddressNeedConfirmation() throws Exception {
        input.put("payment", payment(14240));
        var saved = enroll("paid", 201);
        var buyer = buyers().get(0);
        var seat = buyer.get("seats").get(0);
        assertEquals("", seat.get("email").asString());
        assertEquals("ready", seat.get("status").asString());
        var person = api.get("/accounts/" + owner).get("family").get("members").get(0);
        assertEquals(saved.get("id"), person.get("buyerId"));
        assertEquals(buyer.get("number"), person.get("number"));
        var path = "/groups/" + family + "/members";
        var member = new HashMap<String, Object>(Map.of("id", seat.get("id").asString(), "version", 1, "label", "하늘",
                "status", "ready", "email", "address@example.invalid"));
        assertEquals(saved.get("id"), api.post(path, member, 200).get("buyerId"));
        member.putAll(Map.of("version", 2, "status", "sent", "sentOn", "2026-01-01", "sent", "true"));
        assertEquals("CONFIRM_SENT", api.post(path, member, 400).get("code").asString());
        member.put("sent", true);
        api.post(path, member, 200);
        member.putAll(Map.of("version", 3, "status", "ready", "email", "other@example.invalid"));
        assertEquals("CONFIRM_CHANGE", api.post(path, member, 400).get("code").asString());
        member.putAll(Map.of("reason", "주소 교체", "confirmation", "대조"));
        api.post(path, member, 200);
        var updated = buyers().get(0);
        assertEquals("address@example.invalid", updated.get("seats").get(0).get("events").get(3).get("previous").asString());
        assertEquals(buyer.get("payments"), updated.get("payments"));
        member.putAll(Map.of("version", 4, "status", "released", "returned", true));
        assertEquals("LIVE_TERM", api.post(path, member, 409).get("code").asString());
        group.putAll(Map.of("version", 4, "subscriptionIds", List.of()));
        assertEquals("LIVE_TERM", patch("/groups/" + family, group, 409).get("code").asString());
        contract.putAll(Map.of("version", 0, "maintainUntil", "2026-03-30"));
        assertEquals("LIVE_TERM", patch("/subscriptions/" + subscription, contract, 409).get("code").asString());
        assertEquals(updated, buyers().get(0));
    }

    @Test
    void invalidRequestsAndChangedSupplyCannotCreateATermOrPayment() throws Exception {
        assertEquals("REQUEST_KEY", api.post("/enrollments", input, 400).get("code").asString());
        input.put("version", "0");
        enroll("bad", 400);
        input.put("version", 0);
        line.put("months", 13);
        enroll("bad", 400);
        line.put("months", 3);
        line.put("amount", "14240");
        enroll("bad", 400);
        line.put("amount", 14239);
        assertEquals("QUOTE_CHANGED", enroll("bad", 409).get("code").asString());
        line.put("amount", 14240);
        input.put("payment", payment(14239));
        assertEquals("INVALID_PAYMENT", enroll("bad", 400).get("code").asString());
        input.remove("payment");
        contract.putAll(Map.of("version", 0, "maintainUntil", "2026-03-30"));
        patch("/subscriptions/" + subscription, contract, 200);
        enroll("bad", 409);
        assertTrue(buyers().isEmpty());
        input.put("payment", payment(14240));
        assertTrue(enroll("bad", 201).get("unassigned").asBoolean());
        assertTrue(buyers().get(0).get("terms").isEmpty());
    }

    @Test
    void channelsAndPrimaryContactAreVersionedAndNeverRenameEarlierPayments() throws Exception {
        var channel = Map.of("name", "Messages", "label", "Address", "kind", "email");
        var channelId = create("/channels", channel);
        api.post("/channels", Map.of("name", " messages ", "label", "Address", "kind", "email"), 409);
        input.put("contact", Map.of("channelId", channelId, "value", "name.invalid"));
        enroll("contact", 400);
        input.put("contact", Map.of("channelId", "sms", "value", "1234"));
        enroll("contact", 400);
        input.put("contact", Map.of("channelId", channelId, "value", "contact@example.invalid"));
        input.put("payment", payment(14240));
        var id = enroll("contact", 201).get("id").asString();
        var path = "/buyers/" + id + "/profile";
        var renamed = Map.of("name", "Mail", "kind", "text", "label", "Name", "version", 0);
        patch("/channels/" + channelId, renamed, 200);
        patch("/channels/" + channelId, renamed, 409);
        var another = Map.of("channelId", "open", "value", "다른 연락처");
        patch(path, Map.of("version", 0, "contact", another), 409);
        patch(path, Map.of("version", 1, "contact", another), 200);
        patch(path, Map.of("version", 2, "contact", another), 409);
        var contacts = buyers().get(0).get("contacts");
        assertEquals("Mail", contacts.get(0).get("channel").asString());
        assertEquals("contact@example.invalid", contacts.get(0).get("value").asString());
        patch(path, Map.of("version", 2, "primary", "unknown"), 400);
        assertEquals(contacts, buyers().get(0).get("contacts"));
        patch(path, Map.of("version", 2, "primary", contacts.get(1).get("id").asString()), 200);
        patch(path, Map.of("version", 3, "payer", "다른 이름", "memo", "대조"), 200);
        var buyer = buyers().get(0);
        assertEquals(4, buyer.get("version").asInt());
        assertEquals("다른 연락처", buyer.get("contacts").get(0).get("value").asString());
        assertEquals("다른 이름", buyer.get("payer").asString());
        assertEquals("입금자", buyer.get("payments").get(0).get("payer").asString());
        assertEquals("", buyer.get("seats").get(0).get("email").asString());
        assertFalse(api.get("/activity?platformId=" + provider).toString().contains("contact@example.invalid"));
        assertTrue(api.get("/buyers?platformId=google").isEmpty());
    }

    @Test
    void aFreshPaymentNeedsTheRightBuyerVersionDayAmountAndDifferenceMemo() throws Exception {
        var id = enroll("key", 201).get("id").asString();
        var path = "/buyers/" + id + "/payments";
        var order = buyers().get(0).get("terms").get(0).get("orderId").asString();
        var data = new HashMap<>(payment(14000));
        data.putAll(Map.of("version", 1, "orderId", order, "payer", "거래"));
        assertEquals("INVALID_PAYMENT", post(path, data, "key", 400).get("code").asString());
        data.put("memo", "240원 차이");
        for (var date : List.of("2026-01-02", "2025-02-29")) {
            data.put("date", date);
            post(path, data, "key", 400);
        }
        data.put("date", "2026-01-01");
        for (var amount : List.of(0, -1, 1.2, "14000", 9007199254740992L)) {
            data.put("amount", amount);
            post(path, data, "key", 400);
        }
        data.put("amount", 14000);
        var saved = post(path, data, "key", 201);
        assertEquals(saved, post(path, data, "key", 200));
        assertEquals("VERSION_CONFLICT", post(path, data, "other", 409).get("code").asString());
        data.put("version", 2);
        assertEquals("REQUEST_KEY_REUSED", post(path, data, "key", 409).get("code").asString());
        assertEquals("BILL_CLOSED", post(path, data, "other", 409).get("code").asString());
        assertEquals(14000, buyers().get(0).get("payments").get(0).get("amount").asLong());
        assertEquals(14240, buyers().get(0).get("terms").get(0).get("amount").asLong());
    }

    @Test
    void archivedStoppedAndUnverifiedOwnersAndUnavailableSubscriptionsAreNotCandidates() throws Exception {
        var path = "/accounts/" + owner;
        patch(path, Map.of("version", 0, "allowNew", false), 200);
        enroll("x", 409);
        patch(path, Map.of("version", 1, "allowNew", true, "accountStatus", "verification"), 200);
        enroll("x", 409);
        patch(path, Map.of("version", 2, "accountStatus", "active"), 200);
        contract.putAll(Map.of("version", 0, "verified", false));
        patch("/subscriptions/" + subscription, contract, 200);
        enroll("x", 409);
        contract.putAll(Map.of("version", 1, "verified", true, "deal", "student", "benefitEnd", "2026-03-30"));
        patch("/subscriptions/" + subscription, contract, 200);
        enroll("x", 409);
        contract.putAll(Map.of("version", 2, "benefitEnd", "2026-03-31"));
        patch("/subscriptions/" + subscription, contract, 200);
        api.post(path + "/archive", Map.of("version", 3), 200);
        enroll("x", 409);
        assertTrue(buyers().isEmpty());
        api.post(path + "/restore", Map.of("version", 4), 200);
        enroll("x", 201);
    }

    @Test
    void existingSeatRequiresConfirmedIdentityExactEmailAndSeparateTermsEvenWhenGroupIsFull() throws Exception {
        var second = create("/subscriptions", contract);
        group.putAll(Map.of("version", 0, "subscriptionIds", List.of(subscription, second)));
        patch("/groups/" + family, group, 200);
        input.putAll(Map.of("version", 1, "email", "one@example.invalid"));
        var id = enroll("a", 201).get("id").asString();
        var seat = buyers().get(0).get("seats").get(0);
        input.remove("contact");
        input.putAll(Map.of("version", 2, "buyerId", id, "memberId", seat.get("id").asString()));
        assertEquals("CHECK_BUYER", enroll("b", 409).get("code").asString());
        input.put("confirmed", true);
        enroll("b", 409);
        line.put("subscriptionId", second);
        input.put("email", "other@example.invalid");
        enroll("b", 409);
        input.put("email", "one@example.invalid");
        enroll("b", 201);
        var buyer = buyers().get(0);
        assertEquals(1, buyer.get("seats").size());
        assertEquals(seat, buyer.get("seats").get(0));
        assertEquals(2, buyer.get("terms").size());
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                INSERT INTO term (bill_id, buyer_id, provider, assignment_id, family_id, subscription_id, name, starts_on,
                    ends_on, months, monthly_won, cycle_start, first_end, basis, days_late, position)
                SELECT bill_id, buyer_id, provider, assignment_id, family_id, subscription_id, name, starts_on,
                    ends_on, months, monthly_won, cycle_start, first_end, basis, days_late, position
                FROM term WHERE buyer_id = ? LIMIT 1
                """, id));
    }

    @Test
    void anAdditionalBillKeepsItsExpectedPayerSeparateFromProfileAndActualPayments() throws Exception {
        var second = create("/subscriptions", contract);
        group.putAll(Map.of("version", 0, "subscriptionIds", List.of(subscription, second)));
        patch("/groups/" + family, group, 200);
        input.putAll(Map.of("version", 1, "payment", payment(14240)));
        var id = enroll("original", 201).get("id").asString();
        var initial = buyers().get(0);
        input.remove("contact");
        input.remove("payment");
        input.putAll(Map.of("buyerId", id, "confirmed", true, "version", 2, "payer", " 다른 입금자 ",
                "memberId", initial.get("seats").get(0).get("id").asString()));
        line.put("subscriptionId", second);
        enroll("additional", 201);
        var pending = buyers().get(0);
        var term = pending.get("terms").get(1);
        assertEquals("다른 입금자", term.path("expectedPayer").asString());
        assertEquals("입금자", pending.get("terms").get(0).get("expectedPayer").asString());
        assertEquals(initial.get("payer"), pending.get("payer"));
        assertEquals(initial.get("payments"), pending.get("payments"));
        patch("/buyers/" + id + "/profile", Map.of("version", 2, "payer", "수정한 이름"), 200);
        var receipt = new HashMap<>(payment(14240));
        receipt.putAll(Map.of("version", 3, "orderId", term.get("orderId").asString(), "payer", "실제 입금자"));
        post("/buyers/" + id + "/payments", receipt, "received", 201);
        var paid = buyers().get(0);
        assertEquals(pending.get("terms"), paid.get("terms"));
        assertEquals("수정한 이름", paid.get("payer").asString());
        assertEquals(2, paid.get("payments").size());
        for (var payment : paid.get("payments")) {
            if (payment.get("orderId").equals(term.get("orderId"))) assertEquals("실제 입금자", payment.get("payer").asString());
            else assertEquals(initial.get("payments").get(0), payment);
        }
    }

    @Test
    void aLaterStartOnAnOccupiedSeatCannotReplacePaidRenewalWithANewEnrollment() throws Exception {
        line.putAll(Map.of("months", 1, "end", "2026-01-31", "base", 4800, "amount", 4640));
        input.put("payment", payment(4640));
        var id = enroll("january", 201).get("id").asString();
        var buyer = buyers().get(0);
        var seat = buyer.get("seats").get(0).get("id").asString();
        input.remove("contact");
        input.remove("payment");
        input.putAll(Map.of("version", 1, "buyerId", id, "confirmed", true, "memberId", seat));
        line.putAll(Map.of("start", "2026-02-01", "basis", "2026-02-01", "cycleStart", "2026-02-01",
                "firstEnd", "2026-02-28", "end", "2026-02-28", "days", 0, "deduction", 0, "amount", 4800));
        assertEquals("SEAT_TAKEN", enroll("continuous", 409).get("code").asString());
        line.putAll(Map.of("start", "2026-02-05", "basis", "2026-02-05", "days", 4, "deduction", 640, "amount", 4160));
        assertEquals("SEAT_TAKEN", enroll("later", 409).get("code").asString());
        assertEquals(buyer, buyers().get(0));
        input.put("payment", payment(4160));
        assertTrue(enroll("paid", 201).get("unassigned").asBoolean());
        var updated = buyers().get(0);
        assertEquals(buyer.get("terms"), updated.get("terms"));
        assertEquals(2, updated.get("payments").size());
    }

    @Test
    void zeroFirstMonthDoesNotCreatePaymentAndAnnualPlansStillHaveMonthlyBuyerCycles() throws Exception {
        contract.putAll(Map.of("cycle", 12, "version", 0, "nextBill", "2026-12-10"));
        patch("/subscriptions/" + subscription, contract, 200);
        line.putAll(Map.of("start", "2026-01-31", "basis", "2026-01-31", "days", 30,
                "end", "2026-01-31", "months", 1, "base", 4800, "deduction", 4800, "amount", 0));
        input.put("payment", Map.of("amount", 1, "date", "2026-01-01", "memo", "1원"));
        enroll("zero", 400);
        input.remove("payment");
        enroll("zero", 201);
        var buyer = buyers().get(0);
        assertEquals(0, buyer.get("terms").get(0).get("amount").asInt());
        assertTrue(buyer.get("payments").isEmpty());
        assertEquals(1, buyer.get("seats").size());
    }

    @Test
    void monthlyPricingRoundsOnlyTheFinalChargeAndRejectsAChangedPriceOrCycle() throws Exception {
        var plan = new HashMap<String, Object>(Map.of("platformId", provider, "name", "Family", "currency", "KRW",
                "cost", "100", "monthlyWon", 5500, "mode", "group", "cycle", 1, "workspace", false, "version", 0));
        patch("/plans/" + contract.get("planId"), plan, 200);
        enroll("round", 409);
        line.putAll(Map.of("start", "2026-01-11", "basis", "2026-01-11", "months", 1, "end", "2026-01-31",
                "days", 10, "monthlyWon", 5500, "base", 5500, "deduction", 1833, "amount", 3667));
        line.put("firstEnd", "2026-01-30");
        enroll("round", 409);
        line.put("firstEnd", "2026-01-31");
        enroll("round", 201);
        plan.putAll(Map.of("version", 1, "monthlyWon", 6000));
        patch("/plans/" + contract.get("planId"), plan, 200);
        var term = buyers().get(0).get("terms").get(0);
        assertEquals(3667, term.get("amount").asLong());
        assertEquals(5500, term.get("monthlyWon").asLong());
    }

    @Test
    void aStandalonePaymentCannotFundAnotherBuyerOrBeLinkedTwice() throws Exception {
        group.putAll(Map.of("version", 0, "capacity", 2));
        patch("/groups/" + family, group, 200);
        input.put("version", 1);
        var first = enroll("first", 201).get("id").asString();
        input.put("version", 2);
        var second = enroll("second", 201).get("id").asString();
        var path = "/buyers/" + first + "/payments";
        var other = "/buyers/" + second + "/payments";
        var data = Map.of("version", 1, "orderId", "", "amount", 14000, "date", "2025-12-31", "payer", "거래", "memo", "별도");
        var id = post(path, data, "standalone", 201).get("id").asString();
        assertEquals("REQUEST_KEY_REUSED", post(other, data, "standalone", 409).get("code").asString());
        var records = buyers();
        var theirs = records.get(1).get("terms").get(0).get("orderId").asString();
        var ours = records.get(0).get("terms").get(0).get("orderId").asString();
        var link = new HashMap<String, Object>(Map.of("version", 1, "paymentId", id, "orderId", theirs,
                "agreed", true, "memo", "차액 확인"));
        assertEquals("INVALID_LINK", post(other, link, "link", 409).get("code").asString());
        assertThrows(DataIntegrityViolationException.class, () ->
                jdbc.update("UPDATE payment SET bill_id = ? WHERE id = ?", theirs, id));
        link.putAll(Map.of("orderId", ours, "version", 2, "memo", ""));
        post(path, link, "link", 409);
        link.put("memo", "240원 차이");
        post(path, link, "link", 201);
        assertEquals("별도 · 240원 차이", buyers().get(0).get("payments").get(0).get("memo").asString());
        assertTrue(buyers().get(1).get("payments").isEmpty());
    }

    @Test
    void previousAddressesOfManualMembersNeedConfirmationForNewAndExistingBuyers() throws Exception {
        var path = "/groups/" + family + "/members";
        var address = "old@example.invalid";
        var member = api.post(path, Map.of("version", 0, "label", "직접", "status", "ready", "email", address), 200);
        api.post(path, Map.of("version", 1, "id", member.get("id").asString(), "label", "직접", "status", "released",
                "email", "new@example.invalid", "returned", true, "reason", "교체", "confirmation", "대조"), 200);
        input.putAll(Map.of("version", 2, "email", "OLD@example.invalid"));
        assertEquals("CHECK_BUYER", enroll("known", 409).get("code").asString());
        input.put("email", "");
        enroll("known", 201);
        var seat = buyers().get(0).get("seats").get(0);
        var edit = new HashMap<String, Object>(Map.of("id", seat.get("id").asString(), "status", "ready",
                "label", "하늘", "version", 3, "email", address));
        assertEquals("CHECK_BUYER", api.post(path, edit, 409).get("code").asString());
        edit.put("confirmedAddress", "new@example.invalid");
        api.post(path, edit, 409);
        edit.put("confirmedAddress", address);
        api.post(path, edit, 200);
        assertEquals(address, buyers().get(0).get("seats").get(0).get("email").asString());
    }

    @Test
    void aBuyerWithAnOccupiedSeatMustExplicitlyChooseAnotherGroupSeat() throws Exception {
        var id = enroll("first", 201).get("id").asString();
        var account = create("/accounts", Map.of("platformId", provider, "email", "two@example.invalid", "accountStatus", "active"));
        contract.put("accountId", account);
        var another = create("/subscriptions", contract);
        group.putAll(Map.of("accountId", account, "subscriptionIds", List.of(another)));
        line.put("subscriptionId", another);
        input.remove("contact");
        input.putAll(Map.of("groupId", create("/groups", group), "buyerId", id, "confirmed", true));
        assertEquals("SEAT_TAKEN", enroll("second", 409).get("code").asString());
        input.put("newSeat", true);
        assertEquals(id, enroll("second", 201).get("id").asString());
        assertEquals(2, buyers().get(0).get("seats").size());
    }

    @Test
    void expiredTermsCanBeReleasedAndAccountErasureKeepsTheAgreementAndTransfer() throws Exception {
        line.putAll(Map.of("start", "2025-12-02", "basis", "full", "cycleStart", "2025-12-01",
                "firstEnd", "2025-12-31", "end", "2025-12-31", "months", 1, "days", 0, "deduction", 0,
                "base", 4800, "amount", 4800));
        input.put("payment", payment(4800));
        enroll("expired", 201);
        var buyer = buyers().get(0);
        var seat = buyer.get("seats").get(0);
        api.post("/groups/" + family + "/members", Map.of("id", seat.get("id").asString(), "label", "하늘",
                "version", 1, "status", "released", "returned", true, "email", ""), 200);
        contract.putAll(Map.of("version", 0, "endsOn", "2025-12-31"));
        patch("/subscriptions/" + subscription, contract, 200);
        var path = "/accounts/" + owner;
        api.post(path + "/archive", Map.of("version", 0), 200);
        var archive = api.get("/archive?platformId=" + provider).get(0);
        assertTrue(archive.get("blockers").isEmpty());
        assertEquals(1, archive.get("trades").asInt());
        api.post("/session/confirm", Map.of("action", "erase", "target", owner, "password", TestClient.PASSWORD), 200);
        api.post(path + "/erase", Map.of("version", 1), 200);
        var saved = buyers().get(0);
        assertEquals(buyer.get("terms"), saved.get("terms"));
        assertEquals(buyer.get("payments"), saved.get("payments"));
        assertEquals("released", saved.get("seats").get(0).get("status").asString());
    }
}
