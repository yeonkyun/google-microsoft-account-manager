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
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class BillingTest {
    private ConfigurableApplicationContext app;
    private TestClient api;
    private int sequence;
    private String csrf, provider, owner, subscription, family, buyer, term, payment, member;
    private Map<String, Object> order, contract, group, quote;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(BillingTest.class);
        api = new TestClient(app).login();
        csrf = api.get("/csrf").get("token").asString();
    }

    @AfterAll
    void close() {
        if (api != null) api.close();
        if (app != null) app.close();
    }

    @BeforeEach
    void setup() throws Exception {
        provider = create("/platforms", Map.of("name", "Billing " + ++sequence));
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
        quote = new HashMap<>(Map.of("subscriptionId", subscription, "name", "Family", "start", "2025-12-01",
                "end", "2026-07-31", "cycleStart", "2025-12-01", "firstEnd", "2025-12-31", "basis", "2025-12-01"));
        quote.putAll(Map.of("monthlyWon", 4800, "days", 0, "months", 8, "base", 38400, "deduction", 0, "amount", 38400));
        order = new HashMap<>(Map.of("platformId", provider, "groupId", family, "version", 0, "payer", "예정",
                "contact", Map.of("channelId", "open", "value", "하늘"), "email", "seat@example.invalid", "lines", List.of(quote)));
    }

    private String create(String path, Object body) throws Exception {
        return api.post(path, body, 201).get("id").asString();
    }

    private void enroll(int amount) throws Exception {
        if (amount > 0) order.put("payment", Map.of("amount", amount, "date", "2025-12-01", "memo", ""));
        buyer = api.send("POST", "/enrollments", order, csrf, 201, provider).get("id").asString();
        var b = read();
        member = b.get("seats").get(0).get("id").asString();
        term = b.get("terms").get(0).get("id").asString();
        payment = amount > 0 ? b.get("payments").get(0).get("id").asString() : null;
    }

    private JsonNode read() throws Exception {
        return api.get("/buyers?platformId=" + provider).get(0);
    }

    private JsonNode paymentFor(JsonNode b, JsonNode item) {
        for (var p : b.get("payments")) {
            if (item.get("orderId").equals(p.get("orderId"))) return p;
        }
        throw new AssertionError("약정에 연결된 입금이 없습니다.");
    }

    private JsonNode post(String action, Object input, String key, int status) throws Exception {
        return api.send("POST", "/buyers/" + buyer + "/" + action, input, csrf, status, provider + key);
    }

    private JsonNode edit(Object input, int status) throws Exception {
        return api.send("PATCH", "/buyers/" + buyer + "/terms", input, csrf, status);
    }

    private Map<String, Object> renewal(int version, int credit) {
        int amount = 14400 - credit;
        var line = Map.of("previous", term, "months", 3, "start", "2026-08-01", "end", "2026-10-31",
                "amount", amount, "monthlyWon", 4800, "credit", credit, "name", "Family");
        return new HashMap<>(Map.of("version", version, "lines", List.of(line), "payment",
                Map.of("amount", amount, "payer", "실제", "date", "2026-01-01", "memo", "")));
    }

    private JsonNode send(int version, String date) throws Exception {
        return api.post("/groups/" + family + "/members", Map.of("version", version, "id", member, "status", "sent",
                "email", "seat@example.invalid", "label", "하늘", "sent", true, "sentOn", date), 200);
    }

    private JsonNode release(int version, int status) throws Exception {
        return api.post("/groups/" + family + "/members", Map.of("version", version, "id", member, "status", "released",
                "email", "seat@example.invalid", "label", "하늘", "returned", true), status);
    }

    private Map<String, Object> request(int version, String reason) {
        return new HashMap<>(Map.of("version", version, "paymentId", payment, "action", "request", "reason", reason,
                "due", "2026-01-03", "memo", "가상 접수"));
    }

    private Map<String, Object> confirm(int version, String id, int amount) {
        return new HashMap<>(Map.of("version", version, "paymentId", payment, "action", "confirm", "id", id,
                "amount", amount, "used", 0, "fee", 0));
    }

    private Map<String, Object> transfer(int version, String id, int amount) {
        return new HashMap<>(Map.of("version", version, "paymentId", payment, "action", "send", "id", id,
                "amount", amount, "date", "2026-01-01", "verified", true));
    }

    @Test
    void threeMonthRenewalFromJulyEndsInOctoberAndCannotBeRecordedTwice() throws Exception {
        enroll(38400);
        var input = renewal(1, 0);
        var path = "/buyers/" + buyer + "/renewals";
        var first = api.sendAsync("POST", path, input, csrf, provider + "a");
        var other = api.sendAsync("POST", path, input, csrf, provider + "b");
        assertEquals(List.of(201, 409), Stream.of(first.get().statusCode(), other.get().statusCode()).sorted().toList());
        var key = first.get().statusCode() == 201 ? "a" : "b";
        var saved = post("renewals", input, key, 200);
        var updated = read();
        assertEquals(2, updated.get("version").asInt());
        assertEquals(2, updated.get("payments").size());
        assertEquals(2, updated.get("terms").size());
        var extended = updated.get("terms").get(1);
        assertEquals("2026-10-31", extended.get("end").asString());
        assertEquals(term, extended.get("previous").asString());
        assertEquals(saved.get("orderId"), extended.get("orderId"));
        assertEquals("예정", extended.get("expectedPayer").asString());
        assertEquals("실제", paymentFor(updated, extended).get("payer").asString());
        assertEquals("REQUEST_KEY_REUSED", post("renewals", renewal(2, 0), key, 409).get("code").asString());
        post("renewals", renewal(2, 0), "other", 409);
        assertEquals(updated, read());
    }

    @Test
    void correctionsKeepTheQuoteAndReasonsWhileActiveTermsPreventSeatReturn() throws Exception {
        enroll(38400);
        var correction = new HashMap<String, Object>(Map.of("id", term, "version", 1, "declined", true,
                "end", "2026-01-01", "reason", " "));
        edit(correction, 400);
        correction.put("reason", "가상 사유");
        assertEquals(2, edit(correction, 200).get("version").asInt());
        edit(correction, 409);
        post("renewals", renewal(2, 0), "declined", 409);
        assertEquals("LIVE_TERM", release(1, 409).get("code").asString());
        correction.putAll(Map.of("version", 2, "end", "2025-12-03", "reason", "가상 종료"));
        edit(correction, 200);
        var b = read();
        var changed = b.get("terms").get(0);
        assertEquals("2026-07-31", changed.get("originalEnd").asString());
        assertEquals(changed.get("originalEnd"), changed.get("quote").get("end"));
        assertTrue(changed.get("declined").asBoolean());
        assertTrue(b.get("events").toString().contains("가상 사유"));
        assertTrue(b.get("events").toString().contains("Family 연장 안 함 (만료일 2026-01-01 → 2025-12-03, 가상 종료)"));
        assertFalse(api.get("/activity?platformId=" + provider).toString().contains("가상"));
        release(1, 200);
        correction.putAll(Map.of("version", 3, "end", "2026-02-01"));
        edit(correction, 400);
    }

    @Test
    void invitationPriceUsesOnlyFirstSendAndCreditedAmountCannotBeRefundedOrSpentTwice() throws Exception {
        enroll(38400);
        send(1, "2025-12-02");
        send(2, "2025-12-03");
        var sent = read();
        assertEquals(2, sent.get("version").asInt());
        var adjustment = sent.get("terms").get(0).get("adjustment");
        assertEquals("2025-12-02", adjustment.get("sentOn").asString());
        assertEquals(38240, adjustment.get("amount").asInt());
        var decision = new HashMap<String, Object>(Map.of("version", 2, "termId", term, "kind", "credit",
                "agreed", "true", "memo", "가상 동의"));
        post("adjustments", decision, "credit", 409);
        decision.put("agreed", true);
        var saved = post("adjustments", decision, "credit", 201);
        assertEquals(saved, post("adjustments", decision, "credit", 200));
        var request = request(3, "delay");
        request.put("termId", term);
        post("refunds", request, "delay", 409);
        post("renewals", renewal(3, 0), "renew", 409);
        post("renewals", renewal(3, 160), "renew", 201);
        var next = read().get("terms").get(1);
        assertEquals(14240, next.get("amount").asInt());
        assertEquals(160, next.get("credit").asInt());
        decision.putAll(Map.of("kind", "reopen", "version", 4));
        post("adjustments", decision, "undo", 409);
        var id = post("refunds", request(4, "failure"), "request", 201).get("id").asString();
        post("refunds", confirm(5, id, 38400), "confirm", 400);
        post("refunds", confirm(5, id, 38240), "confirm", 201);
    }

    @Test
    void onlyTheActualTransferReducesTheBalanceAndEnablesCancellation() throws Exception {
        enroll(38400);
        var id = post("refunds", request(1, "failure"), "request", 201).get("id").asString();
        post("refunds", request(2, "failure"), "again", 400);
        post("refunds", confirm(2, id, 38401), "confirm", 400);
        post("refunds", confirm(2, id, 38400), "confirm", 201);
        var cancel = new HashMap<String, Object>(Map.of("id", term, "version", 3, "cancel", true, "reason", "제공 불가"));
        assertEquals("PAID", edit(cancel, 409).get("code").asString());
        var send = transfer(3, id, 38400);
        send.put("verified", "true");
        post("refunds", send, "paid", 400);
        send.put("verified", true);
        var saved = post("refunds", send, "paid", 201);
        assertEquals(saved, post("refunds", send, "paid", 200));
        assertEquals(1, read().get("payments").get(0).get("refunds").size());
        var tasks = api.get("/tasks?platformId=" + provider);
        assertEquals(1, tasks.size());
        assertEquals("계약 확인", tasks.get(0).get("category").asString());
        assertEquals("ready", read().get("seats").get(0).get("status").asString());
        post("refunds", request(4, "failure"), "again", 400);
        release(1, 409);
        cancel.put("version", 4);
        edit(cancel, 200);
        assertEquals("이용 종료", api.get("/tasks?platformId=" + provider).get(0).get("category").asString());
        release(1, 200);
        var b = read();
        assertTrue(b.get("terms").get(0).get("canceled").asBoolean());
        var refund = b.get("payments").get(0).get("refunds").get(0);
        assertEquals("sent", refund.get("status").asString());
        assertEquals("2026-01-01", refund.get("date").asString());
    }

    @Test
    void refundingOnlyTheRenewalLeavesThePaidCurrentTermInvitable() throws Exception {
        enroll(38400);
        post("renewals", renewal(1, 0), "renew", 201);
        var b = read();
        payment = paymentFor(b, b.get("terms").get(1)).get("id").asString();
        var id = post("refunds", request(2, "withdrawal"), "request", 201).get("id").asString();
        post("refunds", confirm(3, id, 14400), "confirm", 201);
        post("refunds", transfer(4, id, 14400), "send", 201);
        assertEquals("초대 대기", api.get("/tasks?platformId=" + provider).get(0).get("category").asString());
    }

    @Test
    void canceledUnpaidTermAllowsTheSamePeriodAgainWithoutReopeningTheOldBill() throws Exception {
        enroll(0);
        post("renewals", renewal(1, 0), "unpaid", 409);
        var bill = read().get("terms").get(0).get("orderId").asString();
        edit(Map.of("id", term, "version", 1, "reason", "취소", "cancel", true), 200);
        post("payments", Map.of("version", 2, "orderId", bill, "amount", 38400, "date", "2026-01-01", "payer", "하늘"),
                "cancelled", 409);
        order.remove("contact");
        order.putAll(Map.of("buyerId", buyer, "memberId", member, "version", 1, "confirmed", true));
        api.send("POST", "/enrollments", order, csrf, 201, provider + "again");
        var b = read();
        assertEquals(2, b.get("terms").size());
        assertTrue(b.get("terms").get(0).get("canceled").asBoolean());
        assertTrue(b.get("payments").isEmpty());
        release(1, 409);
        edit(Map.of("id", b.get("terms").get(1).get("id").asString(), "version", 3, "reason", "취소", "cancel", true), 200);
        release(1, 200);
        group.putAll(Map.of("version", 2, "subscriptionIds", List.of()));
        api.send("PATCH", "/groups/" + family, group, csrf, 200);
        contract.putAll(Map.of("version", 0, "endsOn", "2025-12-31"));
        api.send("PATCH", "/subscriptions/" + subscription, contract, csrf, 200);
        api.post("/accounts/" + owner + "/archive", Map.of("version", 0), 200);
        var archive = api.get("/archive?platformId=" + provider).get(0);
        assertEquals(2, archive.get("trades").asInt());
        assertTrue(archive.get("blockers").isEmpty());
    }

    @Test
    void termsAreRevalidatedAgainstTheCurrentAccountAndSupplyButNewSeatToggleDoesNotAffectRenewal() throws Exception {
        enroll(38400);
        var path = "/accounts/" + owner;
        api.send("PATCH", path, Map.of("version", 0, "allowNew", false, "accountStatus", "verification"), csrf, 200);
        post("renewals", renewal(1, 0), "renew", 409);
        api.send("PATCH", path, Map.of("version", 1, "accountStatus", "active"), csrf, 200);
        contract.putAll(Map.of("version", 0, "deal", "student", "benefitEnd", "2026-10-30"));
        api.send("PATCH", "/subscriptions/" + subscription, contract, csrf, 200);
        post("renewals", renewal(1, 0), "renew", 409);
        edit(Map.of("id", term, "version", 1, "end", "2026-10-31", "reason", "기간 변경"), 400);
        contract.putAll(Map.of("version", 1, "benefitEnd", "2026-10-31"));
        api.send("PATCH", "/subscriptions/" + subscription, contract, csrf, 200);
        var data = renewal(1, 0);
        data.remove("payment");
        post("renewals", data, "renew", 409);
        post("renewals", renewal(1, 0), "renew", 201);
        assertEquals(2, read().get("terms").size());
    }

    @Test
    void crossCycleSendRequiresReviewAndReopeningPreservesTheFirstPrice() throws Exception {
        var second = create("/subscriptions", contract);
        group.putAll(Map.of("version", 0, "subscriptionIds", List.of(subscription, second)));
        api.send("PATCH", "/groups/" + family, group, csrf, 200);
        var extra = new HashMap<>(quote);
        extra.putAll(Map.of("subscriptionId", second, "start", "2025-12-01", "basis", "full"));
        order.putAll(Map.of("version", 1, "lines", List.of(quote, extra)));
        enroll(76800);
        send(2, "2026-01-01");
        var adjusted = read().get("terms");
        for (var item : adjusted) {
            assertTrue(item.has("adjustment"));
            assertTrue(item.get("adjustment").get("review").asBoolean());
            assertEquals("2026-08-31", item.get("adjustment").get("end").asString());
        }
        post("adjustments", Map.of("version", 2, "termId", term, "agreed", true, "kind", "credit", "memo", "합의"), "credit", 409);
        var decision = Map.of("version", 2, "termId", term, "agreed", true, "kind", "keep", "memo", "합의");
        post("adjustments", decision, "keep", 201);
        post("adjustments", Map.of("version", 3, "termId", term, "agreed", true, "kind", "reopen", "memo", "재검토"), "reopen", 201);
        assertFalse(read().get("terms").get(0).get("adjustment").has("decision"));
    }

    @Test
    void aDelayRefundAndCreditAreMutuallyExclusiveUntilWithdrawal() throws Exception {
        enroll(38400);
        send(1, "2025-12-02");
        var request = request(2, "delay");
        post("refunds", request, "delay", 409);
        request.put("termId", term);
        var id = post("refunds", request, "delay", 201).get("id").asString();
        var decision = new HashMap<String, Object>(Map.of("version", 3, "termId", term, "kind", "credit", "agreed", true, "memo", "동의"));
        post("adjustments", decision, "credit", 409);
        post("refunds", confirm(3, id, 161), "amount", 400);
        var amount = confirm(3, id, 160);
        amount.putAll(Map.of("basis", "합의한 지연 차액", "loss", 10));
        post("refunds", amount, "amount", 201);
        post("refunds", Map.of("version", 4, "paymentId", payment, "id", id, "action", "withdraw", "memo", "철회",
                "amount", 0, "verified", false), "undo", 201);
        decision.put("version", 5);
        post("adjustments", decision, "credit", 201);
        var b = read();
        assertEquals("credit", b.get("terms").get(0).get("adjustment").get("decision").get("kind").asString());
        var refund = b.get("payments").get(0).get("refunds").get(0);
        assertEquals("withdrawn", refund.get("status").asString());
        assertEquals("철회", refund.get("withdrawn").asString());
        assertEquals(160, refund.get("amount").asInt());
        assertEquals(10, refund.get("loss").asInt());
        assertEquals("합의한 지연 차액", refund.get("basis").asString());
    }

    @Test
    void refundFeeRequiresExplicitEvidenceAndPendingRefundBlocksErasure() throws Exception {
        enroll(38400);
        api.post("/accounts/" + owner + "/archive", Map.of("version", 0), 200);
        var id = post("refunds", request(1, "cancel"), "open", 201).get("id").asString();
        var data = confirm(2, id, 30100);
        data.putAll(Map.of("used", 4800, "fee", 3361, "loss", 4000, "basis", "확인", "verified", true));
        post("refunds", data, "amount", 400);
        data.putAll(Map.of("fee", 3000, "loss", 2900));
        post("refunds", data, "amount", 400);
        data.putAll(Map.of("loss", 3000, "verified", false));
        post("refunds", data, "amount", 400);
        data.put("verified", true);
        post("refunds", data, "amount", 201);
        var archive = "/archive?platformId=" + provider;
        assertTrue(api.get(archive).get(0).get("blockers").toString().contains("처리 중인 환불"));
        var send = transfer(3, id, 30100);
        for (var date : List.of("2025-11-30", "2026-01-02", "2026-02-30")) {
            send.put("date", date);
            post("refunds", send, "sent", 400);
        }
        post("refunds", transfer(3, id, 30100), "sent", 201);
        assertFalse(api.get(archive).get(0).get("blockers").toString().contains("처리 중인 환불"));
        var next = post("refunds", request(4, "outage"), "next", 201).get("id").asString();
        post("refunds", confirm(5, next, 8301), "second", 400);
        post("refunds", confirm(5, next, 8300), "second", 201);
    }

    @Test
    void anUnassignedPaymentWithAPendingRefundCannotBeLinkedUntilWithdrawn() throws Exception {
        enroll(38400);
        var early = Map.of("version", 1, "amount", 14400, "payer", "선입금", "date", "2025-12-15", "memo", "");
        payment = post("payments", early, "early", 201).get("id").asString();
        var id = post("refunds", request(2, "excess"), "open", 201).get("id").asString();
        var renew = renewal(3, 0);
        renew.put("payment", Map.of("paymentId", payment, "agreed", true, "memo", ""));
        assertEquals("INVALID_LINK", post("renewals", renew, "renew", 409).get("code").asString());
        assertEquals(1, read().get("terms").size());
        post("refunds", Map.of("version", 3, "paymentId", payment, "id", id, "action", "withdraw", "memo", "철회"), "undo", 201);
        renew.put("version", 4);
        post("renewals", renew, "renew", 201);
        var b = read();
        assertEquals(2, b.get("payments").size());
        var linked = paymentFor(b, b.get("terms").get(1));
        assertEquals(payment, linked.get("id").asString());
        assertEquals("선입금", linked.get("payer").asString());
    }

    @Test
    void cancelingAFullyRefundedRenewalCannotRestoreAnAlreadyUsedCredit() throws Exception {
        enroll(38400);
        send(1, "2025-12-02");
        post("adjustments", Map.of("version", 2, "termId", term, "kind", "credit", "agreed", true, "memo", "합의"), "c", 201);
        post("renewals", renewal(3, 160), "first", 201);
        var b = read();
        var extended = b.get("terms").get(1);
        payment = paymentFor(b, extended).get("id").asString();
        var id = post("refunds", request(4, "failure"), "r", 201).get("id").asString();
        post("refunds", confirm(5, id, 14240), "v", 201);
        post("refunds", transfer(6, id, 14240), "s", 201);
        edit(Map.of("version", 7, "id", extended.get("id").asString(), "cancel", true, "reason", "환불"), 200);
        assertTrue(read().get("terms").get(0).get("adjustment").get("decision").get("applied").asBoolean());
        post("adjustments", Map.of("version", 8, "termId", term, "kind", "reopen", "agreed", true, "memo", "취소"), "u", 409);
        post("renewals", renewal(8, 160), "again", 409);
        post("renewals", renewal(8, 0), "again", 201);
        var after = read();
        assertEquals(14400, after.get("terms").get(2).get("amount").asInt());
        assertEquals(3, after.get("payments").size());
    }

    @Test
    void groupedRenewalIsAtomicAndRejectsStaleAmountsAndDuplicateOrOverlappingLines() throws Exception {
        var second = create("/subscriptions", contract);
        group.putAll(Map.of("version", 0, "subscriptionIds", List.of(subscription, second)));
        api.send("PATCH", "/groups/" + family, group, csrf, 200);
        var extra = new HashMap<>(quote);
        extra.putAll(Map.of("subscriptionId", second, "months", 7, "base", 33600, "amount", 33600, "end", "2026-06-30"));
        order.putAll(Map.of("version", 1, "lines", List.of(quote, extra)));
        enroll(72000);
        var before = read();
        var other = before.get("terms").get(1).get("id").asString();
        var july = Map.of("previous", term, "months", 3, "start", "2026-08-01", "end", "2026-10-31",
                "amount", 14400, "monthlyWon", 4800, "credit", 0, "name", "Family");
        var june = new HashMap<String, Object>(july);
        var input = Map.of("version", 1, "lines", List.of(july, june), "payment",
                Map.of("amount", 28800, "date", "2026-01-01", "payer", "거래"));
        post("renewals", input, "group", 409);
        june.putAll(Map.of("previous", other, "start", "2026-06-30", "end", "2026-09-30"));
        post("renewals", input, "group", 409);
        june.putAll(Map.of("start", "2026-07-01", "amount", 14399));
        post("renewals", input, "group", 409);
        assertEquals(before, read());
        june.put("amount", 14400);
        post("renewals", input, "group", 201);
        var b = read();
        assertEquals(4, b.get("terms").size());
        assertEquals(2, b.get("payments").size());
        assertEquals(b.get("terms").get(2).get("orderId"), b.get("terms").get(3).get("orderId"));
        assertEquals(28800, paymentFor(b, b.get("terms").get(2)).get("amount").asInt());
    }

    @Test
    void zeroDueRenewalUsesTheExactCreditWithoutASecondPayment() throws Exception {
        enroll(38400);
        send(1, "2025-12-31");
        post("adjustments", Map.of("version", 2, "termId", term, "kind", "credit", "agreed", true, "memo", "합의"), "credit", 201);
        var line = Map.of("previous", term, "months", 1, "start", "2026-08-01", "end", "2026-08-31",
                "amount", 0, "monthlyWon", 4800, "credit", 4800, "name", "Family");
        var input = new HashMap<String, Object>(Map.of("version", 3, "lines", List.of(line), "payment",
                Map.of("amount", 1, "date", "2026-01-01", "payer", "거래")));
        post("renewals", input, "zero", 409);
        input.remove("payment");
        post("renewals", input, "zero", 201);
        var renewed = read().get("terms").get(1);
        assertEquals(0, renewed.get("amount").asInt());
        edit(Map.of("id", renewed.get("id").asString(), "version", 4, "cancel", true, "reason", "시작 전 중단"), 200);
        var after = read();
        assertTrue(after.get("terms").get(1).get("canceled").asBoolean());
        assertTrue(after.get("terms").get(0).get("adjustment").get("decision").get("applied").asBoolean());
        assertEquals(1, after.get("payments").size());
        post("renewals", renewal(5, 4800), "reapply", 409);
    }

    @Test
    void concurrentRefundSendsRecordOneTransferAndRejectImproperAmountsAndReusedKeys() throws Exception {
        enroll(38400);
        var id = post("refunds", request(1, "outage"), "r", 201).get("id").asString();
        var data = confirm(2, id, 1000);
        for (var invalid : List.of(0, -1, "1000", 1.5, 9007199254740992L)) {
            data.put("amount", invalid);
            post("refunds", data, "v", 400);
        }
        data.putAll(Map.of("amount", 1000, "fee", 1, "verified", true, "basis", "확인", "loss", 1));
        assertEquals("INVALID_DEDUCTION", post("refunds", data, "v", 400).get("code").asString());
        post("refunds", confirm(2, id, 1000), "v", 201);
        post("refunds", transfer(3, id, 999), "send", 400);
        var path = "/buyers/" + buyer + "/refunds";
        var sent = transfer(3, id, 1000);
        var a = api.sendAsync("POST", path, sent, csrf, provider + "send");
        var b = api.sendAsync("POST", path, sent, csrf, provider + "send");
        assertEquals(List.of(200, 201), Stream.of(a.get().statusCode(), b.get().statusCode()).sorted().toList());
        assertEquals("REQUEST_KEY_REUSED", post("refunds", transfer(3, id, 1001), "send", 409).get("code").asString());
        post("refunds", transfer(4, id, 1000), "again", 400);
        assertEquals(4, read().get("version").asInt());
        assertEquals(1, read().get("payments").get(0).get("refunds").size());
    }

    @Test
    void delayRefundRequiresAnExistingPositiveDifferenceOnTheSameBill() throws Exception {
        enroll(38400);
        var data = request(1, "delay");
        assertEquals("ALREADY_HANDLED", post("refunds", data, "delay", 409).get("code").asString());
        data.put("termId", term);
        post("refunds", data, "delay", 409);
        send(1, "2025-12-02");
        data.putAll(Map.of("version", 2, "termId", "unknown"));
        post("refunds", data, "delay", 409);
        post("renewals", renewal(2, 0), "renew", 201);
        var b = read();
        data.putAll(Map.of("version", 3, "termId", term, "paymentId",
                paymentFor(b, b.get("terms").get(1)).get("id").asString()));
        post("refunds", data, "delay", 409);
        data.put("paymentId", payment);
        var id = post("refunds", data, "delay", 201).get("id").asString();
        post("refunds", confirm(4, id, 161), "confirm", 400);
        post("refunds", confirm(4, id, 160), "confirm", 201);
        post("refunds", transfer(5, id, 160), "send", 201);
        data.put("version", 6);
        post("refunds", data, "again", 409);
    }

    @Test
    void anOlderDelayRequestWithNoTermCanOnlyBeWithdrawn() throws Exception {
        enroll(38400);
        var jdbc = app.getBean(JdbcTemplate.class);
        var id = jdbc.queryForObject("""
                INSERT INTO refund (payment_id, reason, requested_at, due_on, memo, amount_won)
                VALUES (?, 'delay', now(), '2026-01-03', '이전 접수', 0) RETURNING id
                """, String.class, payment);
        post("refunds", confirm(1, id, 160), "confirm", 409);
        jdbc.update("UPDATE refund SET status = 'confirmed', amount_won = 160 WHERE id = ?", id);
        post("refunds", transfer(1, id, 160), "send", 409);
        post("refunds", Map.of("version", 1, "paymentId", payment, "id", id, "action", "withdraw", "memo", "오류 정정"), "undo", 201);
    }

    @Test
    void zeroWonFirstDayBeforeUseNeedsExplicitCancellationAndSeparateReturn() throws Exception {
        quote.putAll(Map.of("start", "2026-07-31", "cycleStart", "2026-07-01", "firstEnd", "2026-07-31", "basis", "2026-07-31",
                "months", 1, "base", 4800, "days", 30, "amount", 0, "deduction", 4800));
        enroll(0);
        assertEquals("초대 대기", api.get("/tasks?platformId=" + provider).get(0).get("category").asString());
        release(1, 409);
        edit(Map.of("id", term, "version", 1, "cancel", true, "reason", " "), 400);
        edit(Map.of("id", term, "version", 1, "cancel", "true", "reason", "이용 전 취소"), 400);
        edit(Map.of("id", term, "version", 1, "cancel", true, "reason", "이용 전 취소"), 200);
        var b = read();
        assertTrue(b.get("terms").get(0).get("canceled").asBoolean());
        assertTrue(b.get("payments").isEmpty());
        assertEquals("ready", b.get("seats").get(0).get("status").asString());
        release(1, 200);
    }

    @Test
    void aZeroWonTermThatAlreadyStartedCannotBeCanceled() throws Exception {
        quote.putAll(Map.of("start", "2025-12-31", "end", "2025-12-31", "basis", "2025-12-31",
                "months", 1, "base", 4800, "days", 30, "amount", 0, "deduction", 4800));
        enroll(0);
        edit(Map.of("id", term, "version", 1, "cancel", true, "reason", "시작 후 취소"), 409);
        assertFalse(read().get("terms").get(0).get("canceled").asBoolean());
    }
}
