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
class GroupTest {
    private ConfigurableApplicationContext app;
    private TestClient api;
    private int sequence;
    private String provider;
    private String owner;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(GroupTest.class);
        api = new TestClient(app).login();
    }

    @AfterAll
    void close() {
        if (api != null) api.close();
        if (app != null) app.close();
    }

    @BeforeEach
    void setup() throws Exception {
        provider = create("/platforms", Map.of("name", "Team " + ++sequence));
        owner = create("/accounts", Map.of("platformId", provider, "email", "owner@example.invalid", "accountStatus", "active"));
    }

    private String create(String path, Object input) throws Exception {
        return api.post(path, input, 201).get("id").asString();
    }

    private JsonNode change(String path, Object input, int status) throws Exception {
        return api.send("PATCH", path, input, api.get("/csrf").get("token").asString(), status);
    }

    private JsonNode first(String path) throws Exception {
        return api.get(path + "?platformId=" + provider).get(0);
    }

    private Map<String, Object> subscription(String mode) throws Exception {
        boolean team = mode.equals("team");
        var plan = new HashMap<String, Object>(Map.of("platformId", provider, "name", mode, "currency", "KRW",
                "cost", "100", "monthlyWon", 0, "mode", team ? "member" : mode, "cycle", 1, "workspace", team, "perSeat", team));
        if (team) plan.put("pendingSeats", "accept");
        var input = new HashMap<String, Object>(Map.of("platformId", provider, "accountId", owner, "planId", create("/plans", plan),
                "planVersion", 0, "deal", "regular", "start", "2025-12-01", "paidThrough", "2026-01-31", "cycle", 1, "cost", "100"));
        boolean sharing = !team && !mode.equals("none");
        input.putAll(Map.of("custom", Map.of(), "sharing", sharing, "verified", sharing));
        if (team) input.putAll(Map.of("workspaceName", "Office", "tiers", List.of(tier("a", 1), tier("b", 2))));
        return input;
    }

    private Map<String, Object> tier(String id, int count) {
        return Map.of("id", id, "name", id, "count", count, "cost", "100");
    }

    private Map<String, Object> group(String... ids) {
        return new HashMap<>(Map.of("platformId", provider, "accountId", owner, "name", "Family",
                "capacity", 2, "extra", 0, "subscriptionIds", List.of(ids)));
    }

    private Map<String, Object> member(int version, String address) {
        return new HashMap<>(Map.of("version", version, "label", "별", "status", "ready", "email", address));
    }

    private Map<String, Object> staff(int version, String address, String tier) {
        return new HashMap<>(Map.of("version", version, "label", "별", "role", "관리자", "email", address,
                "tierId", tier, "pending", true, "status", "pending"));
    }

    private void race(String path, Object a, Object b) throws Exception {
        var csrf = api.get("/csrf").get("token").asString();
        var left = api.sendAsync("POST", path, a, csrf);
        var right = api.sendAsync("POST", path, b, csrf);
        assertEquals(List.of(200, 409), Stream.of(left.get().statusCode(), right.get().statusCode()).sorted().toList());
    }

    @Test
    void onlyOneRequestGetsTheLastInternalSeatAndExternalOccupancyCanBeUnknown() throws Exception {
        var input = group();
        input.put("extra", null);
        var id = create("/groups", input);
        var path = "/groups/" + id + "/members";
        assertEquals("FULL", api.post(path, member(0, ""), 409).get("code").asString());
        input.putAll(Map.of("extra", 1, "version", 0));
        change("/groups/" + id, input, 200);
        race(path, member(1, ""), member(1, "two@example.invalid"));
        var saved = first("/groups");
        assertEquals(1, saved.get("members").size());
        assertEquals(2, saved.get("version").asInt());
        assertEquals("FULL", api.post(path, member(2, "new@example.invalid"), 409).get("code").asString());
        assertEquals("VERSION_CONFLICT", change("/groups/" + id, input, 409).get("code").asString());
        input.putAll(Map.of("version", 2, "capacity", 1));
        change("/groups/" + id, input, 400);
        assertEquals(saved, first("/groups"));
        var jdbc = app.getBean(JdbcTemplate.class);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                INSERT INTO assignment(family_id, seat_no, label, email, status) VALUES (?, 1, '다른 사람', '', 'ready')
                """, id));
    }

    @Test
    void expirationAndResendKeepTheSeatUntilConfirmedReleaseAndRetainAddressHistory() throws Exception {
        var input = group();
        input.put("capacity", 1);
        var path = "/groups/" + create("/groups", input) + "/members";
        var member = member(0, "old@example.invalid");
        member.putAll(Map.of("status", "sent", "sentOn", "2026-01-02"));
        assertEquals("CONFIRM_SENT", api.post(path, member, 400).get("code").asString());
        member.put("sentOn", "2025-12-31");
        var id = api.post(path, member, 200).get("id").asString();
        member.putAll(Map.of("version", 1, "id", id, "status", "expired"));
        api.post(path, member, 200);
        assertEquals("FULL", api.post(path, member(2, ""), 409).get("code").asString());
        member.putAll(Map.of("version", 2, "status", "sent", "email", "new@example.invalid", "sentOn", "2026-01-01"));
        assertEquals("CONFIRM_CHANGE", api.post(path, member, 400).get("code").asString());
        member.putAll(Map.of("reason", "교체 요청", "confirmation", "직접 확인"));
        assertEquals(1, api.post(path, member, 200).get("slot").asInt());
        member.putAll(Map.of("version", 3, "status", "released", "returned", "true"));
        assertEquals("CONFIRM_RETURN", api.post(path, member, 400).get("code").asString());
        member.put("returned", true);
        var released = api.post(path, member, 200);
        member.put("version", 4);
        api.post(path, member, 409);
        var next = api.post(path, member(4, "new@example.invalid"), 200);
        assertNotEquals(id, next.get("id").asString());
        assertEquals(1, next.get("slot").asInt());
        var history = first("/groups").get("members").get(0);
        assertEquals(released, history);
        var events = history.get("events");
        assertEquals(4, events.size());
        assertEquals("2025-12-31", events.get(0).get("sentOn").asString());
        assertEquals("expired", events.get(1).get("status").asString());
        assertEquals("old@example.invalid", events.get(2).get("previous").asString());
        assertEquals("교체 요청", events.get(2).get("reason").asString());
        assertEquals("직접 확인", events.get(2).get("confirmation").asString());
        assertFalse(api.get("/activity?platformId=" + provider).toString().contains("@example.invalid"));
    }

    @Test
    void onlyAValidDestinationAndAnIntegerVersionCanCreateAnInvitation() throws Exception {
        var path = "/groups/" + create("/groups", group()) + "/members";
        var input = member(0, "given.name@invalid");
        input.put("status", "sent");
        api.post(path, input, 400);
        input.putAll(Map.of("email", "given.name@example.invalid", "version", "0"));
        api.post(path, input, 400);
        input.putAll(Map.of("version", 0, "sentOn", "2025-02-29"));
        api.post(path, input, 400);
        input.remove("sentOn");
        var saved = api.post(path, input, 200);
        assertEquals("2026-01-01", saved.get("events").get(0).get("sentOn").asString());
        assertEquals(1, first("/groups").get("members").size());
    }

    @Test
    void aReleasedLowerSlotCanBeReusedButAHigherOccupiedSlotCannotBeHidden() throws Exception {
        var path = "/groups/" + create("/groups", group());
        var members = path + "/members";
        var input = member(0, "");
        var id = api.post(members, input, 200).get("id").asString();
        assertEquals(2, api.post(members, member(1, ""), 200).get("slot").asInt());
        input.putAll(Map.of("id", id, "version", 2, "status", "released", "returned", true));
        api.post(members, input, 200);
        var edit = group();
        edit.putAll(Map.of("capacity", 1, "version", 3));
        change(path, edit, 400);
        assertEquals(1, api.post(members, member(3, ""), 200).get("slot").asInt());
    }

    @Test
    void memberAndStaffIdsCannotModifyAnotherGroupOrWorkspace() throws Exception {
        var account = create("/accounts", Map.of("platformId", provider, "email", "second@example.invalid"));
        var other = group();
        other.put("accountId", account);
        var path = "/groups/" + create("/groups", group()) + "/members";
        var target = "/groups/" + create("/groups", other) + "/members";
        var input = member(0, "");
        input.put("id", api.post(path, input, 200).get("id").asString());
        api.post(target, input, 409);
        var team = subscription("team");
        var office = "/subscriptions/" + create("/subscriptions", team) + "/team";
        var second = "/subscriptions/" + create("/subscriptions", team) + "/team";
        var staff = staff(0, "work@example.invalid", "a");
        staff.put("pending", "true");
        api.post(office, staff, 400);
        staff.put("pending", true);
        api.post(office, staff, 200);
        var id = first("/subscriptions").get("team").get(0).get("id").asString();
        staff.put("id", id);
        api.post(second, staff, 409);
        api.post(second, Map.of("id", id, "version", 0, "remove", true), 409);
        assertEquals(1, first("/subscriptions").get("team").size());
        var spaces = api.get("/accounts/" + owner).get("workspaces");
        assertEquals(2, spaces.size());
        assertEquals(0, spaces.get(1).get("people").asInt());
    }

    @Test
    void groupIsBoundToOneOwnerAndOnlyTheirShareableNonWorkspacePlans() throws Exception {
        var other = create("/accounts", Map.of("platformId", provider, "email", "other@example.invalid"));
        var sub = subscription("group");
        sub.put("accountId", other);
        for (var id : List.of(create("/subscriptions", sub), create("/subscriptions", subscription("none")),
                create("/subscriptions", subscription("team")))) {
            assertEquals("INVALID_GROUP", api.post("/groups", group(id), 400).get("code").asString());
        }
        var input = group();
        input.put("accountId", create("/accounts", Map.of("platformId", "google", "email", "foreign@example.invalid")));
        api.post("/groups", input, 400);
        for (var invalid : List.of(0, "1", -1, 1.2)) {
            input = group();
            input.put("capacity", invalid);
            api.post("/groups", input, 400);
        }
        var id = create("/groups", group());
        api.post("/groups", group(), 400);
        input = group();
        input.putAll(Map.of("version", 0, "accountId", other));
        change("/groups/" + id, input, 400);
        assertTrue(api.get("/groups?platformId=google").isEmpty());
        var jdbc = app.getBean(JdbcTemplate.class);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                INSERT INTO sharing (family_id, owner_id, subscription_id)
                SELECT ?, ?, id FROM subscription WHERE account_id = ?
                """, id, Long.valueOf(owner), Long.valueOf(other)));
    }

    @Test
    void individualAccessAndWholeGroupSharingCountOnceAcrossProfilesAndSubscriptions() throws Exception {
        var whole = create("/subscriptions", subscription("group"));
        var each = create("/subscriptions", subscription("member"));
        var id = create("/groups", group(whole, each, each));
        var path = "/groups/" + id + "/members";
        var input = member(0, "one@example.invalid");
        input.put("access", Map.of(whole, "active"));
        api.post(path, input, 400);
        input.put("access", Map.of(each, "active"));
        var saved = api.post(path, input, 200);
        assertEquals("DUPLICATE", api.post(path, member(1, "ONE@example.invalid"), 409).get("code").asString());
        var view = first("/groups");
        assertEquals(2, view.get("subscriptions").size());
        assertEquals(2, view.get("subscriptionIds").size());
        assertEquals("group", view.get("subscriptions").get(0).get("plan").get("mode").asString());
        assertEquals("active", view.get("members").get(0).get("access").get(each).asString());
        assertEquals("active", view.get("accountStatus").asString());
        assertTrue(view.get("allowNew").asBoolean());
        for (var kind : List.of("local", "server")) {
            var profile = create("/profiles", Map.of("platformId", provider, "kind", kind, "name", "Set"));
            api.send("PUT", "/profiles/" + profile, Map.of("ids", List.of(owner), "version", 0),
                    api.get("/csrf").get("token").asString(), 200);
        }
        var result = api.post("/accounts/search", Map.of("platformId", provider, "page", 1, "size", 20), 200);
        assertEquals(1, result.get("totalElements").asInt());
        var row = result.get("items").get(0);
        assertEquals(2, row.get("positions").size());
        assertEquals(2, row.get("plans").size());
        assertEquals(1, row.get("used").asInt());
        assertEquals(2, row.get("capacity").asInt());
        var detail = api.get("/accounts/" + owner);
        assertEquals(1, detail.get("used").asInt());
        var entry = detail.get("family").get("members").get(0);
        assertEquals(saved.get("id"), entry.get("id"));
        assertFalse(entry.has("email"));
        var edit = group(whole);
        edit.put("version", 1);
        change("/groups/" + id, edit, 200);
        assertEquals(1, first("/groups").get("subscriptions").size());
        input.putAll(Map.of("version", 2, "id", saved.get("id").asString()));
        api.post(path, input, 400);
    }

    @Test
    void teamReservationsArePerTierAndCannotBeLostByEditingSubscription() throws Exception {
        var input = subscription("team");
        var id = create("/subscriptions", input);
        var path = "/subscriptions/" + id + "/team";
        race(path, staff(0, "one@example.invalid", "a"), staff(0, "two@example.invalid", "a"));
        var first = first("/subscriptions").get("team").get(0);
        assertTrue(first.get("pending").asBoolean());
        assertEquals("FULL", api.post(path, staff(1, "third@example.invalid", "a"), 409).get("code").asString());
        var accept = staff(1, first.get("email").asString(), "a");
        accept.putAll(Map.of("pending", false, "status", "joined", "id", first.get("id").asString()));
        assertEquals(2, api.post(path, accept, 200).get("version").asInt());
        api.post(path, staff(2, "third@example.invalid", "b"), 200);
        api.post(path, staff(3, "THIRD@example.invalid", ""), 400);
        api.post(path, staff(3, "fourth@example.invalid", "b"), 200);
        api.post(path, staff(4, "free@example.invalid", ""), 200);
        input.put("version", 5);
        for (var tiers : List.of(List.of(tier("b", 2)), List.of(tier("a", 1), tier("b", 1)))) {
            input.put("tiers", tiers);
            assertEquals("SEATS_IN_USE", change("/subscriptions/" + id, input, 409).get("code").asString());
        }
        input.put("tiers", List.of(tier("a", 1), tier("b", 3)));
        var updated = change("/subscriptions/" + id, input, 200);
        assertEquals("400", updated.get("cost").asString());
        assertEquals(4, updated.get("team").size());
        assertFalse(updated.get("team").get(0).get("pending").asBoolean());
        assertEquals("", updated.get("team").get(3).get("tierId").asString());
        api.post(path, Map.of("version", 6, "id", first.get("id").asString(), "remove", true), 200);
        assertEquals(3, api.get("/accounts/" + owner).get("workspaces").get(0).get("people").asInt());
        assertEquals("400", first("/subscriptions").get("cost").asString());
        assertTrue(api.get("/groups?platformId=" + provider).isEmpty());
    }

    @Test
    void archiveRequiresReturnedSeatsAndEmptyTeamsAndRetainsHistoryAfterErasure() throws Exception {
        var team = subscription("team");
        team.put("endsOn", "2025-12-31");
        var path = "/subscriptions/" + create("/subscriptions", team) + "/team";
        api.post(path, staff(0, "one@example.invalid", ""), 200);
        var staff = first("/subscriptions").get("team").get(0).get("id").asString();
        var sub = subscription("group");
        sub.put("endsOn", "2025-12-31");
        var family = group(create("/subscriptions", sub));
        var id = create("/groups", family);
        var members = "/groups/" + id + "/members";
        var input = member(0, "");
        var assignment = api.post(members, input, 200).get("id").asString();
        var account = "/accounts/" + owner;
        var confirmation = Map.of("action", "erase", "target", owner, "password", TestClient.PASSWORD);
        api.post(account + "/archive", Map.of("version", 0), 200);
        var archive = first("/archive");
        assertEquals(id, archive.get("groupId").asString());
        assertEquals(2, archive.get("blockers").size());
        api.post(members, member(1, ""), 409);
        api.post(path, staff(1, "new@example.invalid", ""), 409);
        api.post("/session/confirm", confirmation, 200);
        api.post(account + "/erase", Map.of("version", 1), 409);
        input.putAll(Map.of("id", assignment, "status", "released", "returned", true, "version", 1));
        api.post(members, input, 200);
        api.post(path, Map.of("version", 1, "id", staff, "remove", true), 200);
        family.put("extra", null);
        family.put("version", 2);
        change("/groups/" + id, family, 200);
        assertEquals("반환할 자리", first("/archive").get("blockers").get(0).asString());
        family.putAll(Map.of("version", 3, "extra", 0));
        change("/groups/" + id, family, 200);
        assertTrue(first("/archive").get("blockers").isEmpty());
        api.post("/session/confirm", confirmation, 200);
        api.post(account + "/erase", Map.of("version", 1), 200);
        var history = first("/groups");
        assertTrue(history.get("deleted").asBoolean());
        assertTrue(history.get("archived").asBoolean());
        assertEquals("삭제된 계정", history.get("email").asString());
        assertEquals(1, history.get("subscriptions").size());
        assertEquals(2, history.get("members").get(0).get("events").size());
        api.post(members, member(4, ""), 409);
        api.post(path, staff(2, "new@example.invalid", "a"), 409);
    }
}
