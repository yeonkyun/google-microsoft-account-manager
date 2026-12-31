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
class CashDashboardTest {
    private ConfigurableApplicationContext app;
    private TestClient api;
    private int sequence;
    private String csrf, provider, owner, subscription;
    private Map<String, Object> contract, rate, input;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(CashDashboardTest.class);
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
        provider = create("/platforms", Map.of("name", "Cash " + ++sequence));
        owner = create("/accounts", Map.of("platformId", provider, "email", "owner@example.invalid", "accountStatus", "active"));
        var plan = create("/plans", Map.of("platformId", provider, "name", "Family", "currency", "JPY", "cost", "1000",
                "monthlyWon", 4800, "mode", "group", "cycle", 1, "workspace", false, "reminderIds", List.of("billing", "benefit")));
        contract = new HashMap<>(Map.of("platformId", provider, "accountId", owner, "planId", plan, "planVersion", 0,
                "deal", "regular", "start", "2025-01-01", "paidThrough", "2025-12-31", "cycle", 1, "cost", "1000"));
        contract.putAll(Map.of("custom", Map.of(), "sharing", true, "verified", true, "nextBill", "2026-01-01",
                "maintainUntil", "2026-12-31"));
        subscription = create("/subscriptions", contract);
        rate = new HashMap<>(Map.of("platformId", provider, "currency", "JPY", "unit", 100, "date", "2025-12-31", "rate", "920.25"));
        input = new HashMap<>(Map.of("subscriptionId", subscription, "version", 0, "due", "2026-01-01", "date", "2025-12-31", "cost", "1000"));
        input.put("won", null);
    }

    private String create(String path, Object body) throws Exception {
        return api.post(path, body, 201).get("id").asString();
    }

    private JsonNode list(String path) throws Exception {
        return api.get("/" + path + "?platformId=" + provider);
    }

    private JsonNode charge(Object body, String key, int status) throws Exception {
        return api.send("POST", "/charges", body, csrf, status, provider + key);
    }

    private void change(Map<String, Object> fields) throws Exception {
        contract.putAll(fields);
        api.send("PATCH", "/subscriptions/" + subscription, contract, csrf, 200);
    }

    @Test
    void unknownRateAndPendingWonStayUnknownUntilConfirmedOnTheOriginalPayment() throws Exception {
        assertTrue(list("rates").isEmpty());
        var pending = charge(input, "pay", 201);
        assertTrue(pending.get("won").isNull());
        assertFalse(pending.has("rate"));
        assertEquals(pending, charge(input, "pay", 200));
        assertEquals("청구 미확정", list("tasks").get(0).get("category").asString());
        var confirm = Map.of("id", pending.get("id").asString(), "won", 9350);
        var actual = charge(confirm, "confirm", 201);
        assertEquals(actual, charge(confirm, "confirm", 200));
        charge(confirm, "again", 409);
        assertEquals("REQUEST_KEY_REUSED", charge(confirm, "pay", 409).get("code").asString());
        assertEquals(1, list("charges").size());
        assertEquals(actual, list("charges").get(0));
        assertEquals("2025-12-31", actual.get("date").asString());
        assertEquals(9350, actual.get("won").asInt());
        assertTrue(list("tasks").isEmpty());
        assertTrue(api.get("/charges?platformId=microsoft").isEmpty());
    }

    @Test
    void savedRatesAreScopedAndNeverRepriceACharge() throws Exception {
        var saved = api.send("PUT", "/rates", rate, csrf, 200);
        assertEquals(saved, list("rates").get(0));
        input.put("rate", saved);
        var pending = charge(input, "pay", 201);
        rate.put("rate", "1234.000025");
        api.send("PUT", "/rates", rate, csrf, 200);
        assertEquals(1, list("rates").size());
        assertEquals("1234.000025", list("rates").get(0).get("rate").asString());
        assertTrue(api.get("/rates?platformId=microsoft").isEmpty());
        var actual = charge(Map.of("id", pending.get("id").asString(), "won", 9350), "confirm", 201);
        assertEquals("JPY", actual.get("currency").asString());
        assertEquals("1000", actual.get("cost").asString());
        assertEquals("920.25", actual.get("rate").get("rate").asString());
        assertEquals(100, actual.get("rate").get("unit").asInt());
        assertEquals("2025-12-31", actual.get("rate").get("date").asString());
        assertEquals(actual, list("charges").get(0));
    }

    @Test
    void ratesAndChargesRejectInvalidUnitsAmountsDatesAndVersions() throws Exception {
        for (var entry : Map.of("rate", "0", "unit", 10, "date", "2026-01-02", "currency", "KRW").entrySet()) {
            var invalid = new HashMap<>(rate);
            invalid.put(entry.getKey(), entry.getValue());
            api.send("PUT", "/rates", invalid, csrf, 400);
            input.put("rate", invalid);
            charge(input, "pay", 400);
        }
        rate.put("platformId", "microsoft");
        input.put("rate", rate);
        charge(input, "pay", 400);
        rate.remove("platformId");
        input.put("cost", "9007199254740991");
        charge(input, "pay", 400);
        input.put("cost", "1000");
        rate.put("platformId", provider);
        for (var value : List.of(10, "0.0000001", "-1", "1e3", "12345678901")) {
            rate.put("rate", value);
            api.send("PUT", "/rates", rate, csrf, 400);
        }
        input.remove("rate");
        input.remove("won");
        charge(input, "pay", 400);
        for (var won : List.of(-1, 1.5, "1", 9007199254740992L)) {
            input.put("won", won);
            charge(input, "pay", 400);
        }
        input.put("won", 0);
        for (var entry : Map.of("due", "2026-01-02", "date", "2025-02-29", "cost", "1000.1", "platformId", "microsoft").entrySet()) {
            var invalid = new HashMap<>(input);
            invalid.put(entry.getKey(), entry.getValue());
            charge(invalid, "pay", 400);
        }
        var future = new HashMap<>(input);
        future.put("date", "2026-01-02");
        charge(future, "pay", 400);
        api.post("/charges", input, 400);
        input.put("version", 1);
        charge(input, "pay", 409);
        assertTrue(list("charges").isEmpty());
        assertTrue(list("rates").isEmpty());
        input.put("version", 0);
        assertEquals(0, charge(input, "pay", 201).get("won").asInt());
    }

    @Test
    void concurrentHistoricalDatesInOneCycleProduceOneExpenseWithoutMovingTheSchedule() throws Exception {
        input.putAll(Map.of("due", "2025-12-01", "won", 9000));
        var other = new HashMap<>(input);
        other.put("due", "2025-12-31");
        var first = api.sendAsync("POST", "/charges", input, csrf, provider + "a");
        var second = api.sendAsync("POST", "/charges", other, csrf, provider + "b");
        assertEquals(List.of(201, 409), Stream.of(first.get().statusCode(), second.get().statusCode()).sorted().toList());
        assertEquals(1, list("charges").size());
        assertEquals(0, list("subscriptions").get(0).get("version").asInt());
        assertEquals("다음 결제", list("tasks").get(0).get("category").asString());
    }

    @Test
    void februaryRetainsTheOriginalMonthEndAndManualDatesResetTheAnchor() throws Exception {
        change(Map.of("version", 0, "start", "2024-12-31", "nextBill", "2025-01-31", "paidThrough", "2025-01-30"));
        input.putAll(Map.of("due", "2025-01-31", "version", 1, "won", 9100));
        charge(input, "jan", 201);
        assertEquals("2025-02-28", list("subscriptions").get(0).get("nextBill").asString());
        input.putAll(Map.of("due", "2025-02-01", "version", 2));
        charge(input, "duplicate", 409);
        input.put("due", "2025-02-28");
        charge(input, "feb", 201);
        var row = list("subscriptions").get(0);
        assertEquals("2025-03-31", row.get("nextBill").asString());
        assertEquals("2025-03-30", row.get("paidThrough").asString());
        change(Map.of("version", 3, "nextBill", "2025-04-05", "paidThrough", "2025-12-31"));
        input.putAll(Map.of("due", "2025-04-05", "version", 4));
        charge(input, "apr", 201);
        row = list("subscriptions").get(0);
        assertEquals("2025-05-05", row.get("nextBill").asString());
        assertEquals("2025-04-05", row.get("billingAnchor").asString());
        assertEquals("2025-12-31", row.get("paidThrough").asString());
    }

    @Test
    void annualChargeUsesOneYearAndRestoresLeapDay() throws Exception {
        change(Map.of("version", 0, "cycle", 12, "start", "2020-02-29", "nextBill", "2023-02-28", "paidThrough", "2023-02-27"));
        input.putAll(Map.of("due", "2023-02-28", "version", 1, "won", 12000));
        charge(input, "year", 201);
        assertEquals("2024-02-29", list("subscriptions").get(0).get("nextBill").asString());
        input.putAll(Map.of("due", "2024-02-28", "version", 2));
        charge(input, "duplicate", 409);
    }

    @Test
    void manuallyShiftingOnlyTheAnnualMonthStartsANewYearOfCoverage() throws Exception {
        change(Map.of("version", 0, "cycle", 12, "start", "2024-01-01", "nextBill", "2025-02-01", "paidThrough", "2025-01-31"));
        assertEquals("2025-02-01", list("subscriptions").get(0).get("billingAnchor").asString());
        // 월 변경을 반영하지 않던 기존 데이터도 다음 결제 때 바로잡는다.
        app.getBean(JdbcTemplate.class).update("UPDATE subscription SET billing_anchor = starts_on WHERE id = ?", subscription);
        input.putAll(Map.of("due", "2025-02-01", "version", 1, "won", 12000));
        charge(input, "year", 201);
        var sub = list("subscriptions").get(0);
        assertEquals("2026-02-01", sub.get("nextBill").asString());
        assertEquals("2025-02-01", sub.get("billingAnchor").asString());
        assertEquals("2026-01-31", sub.get("paidThrough").asString());
    }

    @Test
    void concurrentCardConfirmationsCanOnlySetTheOriginalChargeOnce() throws Exception {
        var pending = charge(input, "pay", 201);
        var id = pending.get("id").asString();
        charge(Map.of("id", id, "won", 4000, "platformId", "microsoft"), "other", 409);
        var a = api.sendAsync("POST", "/charges", Map.of("id", id, "won", 9000), csrf, provider + "a");
        var b = api.sendAsync("POST", "/charges", Map.of("id", id, "won", 9300), csrf, provider + "b");
        assertEquals(List.of(201, 409), Stream.of(a.get().statusCode(), b.get().statusCode()).sorted().toList());
        assertEquals(a.get().statusCode() == 201 ? 9000 : 9300, list("charges").get(0).get("won").asInt());
        assertEquals(pending, charge(input, "pay", 200));
        assertEquals(1, list("charges").size());
    }

    @Test
    void actualPaymentAdvancesAnUnknownBenefitScheduleWithoutPromisingCoverage() throws Exception {
        change(Map.of("version", 0, "deal", "student", "maintainUntil", ""));
        var tasks = list("tasks");
        assertEquals(1, tasks.size());
        assertEquals("다음 결제", tasks.get(0).get("category").asString());
        assertEquals("2026-01-01", tasks.get(0).get("date").asString());
        input.put("version", 1);
        var pending = charge(input, "pay", 201);
        var saved = list("subscriptions").get(0);
        assertEquals("2026-02-01", saved.get("nextBill").asString());
        assertEquals(2, saved.get("version").asInt());
        assertEquals("2025-12-31", saved.get("paidThrough").asString());
        assertEquals("", saved.get("through").asString());
        charge(Map.of("id", pending.get("id").asString(), "won", 9200), "confirm", 201);
        assertEquals(saved, list("subscriptions").get(0));
        change(Map.of("version", 2, "deal", "regular", "nextBill", "2026-02-01"));
        assertTrue(list("tasks").isEmpty());
        assertEquals(1, list("charges").size());
    }

    @Test
    void trialPaymentDoesNotExtendPastTheBenefitOrSubscriptionEnd() throws Exception {
        change(Map.of("version", 0, "deal", "trial", "benefitEnd", "2026-01-10", "endsOn", "2026-01-20"));
        input.putAll(Map.of("version", 1, "won", 0));
        charge(input, "trial", 201);
        var saved = list("subscriptions").get(0);
        assertEquals("2026-02-01", saved.get("nextBill").asString());
        assertEquals("2026-01-10", saved.get("paidThrough").asString());
    }

    @Test
    void editsCannotReturnToARecordedChargeButHistoricalCostsCanStillBeAdded() throws Exception {
        input.put("won", 9300);
        charge(input, "payment", 201);
        var saved = list("subscriptions").get(0);
        for (var due : List.of("2026-01-01", "2025-12-15")) {
            contract.putAll(Map.of("version", 1, "nextBill", due));
            var error = api.send("PATCH", "/subscriptions/" + subscription, contract, csrf, 409);
            assertEquals("CHARGE_CONFLICT", error.get("code").asString());
            assertEquals(saved, list("subscriptions").get(0));
        }
        change(Map.of("version", 1, "nextBill", ""));
        input.putAll(Map.of("version", 2, "due", "2025-12-01"));
        charge(input, "historical", 201);
        assertEquals(2, list("charges").size());
        assertEquals("", list("subscriptions").get(0).get("nextBill").asString());
    }

    @Test
    void anOldDuplicateScheduleHidesOnlyItsAlreadyPaidReminder() throws Exception {
        input.put("won", 9200);
        charge(input, "paid", 201);
        var jdbc = app.getBean(JdbcTemplate.class);
        jdbc.update("UPDATE subscription SET next_bill = '2026-01-01', deal = 'student', benefit_end = '2026-01-02' WHERE id = ?", subscription);
        var tasks = list("tasks");
        assertEquals(1, tasks.size());
        assertEquals("학생 혜택 종료", tasks.get(0).get("category").asString());
    }

    @Test
    void pendingCardBlocksErasureAndConfirmedChargesSurviveErasure() throws Exception {
        change(Map.of("version", 0, "endsOn", "2025-12-31"));
        input.putAll(Map.of("version", 1, "due", "2025-12-01"));
        var id = charge(input, "pay", 201).get("id").asString();
        var path = "/accounts/" + owner;
        api.post(path + "/archive", Map.of("version", 0), 200);
        var archived = list("archive").get(0);
        assertEquals(1, archived.get("trades").asInt());
        assertTrue(archived.get("blockers").toString().contains("청구 미확정"));
        var confirmation = Map.of("action", "erase", "target", owner, "password", TestClient.PASSWORD);
        api.post("/session/confirm", confirmation, 200);
        api.post(path + "/erase", Map.of("version", 1), 409);
        var saved = charge(Map.of("id", id, "won", 9300), "confirm", 201);
        api.post("/session/confirm", confirmation, 200);
        api.post(path + "/erase", Map.of("version", 1), 200);
        assertEquals(saved, list("charges").get(0));
        input.put("due", "2025-11-01");
        charge(input, "deleted", 409);
        assertTrue(list("tasks").isEmpty());
    }

    private String enroll(boolean paid) throws Exception {
        var family = create("/groups", Map.of("platformId", provider, "accountId", owner, "name", "Group",
                "capacity", 1, "extra", 0, "subscriptionIds", List.of(subscription)));
        var quote = new HashMap<String, Object>(Map.of("subscriptionId", subscription, "name", "Family", "start", "2025-12-01",
                "end", "2026-01-31", "cycleStart", "2025-12-01", "firstEnd", "2025-12-31", "basis", "2025-12-01"));
        quote.putAll(Map.of("monthlyWon", 4800, "days", 0, "months", 2, "base", 9600, "deduction", 0, "amount", 9600));
        var order = new HashMap<String, Object>(Map.of("platformId", provider, "groupId", family, "version", 0, "payer", "가상",
                "contact", Map.of("channelId", "open", "value", "바다"), "email", "", "lines", List.of(quote)));
        if (paid) order.put("payment", Map.of("amount", 9600, "date", "2025-12-01", "memo", ""));
        var result = api.send("POST", "/enrollments", order, csrf, 201, provider);
        assertFalse(result.get("unassigned").asBoolean());
        return result.get("id").asString();
    }

    @Test
    void aFreeLineDoesNotTriggerAnInvitationUntilTheWholeBillIsSettled() throws Exception {
        var extra = create("/subscriptions", contract);
        var family = create("/groups", Map.of("platformId", provider, "accountId", owner, "name", "Group",
                "capacity", 1, "extra", 0, "subscriptionIds", List.of(subscription, extra)));
        var free = new HashMap<String, Object>(Map.of("subscriptionId", subscription, "name", "Family", "start", "2026-01-31",
                "end", "2026-01-31", "cycleStart", "2026-01-01", "firstEnd", "2026-01-31", "basis", "2026-01-31"));
        free.putAll(Map.of("monthlyWon", 4800, "days", 30, "months", 1, "base", 4800, "deduction", 4800, "amount", 0));
        var full = new HashMap<>(free);
        full.putAll(Map.of("subscriptionId", extra, "basis", "full", "days", 0, "deduction", 0, "amount", 4800));
        var order = Map.of("platformId", provider, "groupId", family, "version", 0, "payer", "가상",
                "contact", Map.of("channelId", "open", "value", "푸름"), "email", "", "lines", List.of(free, full));
        var buyer = api.send("POST", "/enrollments", order, csrf, 201, provider).get("id").asString();
        var tasks = list("tasks").toString();
        assertTrue(tasks.contains("총 4,800원 (1건)"));
        assertFalse(tasks.contains("초대 이메일"));
        var bill = list("buyers").get(0).get("terms").get(0).get("orderId").asString();
        api.send("POST", "/buyers/" + buyer + "/payments", Map.of("version", 1, "orderId", bill, "payer", "가상",
                "date", "2026-01-01", "amount", 4800), csrf, 201, provider);
        tasks = list("tasks").toString();
        assertTrue(tasks.contains("초대 이메일"));
        assertFalse(tasks.contains("입금 대기"));
    }

    @Test
    void expiredPaidSubscriptionCannotTriggerAnInvitationForAnUnpaidOneOnTheSameSeat() throws Exception {
        var buyer = enroll(false);
        var seat = list("buyers").get(0).get("seats").get(0);
        var family = seat.get("groupId").asString();
        var extra = create("/subscriptions", contract);
        api.send("PATCH", "/groups/" + family, Map.of("platformId", provider, "accountId", owner, "name", "Group",
                "capacity", 1, "extra", 0, "subscriptionIds", List.of(subscription, extra), "version", 1), csrf, 200);
        var past = new HashMap<String, Object>(Map.of("subscriptionId", extra, "name", "Family", "start", "2025-12-01",
                "end", "2025-12-31", "cycleStart", "2025-12-01", "firstEnd", "2025-12-31", "basis", "full"));
        past.putAll(Map.of("monthlyWon", 4800, "days", 0, "months", 1, "base", 4800, "deduction", 0, "amount", 4800));
        var order = Map.of("platformId", provider, "groupId", family, "version", 2, "payer", "가상",
                "buyerId", buyer, "memberId", seat.get("id").asString(), "confirmed", true, "email", "", "lines", List.of(past),
                "payment", Map.of("amount", 4800, "date", "2025-12-01"));
        assertFalse(api.send("POST", "/enrollments", order, csrf, 201, provider + "past").get("unassigned").asBoolean());
        var tasks = list("tasks").toString();
        assertTrue(tasks.contains("입금 대기"));
        assertFalse(tasks.contains("초대 이메일"));
    }

    @Test
    void tasksPrioritizeDueRefundsAndUnassignedPaymentsWhileCashStaysInEachActualMonth() throws Exception {
        var buyer = enroll(true);
        var path = "/buyers/" + buyer;
        var payment = list("buyers").get(0).get("payments").get(0).get("id").asString();
        api.send("POST", path + "/payments", Map.of("version", 1, "payer", "가상", "date", "2026-01-01",
                "amount", 2400), csrf, 201, provider);
        var id = api.send("POST", path + "/refunds", Map.of("version", 2, "action", "request", "reason", "excess",
                "paymentId", payment, "due", "2026-01-01", "memo", "가상 접수"), csrf, 201, provider).get("id").asString();
        var tasks = list("tasks");
        assertEquals(4, tasks.size());
        assertEquals("환불 접수", tasks.get(0).get("category").asString());
        assertEquals(path, tasks.get(0).get("path").asString());
        assertEquals("바다 (" + list("buyers").get(0).get("number").asString() + ")", tasks.get(0).get("target").asString());
        assertEquals("초과 입금 반환 (2025-12-01 입금분)", tasks.get(0).get("detail").asString());
        assertEquals("미배정 입금", tasks.get(1).get("category").asString());
        assertTrue(tasks.get(1).get("detail").asString().contains("2,400원"));
        assertEquals("초대 이메일", tasks.get(2).get("category").asString());
        assertTrue(tasks.get(3).get("schedule").asBoolean());
        assertTrue(api.get("/tasks?platformId=microsoft").isEmpty());
        api.send("POST", path + "/refunds", Map.of("version", 3, "action", "confirm", "paymentId", payment,
                "id", id, "amount", 400, "used", 0, "fee", 0), csrf, 201, provider + "confirm");
        var confirmed = list("tasks").get(0);
        assertEquals("환불 송금", confirmed.get("category").asString());
        assertEquals("초과 입금 반환 (환불액 400원, 2025-12-01 입금분)", confirmed.get("detail").asString());
        api.send("POST", path + "/refunds", Map.of("version", 4, "action", "send", "paymentId", payment,
                "id", id, "amount", 400, "verified", true, "date", "2026-01-01"), csrf, 201, provider + "sent");
        assertEquals(3, list("tasks").size());
        assertTrue(list("tasks").toString().contains("초대 이메일"));
        var payments = list("buyers").get(0).get("payments");
        assertEquals(2, payments.size());
        var sent = payments.get(0).get("id").asString().equals(payment) ? payments.get(0) : payments.get(1);
        assertEquals("2025-12-01", sent.get("date").asString());
        assertEquals(9600, sent.get("amount").asInt());
        assertEquals("2026-01-01", sent.get("refunds").get(0).get("date").asString());
        var refund = sent.get("refunds").get(0);
        assertEquals(400, refund.get("amount").asInt());
        input.put("won", 9350);
        charge(input, "charge", 201);
        charge(input, "charge", 200);
        var charges = list("charges");
        assertEquals(1, charges.size());
        var cost = charges.get(0);
        assertEquals("2025-12-31", cost.get("date").asString());
        assertEquals(250, sent.get("amount").asInt() - cost.get("won").asInt());
        var unassigned = payments.get(0).equals(sent) ? payments.get(1) : payments.get(0);
        assertEquals("2026-01-01", unassigned.get("date").asString());
        assertEquals(2000, unassigned.get("amount").asInt() - refund.get("amount").asInt());
    }

    @Test
    void invitationsAndAccountAttentionStayDistinctUntilTheWorkIsResolved() throws Exception {
        enroll(true);
        var seat = list("buyers").get(0).get("seats").get(0);
        var path = "/groups/" + seat.get("groupId").asString() + "/members";
        var member = new HashMap<String, Object>(Map.of("id", seat.get("id").asString(), "version", 1,
                "label", "바다", "email", "seat@example.invalid", "status", "sent", "sent", true, "sentOn", "2025-12-02"));
        api.post(path, member, 200);
        var tasks = list("tasks");
        assertEquals("초대일 변경", tasks.get(1).get("category").asString());
        assertEquals("수락 대기", tasks.get(2).get("category").asString());
        assertEquals("2025-12-02", tasks.get(2).get("date").asString());
        member.putAll(Map.of("version", 2, "status", "expired"));
        api.post(path, member, 200);
        assertEquals(2, list("tasks").size());
        member.putAll(Map.of("version", 3, "status", "failed"));
        api.post(path, member, 200);
        api.send("PATCH", "/accounts/" + owner, Map.of("version", 0, "accountStatus", "recovery"), csrf, 200);
        tasks = list("tasks");
        assertEquals("가입 확인", tasks.get(0).get("category").asString());
        assertEquals("복구 필요", tasks.get(2).get("category").asString());
        assertEquals("계정 상태 확인 (구독 1건)", tasks.get(2).get("detail").asString());
    }

    @Test
    void remindersRespectBenefitDeadlineAndUnpaidSeatsNeedNoInvite() throws Exception {
        enroll(false);
        var jdbc = app.getBean(JdbcTemplate.class);
        // 이미 약속한 기간보다 외부 혜택이 일찍 끝난 경우를 재현한다.
        jdbc.update("UPDATE subscription SET deal = 'student', benefit_end = '2026-01-03', next_bill = '2026-01-04' WHERE id = ?", subscription);
        var tasks = list("tasks");
        assertEquals(2, tasks.size());
        assertEquals("학생 혜택 종료", tasks.get(0).get("category").asString());
        assertEquals("Family 혜택 종료 후에도 2026-01-31까지 약정", tasks.get(0).get("detail").asString());
        assertEquals("입금 대기", tasks.get(1).get("category").asString());
        assertEquals("총 9,600원 (1건)", tasks.get(1).get("detail").asString());
        api.send("PATCH", "/reminders/benefit", Map.of("platformId", provider, "name", "학생 혜택 종료",
                "version", 0, "days", 2, "active", false), csrf, 200);
        assertEquals(1, list("tasks").size());
        jdbc.update("UPDATE term SET canceled = true WHERE subscription_id = ?", subscription);
        assertEquals("이용 종료", list("tasks").get(0).get("category").asString());
    }
}
