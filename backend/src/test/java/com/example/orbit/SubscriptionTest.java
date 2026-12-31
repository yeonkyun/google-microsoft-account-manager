package com.example.orbit;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SubscriptionTest {
    private ConfigurableApplicationContext app;
    private TestClient api;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(SubscriptionTest.class);
        api = new TestClient(app).login();
    }

    @AfterAll
    void close() {
        if (api != null) api.close();
        if (app != null) app.close();
    }

    private JsonNode change(String method, String path, Object input, int expected) throws Exception {
        return api.send(method, path, input, api.get("/csrf").get("token").asString(), expected);
    }

    private String create(String path, Object input) throws Exception {
        return api.post(path, input, 201).get("id").asString();
    }

    private String platform(String name) throws Exception {
        return create("/platforms", Map.of("name", name));
    }

    private String account(String provider, String name) throws Exception {
        return create("/accounts", Map.of("platformId", provider, "email", name + "@example.invalid"));
    }

    private Map<String, Object> plan(String provider) {
        return new HashMap<>(Map.of("platformId", provider, "name", "Orbit", "currency", "KRW", "cost", "29000",
                "monthlyWon", 4800, "cycle", 1, "mode", "group", "workspace", false, "perSeat", false,
                "reminderIds", List.of("billing", "benefit")));
    }

    private Map<String, Object> subscription(String provider, String owner, String plan) {
        var input = new HashMap<String, Object>(Map.of("platformId", provider, "accountId", owner, "planId", plan,
                "start", "2025-12-31", "paidThrough", "2026-01-30", "nextBill", "2026-01-31", "cost", "0",
                "deal", "regular", "cycle", 1, "version", 0));
        input.put("planVersion", 0);
        input.putAll(Map.of("sharing", true, "verified", true, "custom", Map.of(), "endsOn", "", "maintainUntil", "",
                "benefitEnd", "", "tiers", List.of(), "workspaceName", "", "id", ""));
        return input;
    }

    @Test
    void renewalMessageUsesTheCurrentPlatformAndRejectsInvalidOrStaleChanges() throws Exception {
        var id = platform("Renewals");
        var path = "/platforms/" + id + "/renewal-message";
        assertEquals(0, api.get(path).get("version").asInt());
        var input = Map.of("template", "{$구매자님}, 안녕하세요.\n{$구독이름} {$만료일} {$기간} {$연장일자} {$연장금액}", "version", 0);
        var saved = change("PATCH", path, input, 200);
        assertEquals(1, saved.get("version").asInt());
        assertEquals(input.get("template"), api.get(path).get("template").asString());
        assertEquals("VERSION_CONFLICT", change("PATCH", path, input, 409).get("code").asString());
        for (var text : List.of("   ", "{$알수없음}", "{$기간", "x".repeat(2001), "x\0")) {
            change("PATCH", path, Map.of("template", text, "version", 1), 400);
        }
        assertEquals(saved, api.get(path));
        assertTrue(api.get("/platforms/google/renewal-message").get("template").isNull());
        assertFalse(api.get("/activity?platformId=" + id).toString().contains("구독이름"));
    }

    @Test
    void defaultAndCustomRemindersAreVersionedAndScopedToOnePlatform() throws Exception {
        var provider = platform("Reminders");
        for (var id : List.of("google", "microsoft", provider)) {
            var rules = api.get("/reminders?platformId=" + id);
            assertEquals(4, rules.size());
            assertEquals("buyer", rules.get(0).get("kind").asString());
            assertEquals("billing", rules.get(1).get("id").asString());
            assertEquals(3, rules.get(1).get("days").asInt());
        }
        var body = Map.of("platformId", provider, "name", " 계약 확인 ", "days", 0, "active", true);
        var rule = api.post("/reminders", body, 201);
        assertEquals("custom", rule.get("kind").asString());
        assertEquals("계약 확인", rule.get("name").asString());
        assertEquals("INVALID_REMINDER", api.post("/reminders", body, 400).get("code").asString());
        for (var days : List.of(-1, 1.5, 9_007_199_254_740_991L)) {
            api.post("/reminders", Map.of("platformId", provider, "name", "기간", "days", days, "active", true), 400);
        }
        var patch = Map.of("platformId", provider, "version", 0, "name", "결제일", "days", 9, "active", false);
        var billing = change("PATCH", "/reminders/billing", patch, 200);
        assertEquals(1, billing.get("version").asInt());
        assertFalse(billing.get("active").asBoolean());
        assertEquals("VERSION_CONFLICT", change("PATCH", "/reminders/billing", patch, 409).get("code").asString());
        assertEquals(3, api.get("/reminders?platformId=google").get(1).get("days").asInt());
        assertEquals(5, api.get("/reminders?platformId=" + provider).size());
        var other = plan("microsoft");
        for (var id : List.of(rule.get("id").asString(), "buyer")) {
            other.put("reminderIds", List.of(id));
            assertEquals("INVALID_REMINDER", api.post("/plans", other, 400).get("code").asString());
        }
    }

    @Test
    void planIdentityIncludesCurrencyAndInvalidPricesOrSharingModesAreRejected() throws Exception {
        var provider = platform("Prices");
        var input = plan(provider);
        var won = create("/plans", input);
        input.put("currency", "JPY");
        var yen = create("/plans", input);
        assertNotEquals(won, yen);
        input.put("name", " oRbIt ");
        assertEquals("PLAN_DUPLICATE", api.post("/plans", input, 409).get("code").asString());
        for (var entry : Map.of("cost", "3.0", "currency", "XYZ", "cycle", 2, "monthlyWon", 1.1, "mode", "other",
                "perSeat", true, "workspace", true).entrySet()) {
            var bad = plan(provider);
            bad.put("name", "Invalid");
            bad.put(entry.getKey(), entry.getValue());
            api.post("/plans", bad, 400);
        }
        assertEquals(2, api.get("/plans?platformId=" + provider).size());
    }

    @Test
    void aStalePlanCannotReinterpretTheInitialCostInAnotherCurrency() throws Exception {
        var provider = platform("Plan change");
        var plan = plan(provider);
        var id = create("/plans", plan);
        var input = subscription(provider, account(provider, "owner"), id);
        input.put("cost", "29000");
        plan.putAll(Map.of("version", 0, "currency", "JPY", "cost", "2900"));
        change("PATCH", "/plans/" + id, plan, 200);
        assertEquals("VERSION_CONFLICT", api.post("/subscriptions", input, 409).get("code").asString());
        input.remove("planVersion");
        api.post("/subscriptions", input, 400);
        assertTrue(api.get("/subscriptions?platformId=" + provider).isEmpty());
        input.putAll(Map.of("planVersion", 1, "cost", "2900"));
        assertEquals("JPY", api.post("/subscriptions", input, 201).get("plan").get("currency").asString());
    }

    @Test
    void staleSubscriptionEditCannotClearARelinkedReminderDate() throws Exception {
        var provider = platform("Reminder relink");
        var reminder = create("/reminders", Map.of("platformId", provider, "name", "재확인", "days", 1, "active", true));
        var plan = plan(provider);
        plan.put("reminderIds", List.of(reminder));
        var id = create("/plans", plan);
        var input = subscription(provider, account(provider, "owner"), id);
        input.put("custom", Map.of(reminder, "2026-01-15"));
        var sub = create("/subscriptions", input);
        var path = "/plans/" + id;
        plan.putAll(Map.of("version", 0, "reminderIds", List.of()));
        change("PATCH", path, plan, 200);
        var draft = api.get("/subscriptions?platformId=" + provider).get(0);
        assertTrue(draft.get("custom").isEmpty());
        input.putAll(Map.of("planVersion", draft.get("plan").get("version").asInt(), "custom", Map.of()));
        plan.putAll(Map.of("version", 1, "reminderIds", List.of(reminder)));
        change("PATCH", path, plan, 200);
        var result = change("PATCH", "/subscriptions/" + sub, input, 409);
        assertEquals("VERSION_CONFLICT", result.get("code").asString());
        var saved = api.get("/subscriptions?platformId=" + provider).get(0);
        assertEquals("2026-01-15", saved.get("custom").get(reminder).asString());
        assertEquals(0, saved.get("version").asInt());
    }

    @Test
    void explicitMaintenanceCanEndBeforeThePaidPeriodWithoutDeactivatingTheSubscription() throws Exception {
        var provider = platform("Early limit");
        var owner = account(provider, "early");
        var input = subscription(provider, owner, create("/plans", plan(provider)));
        input.putAll(Map.of("paidThrough", "2026-12-31", "maintainUntil", "2026-09-30"));
        var saved = api.post("/subscriptions", input, 201);
        assertEquals("2026-09-30", saved.get("through").asString());
        input.put("maintainUntil", "2025-12-31");
        var updated = change("PATCH", "/subscriptions/" + saved.get("id").asString(), input, 200);
        assertEquals("2025-12-31", updated.get("through").asString());
        assertEquals(1, api.get("/accounts/" + owner).get("plans").size());
    }

    @Test
    void privatePlansHaveNoBuyerLimitButRetainTheOperatorsSchedule() throws Exception {
        var provider = platform("Private plan");
        var plan = plan(provider);
        plan.putAll(Map.of("mode", "none", "monthlyWon", 0));
        var input = subscription(provider, account(provider, "owner"), create("/plans", plan));
        input.putAll(Map.of("sharing", false, "verified", false));
        var saved = api.post("/subscriptions", input, 201);
        assertEquals("", saved.get("through").asString());
        assertEquals("2026-01-30", saved.get("paidThrough").asString());
        assertEquals("2026-01-31", saved.get("nextBill").asString());
    }

    @Test
    void datesLimitSupplyWithoutTreatingTheNextBillAsAnEndOrAnUnconfirmedBenefitAsValid() throws Exception {
        var provider = platform("Limits");
        var rule = create("/reminders", Map.of("platformId", provider, "name", "재확인", "active", true, "days", 1));
        var p = plan(provider);
        p.put("reminderIds", List.of(rule, "billing", rule));
        var plan = api.post("/plans", p, 201);
        assertEquals(2, plan.get("reminderIds").size());
        var input = subscription(provider, account(provider, "owner"), plan.get("id").asString());
        input.putAll(Map.of("deal", "student", "benefitEnd", "2026-02-28", "maintainUntil", "2026-05-30",
                "custom", Map.of(rule, "2026-01-09")));
        var saved = api.post("/subscriptions", input, 201);
        var path = "/subscriptions/" + saved.get("id").asString();
        assertEquals("2026-02-28", saved.get("through").asString());
        var row = api.get("/subscriptions?platformId=" + provider).get(0);
        assertEquals("owner@example.invalid", row.get("email").asString());
        assertEquals("2026-01-09", row.get("custom").get(rule).asString());
        assertEquals("2026-01-31", row.get("nextBill").asString());
        input.put("benefitEnd", "");
        assertEquals("", change("PATCH", path, input, 200).get("through").asString());
        assertEquals("VERSION_CONFLICT", change("PATCH", path, input, 409).get("code").asString());
        input.putAll(Map.of("version", 1, "deal", "regular", "maintainUntil", "", "nextBill", ""));
        assertEquals("2026-01-30", change("PATCH", path, input, 200).get("through").asString());
        input.putAll(Map.of("version", 2, "endsOn", "2026-01-12"));
        assertEquals("2026-01-12", change("PATCH", path, input, 200).get("through").asString());
    }

    @Test
    void invalidScheduleOrForeignKeysCannotCreateOrMoveAContract() throws Exception {
        var provider = platform("Contracts");
        var p = create("/plans", plan(provider));
        var owner = account(provider, "owner");
        var input = subscription(provider, owner, p);
        var foreign = create("/plans", plan("google"));
        var foreignOwner = account("google", "foreign");
        for (var entry : Map.of("accountId", foreignOwner, "planId", foreign, "nextBill", "2026-02-30",
                "paidThrough", "2025-12-30", "start", "", "maintainUntil", "2025-11-11", "custom", Map.of("billing", "2026-01-01"),
                "cycle", 1.5, "deal", "unknown", "cost", "10.0").entrySet()) {
            var bad = new HashMap<>(input);
            bad.put(entry.getKey(), entry.getValue());
            api.post("/subscriptions", bad, 400);
        }
        assertTrue(api.get("/subscriptions?platformId=" + provider).isEmpty());
        var id = create("/subscriptions", input);
        var jdbc = app.getBean(JdbcTemplate.class);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE subscription SET account_id = ? WHERE id = ?", Long.valueOf(foreignOwner), id));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE subscription SET plan_id = ? WHERE id = ?", foreign, id));
        input.put("accountId", account(provider, "other"));
        change("PATCH", "/subscriptions/" + id, input, 400);
        assertEquals(owner, api.get("/subscriptions?platformId=" + provider).get(0).get("accountId").asString());
    }

    @Test
    void googleStoragePlansCannotOverlapAcrossCurrenciesOnTheSameAccount() throws Exception {
        var owner = account("google", "storage");
        var plan = plan("google");
        plan.putAll(Map.of("name", "Google AI Pro 5TB", "currency", "JPY"));
        var pro = subscription("google", owner, create("/plans", plan));
        pro.putAll(Map.of("endsOn", "2026-01-10", "maintainUntil", "2026-01-01"));
        var proId = create("/subscriptions", pro);
        plan.putAll(Map.of("name", "GOOGLE  One 2 TB", "currency", "KRW"));
        var one = subscription("google", owner, create("/plans", plan));
        one.putAll(Map.of("start", "2026-01-10", "cost", "1.2"));
        assertEquals("INVALID_SUBSCRIPTION", api.post("/subscriptions", one, 400).get("code").asString());
        one.put("cost", "9500");
        var error = api.post("/subscriptions", one, 409);
        assertEquals("GOOGLE_STORAGE_OVERLAP", error.get("code").asString());
        assertTrue(error.get("detail").asString().contains("실제 종료일"));
        one.put("start", "2026-01-11");
        var oneId = create("/subscriptions", one);
        one.put("start", "2026-01-10");
        change("PATCH", "/subscriptions/" + oneId, one, 409);
        pro.put("endsOn", "");
        change("PATCH", "/subscriptions/" + proId, pro, 409);
        pro.put("endsOn", "2026-01-09");
        change("PATCH", "/subscriptions/" + proId, pro, 200);
        change("PATCH", "/subscriptions/" + oneId, one, 200);
        one.putAll(Map.of("accountId", account("google", "separate"), "start", "2026-01-01"));
        create("/subscriptions", one);
        for (var name : List.of("YouTube Premium", "Google AI Professional", "Extra Google One", "Google One Custom")) {
            plan.put("name", name);
            create("/subscriptions", subscription("google", owner, create("/plans", plan)));
        }

        // 규칙이 적용되기 전에 두 구독의 종료일이 모두 비어 있던 상황을 재현한다.
        app.getBean(JdbcTemplate.class).update("UPDATE subscription SET ends_on = NULL WHERE id = ?", proId);
        pro.putAll(Map.of("version", 1, "endsOn", "2026-01-11"));
        change("PATCH", "/subscriptions/" + proId, pro, 200);
        pro.putAll(Map.of("version", 2, "endsOn", "2026-01-12"));
        change("PATCH", "/subscriptions/" + proId, pro, 409);
    }

    @Test
    void onlyGoogleRestrictsOverlappingGoogleOneAndAiProSubscriptions() throws Exception {
        for (var provider : List.of("google", "microsoft")) {
            var owner = account(provider, "storage-provider");
            var plan = plan(provider);
            plan.put("name", "Google One");
            create("/subscriptions", subscription(provider, owner, create("/plans", plan)));
            plan.put("name", "Google AI Pro");
            var pro = subscription(provider, owner, create("/plans", plan));
            api.post("/subscriptions", pro, provider.equals("google") ? 409 : 201);
        }
    }

    @Test
    void billingAnchorSurvivesFebruaryAndActivityChangesAtSeoulMidnight() throws Exception {
        var provider = platform("Calendar");
        var id = create("/plans", plan(provider));
        var owner = account(provider, "calendar");
        var input = subscription(provider, owner, id);
        input.putAll(Map.of("start", "2026-01-02", "paidThrough", "2026-02-27", "nextBill", "2026-02-28"));
        var saved = api.post("/subscriptions", input, 201);
        var path = "/subscriptions/" + saved.get("id").asString();
        assertEquals("2026-02-28", saved.get("billingAnchor").asString());
        var time = app.getBean(TestDatabase.TestTime.class);
        assertTrue(api.get("/accounts/" + owner).get("plans").isEmpty());
        time.advance(15 * 3600);
        try {
            assertEquals(1, api.get("/accounts/" + owner).get("plans").size());
            assertEquals(1, api.get("/plans?platformId=" + provider).get(0).get("accountCount").asInt());
        } finally {
            time.advance(-15 * 3600);
        }
        input.putAll(Map.of("start", "2024-02-29", "cycle", 12, "nextBill", "2025-02-28"));
        assertEquals("2024-02-29", change("PATCH", path, input, 200).get("billingAnchor").asString());
        input.putAll(Map.of("version", 1, "start", "2026-01-31", "cycle", 1, "nextBill", "2026-02-28"));
        assertEquals("2026-01-31", change("PATCH", path, input, 200).get("billingAnchor").asString());
    }

    @Test
    void stringsDoNotAuthorizeSharingOrStandInForNumericValues() throws Exception {
        var provider = platform("Strict inputs");
        var p = plan(provider);
        var id = create("/plans", p);
        var input = subscription(provider, account(provider, "strict"), id);
        input.put("verified", "true");
        api.post("/subscriptions", input, 400);
        p.put("version", "0");
        change("PATCH", "/plans/" + id, p, 400);
        p.put("version", 0);
        p.put("monthlyWon", "4800");
        change("PATCH", "/plans/" + id, p, 400);
        api.post("/reminders", Map.of("platformId", provider, "name", "잘못된 일수", "days", "5", "active", true), 400);
        assertTrue(api.get("/subscriptions?platformId=" + provider).isEmpty());
    }

    @Test
    void activePlansDoNotDuplicateAccountsAndAreConsistentAcrossSearchDetailAndProfiles() throws Exception {
        var provider = platform("Members");
        var p = create("/plans", plan(provider));
        var owner = account(provider, "owner");
        var second = account(provider, "second");
        var input = subscription(provider, owner, p);
        input.put("endsOn", "2026-01-01");
        var one = create("/subscriptions", input);
        input.put("deal", "trial");
        create("/subscriptions", input);
        input.putAll(Map.of("accountId", second, "deal", "student", "endsOn", "2025-12-31"));
        create("/subscriptions", input);
        var profile = create("/profiles", Map.of("platformId", provider, "kind", "local", "name", "Test"));
        change("PUT", "/profiles/" + profile, Map.of("version", 0, "ids", List.of(owner)), 200);
        var plans = api.get("/accounts/" + owner).get("plans");
        assertEquals(2, plans.size());
        assertEquals(one, plans.get(0).get("subscriptionId").asString());
        assertEquals("Orbit (KRW)", plans.get(0).get("name").asString());
        assertEquals(plans, api.get("/profiles?platformId=" + provider).get(0).get("members").get(0).get("plans"));
        for (var filter : List.of("yes", "no", "regular", "trial", "student")) {
            var result = api.post("/accounts/search", Map.of("platformId", provider, "page", 1, "size", 1,
                    "subscription", filter), 200);
            assertEquals(filter.equals("student") ? 0 : 1, result.get("totalElements").asInt());
            if (filter.equals("student")) continue;
            var row = result.get("items").get(0);
            assertEquals(filter.equals("no") ? second : owner, row.get("id").asString());
            if (!filter.equals("no")) assertEquals(plans, row.get("plans"));
        }
        assertEquals(1, api.get("/plans?platformId=" + provider).get(0).get("accountCount").asInt());
    }

    @Test
    void scheduledSubscriptionsLockPolicyButHaveSeparateCostsAndNoActiveCount() throws Exception {
        var provider = platform("Future");
        var input = plan(provider);
        var id = create("/plans", input);
        var sub = subscription(provider, account(provider, "future"), id);
        sub.put("start", "2026-01-02");
        create("/subscriptions", sub);
        var row = api.get("/plans?platformId=" + provider).get(0);
        assertTrue(row.get("hasSubscriptions").asBoolean());
        assertEquals(0, row.get("accountCount").asInt());
        input.put("version", 0);
        input.put("currency", "JPY");
        var path = "/plans/" + id;
        assertEquals("PLAN_IN_USE", change("PATCH", path, input, 409).get("code").asString());
        input.putAll(Map.of("currency", "KRW", "cost", "10000", "monthlyWon", 5100));
        var csrf = api.get("/csrf").get("token").asString();
        var a = api.sendAsync("PATCH", path, input, csrf);
        var b = api.sendAsync("PATCH", path, input, csrf);
        assertEquals(Set.of(200, 409), Set.of(a.get().statusCode(), b.get().statusCode()));
        var saved = api.get("/subscriptions?platformId=" + provider).get(0);
        assertEquals("0", saved.get("cost").asString());
        assertEquals("10000", saved.get("plan").get("cost").asString());
    }

    @Test
    void archiveBlocksEraseUntilActualEndAndRetainsHistoryAfterErasure() throws Exception {
        var provider = platform("Archive");
        var owner = account(provider, "archive");
        var input = subscription(provider, owner, create("/plans", plan(provider)));
        var id = create("/subscriptions", input);
        var path = "/accounts/" + owner;
        api.post(path + "/archive", Map.of("version", 0), 200);
        api.post("/subscriptions", input, 400);
        var row = api.get("/archive?platformId=" + provider).get(0);
        assertEquals(id, row.get("subscriptions").get(0).get("id").asString());
        assertEquals("이용 중인 구독", row.get("blockers").get(0).asString());
        var confirmation = Map.of("action", "erase", "target", owner, "password", TestClient.PASSWORD);
        api.post("/session/confirm", confirmation, 200);
        assertEquals("ACTIVE", api.post(path + "/erase", Map.of("version", 1), 409).get("code").asString());
        input.put("endsOn", "2025-12-31");
        change("PATCH", "/subscriptions/" + id, input, 200);
        assertTrue(api.get("/archive?platformId=" + provider).get(0).get("blockers").isEmpty());
        api.post(path + "/erase", Map.of("version", 1), 403);
        api.post("/session/confirm", confirmation, 200);
        api.post(path + "/erase", Map.of("version", 1), 200);
        var history = api.get("/subscriptions?platformId=" + provider).get(0);
        assertTrue(history.get("deleted").asBoolean());
        assertEquals("삭제된 계정", history.get("email").asString());
        assertTrue(history.get("plan").get("hasSubscriptions").asBoolean());
    }

    @Test
    void workspaceSeatCostsUseExactDecimalQuantityAndRejectDuplicateTiers() throws Exception {
        var provider = platform("Workspace");
        var p = plan(provider);
        p.putAll(Map.of("mode", "member", "workspace", true, "perSeat", true, "currency", "USD", "monthlyWon", 0,
                "cost", "0", "pendingSeats", "unknown"));
        api.post("/plans", p, 400);
        p.put("pendingSeats", "accept");
        var id = create("/plans", p);
        var input = subscription(provider, account(provider, "work"), id);
        var a = Map.of("id", "a", "name", "Basic", "cost", "15.10", "count", 3);
        var b = Map.of("id", "b", "name", "Extra", "cost", "20.20", "count", 1);
        input.putAll(Map.of("sharing", false, "verified", false, "workspaceName", "Office", "tiers", List.of(a, a)));
        api.post("/subscriptions", input, 400);
        input.put("tiers", List.of(a, b));
        var item = api.post("/subscriptions", input, 201);
        assertEquals("65.50", item.get("cost").asString());
        var row = api.get("/subscriptions?platformId=" + provider).get(0);
        assertEquals("65.50", row.get("cost").asString());
        assertEquals("Extra", row.get("tiers").get(1).get("name").asString());
        assertEquals("accept", row.get("plan").get("pendingSeats").asString());
        input.put("tiers", List.of(Map.of("id", "a", "name", "Basic", "cost", "10.001", "count", 1)));
        api.post("/subscriptions", input, 400);
        input.put("tiers", List.of(Map.of("id", "a", "name", "Basic", "cost", "10", "count", "3")));
        api.post("/subscriptions", input, 400);
    }
}
