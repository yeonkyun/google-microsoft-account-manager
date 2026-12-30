package com.example.orbit;

import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AccountOperationsTest {
    private ConfigurableApplicationContext app;
    private TestClient api;
    private JdbcTemplate jdbc;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(AccountOperationsTest.class);
        jdbc = app.getBean(JdbcTemplate.class);
        api = new TestClient(app).login();
    }

    @AfterAll
    void close() {
        if (api != null) api.close();
        if (app != null) app.close();
    }

    private String platform(String name) throws Exception {
        return api.post("/platforms", Map.of("name", name), 201).get("id").asString();
    }

    private String account(String provider, String name) throws Exception {
        return api.post("/accounts", Map.of("platformId", provider, "email", name + "@example.invalid"), 201)
                .get("id").asString();
    }

    private String profile(String provider, String kind) throws Exception {
        var saved = api.post("/profiles", Map.of("platformId", provider, "kind", kind, "name", " Work "), 201);
        assertTrue(saved.get("members").isEmpty());
        assertEquals("Work", saved.get("name").asString());
        assertEquals(0, saved.get("version").asInt());
        return saved.get("id").asString();
    }

    private JsonNode change(String method, String path, Object body, int expected) throws Exception {
        return api.send(method, path, body, api.get("/csrf").get("token").asString(), expected);
    }

    private JsonNode assign(String profile, int version, int expected, String... ids) throws Exception {
        return change("PUT", "/profiles/" + profile, Map.of("version", version, "ids", ids), expected);
    }

    private JsonNode search(String provider, String profile) throws Exception {
        return api.post("/accounts/search", Map.of("platformId", provider, "profileId", profile, "page", 1, "size", 8), 200);
    }

    @Test
    void previewAndRetryNeverOverwriteExistingOrArchivedAccounts() throws Exception {
        var provider = platform("Import");
        var first = account(provider, "row1");
        account(provider, "row2");
        var archived = account(provider, "row3");
        api.post("/accounts/" + archived + "/archive", Map.of("version", 0), 200);
        var rows = IntStream.rangeClosed(1, 100).mapToObj(i -> Map.of("id", i, "email", " ROW" + i + "@example.invalid ",
                "name", "입력", "memo", "private memo", "phone", "0123", "country", "KR",
                "recoveryEmail", "backup@example.invalid")).toList();
        var input = Map.of("platformId", provider, "rows", rows);
        var preview = api.post("/accounts/import/preview", input, 200);
        assertEquals(100, preview.size());
        assertEquals("이미 등록됨", preview.get(2).get("status").asString());
        assertEquals("신규 등록", preview.get(3).get("status").asString());
        assertEquals(2, search(provider, "none").get("totalElements").asInt());
        var result = api.post("/accounts/import", input, 200);
        assertEquals(100, result.size());
        for (int i = 0; i < 100; i++) {
            assertEquals(i + 1, result.get(i).get("id").asInt());
            assertEquals(i < 3 ? "이미 등록됨" : "등록 완료", result.get(i).get("status").asString());
        }
        var activity = api.get("/activity?platformId=" + provider);
        assertEquals("97개", activity.get(0).get("target").asString());
        assertFalse(activity.toString().contains("private memo"));
        assertFalse(api.get("/accounts/" + first).hasNonNull("memo"));
        assertFalse(api.get("/accounts/" + archived).hasNonNull("memo"));
        assertEquals("이미 등록됨", api.post("/accounts/import", input, 200).get(99).get("status").asString());
        api.post("/accounts/" + archived + "/restore", Map.of("version", 1), 200);
        account(provider, "row101");
        assertEquals(101, search(provider, "none").get("unassigned").asInt());
        var match = api.post("/accounts/search", Map.of("platformId", provider, "query", "row4@", "page", 1, "size", 1), 200);
        var imported = api.get("/accounts/" + match.get("matchingIds").get(0).asString());
        assertEquals("ROW4@example.invalid", imported.get("email").asString());
        assertEquals("backup@example.invalid", imported.get("recoveryEmail").asString());
        assertEquals("private memo", imported.get("memo").asString());
        assertTrue(imported.get("allowNew").asBoolean());
        assertEquals("unverified", imported.get("accountStatus").asString());
    }

    @Test
    void importReportsErrorsAndChecksAgainWhenSavingTheChosenRows() throws Exception {
        var provider = platform("Selection");
        var first = Map.of("id", 2, "email", "one@example.invalid");
        var second = Map.of("id", 3, "email", " ONE@example.invalid ", "memo", "chosen");
        var last = Map.of("id", 9, "email", "last@example.invalid");
        var rows = List.of(first, second, Map.of("id", 4, "email", ""),
                Map.of("id", 5, "email", "a@example.invalid", "recoveryEmail", "bad"), last);
        var preview = api.post("/accounts/import/preview", Map.of("platformId", provider, "rows", rows), 200);
        assertEquals("중복", preview.get(0).get("status").asString());
        assertEquals("중복", preview.get(1).get("status").asString());
        assertEquals("계정 이메일 오류", preview.get(2).get("status").asString());
        assertEquals("복구 이메일 오류", preview.get(3).get("status").asString());
        assertEquals("신규 등록", preview.get(4).get("status").asString());
        account(provider, "last");
        var result = api.post("/accounts/import", Map.of("platformId", provider, "rows", List.of(second, last)), 200);
        assertEquals("등록 완료", result.get(0).get("status").asString());
        assertEquals("이미 등록됨", result.get(1).get("status").asString());
        api.post("/accounts/import", Map.of("platformId", provider, "rows", List.of(
                Map.of("id", 1, "email", "bad@example.invalid", "allowNew", false))), 400);
        assertEquals(2, search(provider, "").get("totalAccounts").asInt());
    }

    @Test
    void repeatedBulkImportIsAtomicAndRecordsOnlyTheCount() throws Exception {
        var provider = platform("Bulk");
        var rows = IntStream.rangeClosed(1, 1000)
                .mapToObj(i -> Map.of("id", i, "email", "bulk" + i + "@example.invalid")).toList();
        var input = Map.of("platformId", provider, "rows", rows);
        var token = api.get("/csrf").get("token").asString();
        var left = api.sendAsync("POST", "/accounts/import", input, token);
        var right = api.sendAsync("POST", "/accounts/import", input, token);
        assertEquals(200, left.get().statusCode());
        assertEquals(200, right.get().statusCode());
        assertNotEquals(left.get().body().contains("등록 완료"), right.get().body().contains("등록 완료"));
        assertEquals(1000, search(provider, "none").get("totalElements").asInt());
        var events = api.get("/activity?platformId=" + provider);
        assertEquals(2, events.size());
        assertEquals("1000개", events.get(0).get("target").asString());
        assertEquals(1000, jdbc.queryForObject("SELECT count(*) FROM account_ref WHERE provider = ?", Integer.class, provider));
    }

    @Test
    void invalidImportColumnsAndVersionsCannotChangeData() throws Exception {
        var provider = platform("Import validation");
        for (var field : List.of("name", "memo")) {
            var input = Map.of("platformId", provider, "rows", List.of(
                    Map.of("id", 1, "email", "row@example.invalid", field, 123)));
            assertEquals("INVALID_INPUT", api.post("/accounts/import", input, 400).get("code").asString());
        }
        var rows = List.of(Map.of("id", 1, "email", "a@example"), Map.of("id", 2, "email", "b@example.invalid",
                "recoveryEmail", "backup@example"), Map.of("id", 3, "email", "valid@example.invalid"));
        var result = api.post("/accounts/import", Map.of("platformId", provider, "rows", rows), 200);
        assertEquals("계정 이메일 오류", result.get(0).get("status").asString());
        assertEquals("복구 이메일 오류", result.get(1).get("status").asString());
        assertEquals("등록 완료", result.get(2).get("status").asString());
        var id = api.get("/account-options?platformId=" + provider).get(0).get("id").asString();
        api.post("/accounts/" + id + "/archive", Map.of("version", 0.4), 400);
        var profile = profile(provider, "local");
        change("PUT", "/profiles/" + profile, Map.of("version", 0.4, "ids", List.of(id)), 400);
        assertEquals(1, search(provider, "none").get("totalElements").asInt());
    }

    @Test
    void profileMembershipFiltersAndCheckedStatusAreScopedToOneAccount() throws Exception {
        var provider = platform("Positions");
        var a = account(provider, "a");
        var b = account(provider, "b");
        var c = account(provider, "c");
        var server = profile(provider, "server");
        var local = profile(provider, "local");
        api.post("/profiles", Map.of("platformId", provider, "kind", "server", "name", "Work"), 409);
        assertEquals("DUPLICATE", assign(server, 0, 409, a, a).get("code").asString());
        assertEquals("ACCOUNT_MISSING", assign(server, 0, 409, account("microsoft", "foreign")).get("code").asString());
        assign(server, 0, 200, b, a);
        assign(local, 0, 200, a);
        var all = search(provider, "");
        assertEquals(3, all.get("totalAccounts").asInt());
        assertEquals(3, all.get("matchingIds").size());
        assertEquals(1, all.get("unassigned").asInt());
        assertEquals(2, all.get("profiles").size());
        assertEquals("서버 · Work", all.get("profiles").get(0).get("name").asString());
        assertEquals("로컬 · Work", all.get("profiles").get(1).get("name").asString());
        assertEquals(2, all.get("items").get(0).get("positions").size());
        assertEquals("서버 · Work", all.get("items").get(0).get("positions").get(0).get("name").asString());
        assertEquals(2, search(provider, server).get("totalElements").asInt());
        assertEquals(a, search(provider, local).get("matchingIds").get(0).asString());
        assertEquals(c, search(provider, "none").get("matchingIds").get(0).asString());
        var status = Map.of("version", 0, "accountStatus", "verification", "checkedProfileId", local);
        change("PATCH", "/accounts/" + b, status, 409);
        var saved = change("PATCH", "/accounts/" + a, status, 200);
        assertEquals("로컬 · Work", saved.get("checkedIn").asString());
        assertEquals(2, saved.get("positions").size());
        assertEquals("로컬 · Work", saved.get("positions").get(1).get("name").asString());
        assertEquals("로컬 · Work", api.get("/accounts/" + a).get("checkedIn").asString());
        assertEquals("Work", api.get("/profiles?platformId=" + provider).get(0).get("name").asString());
        var members = api.get("/profiles?platformId=" + provider).get(0).get("members");
        assertEquals(b, members.get(0).get("id").asString());
        assertEquals("unverified", members.get(0).get("accountStatus").asString());
        assertEquals("verification", members.get(1).get("accountStatus").asString());
        assertEquals(2, members.get(1).get("slot").asInt());
        assertTrue(members.get(1).get("plans").isEmpty());
        assign(local, 1, 200);
        assertFalse(change("PATCH", "/accounts/" + a, Map.of("version", 1, "accountStatus", "active"), 200)
                .hasNonNull("checkedIn"));
    }

    @Test
    void checkedProfileRemainsIdentifiableAfterAssignmentChanges() throws Exception {
        var provider = platform("Checked profile");
        var account = account(provider, "checked");
        var server = profile(provider, "server");
        assign(server, 0, 200, account);
        var path = "/accounts/" + account;
        var status = Map.of("version", 0, "accountStatus", "active", "checkedProfileId", server);
        assertEquals("Work", change("PATCH", path, status, 200).get("checkedIn").asString());
        assign(server, 1, 200);
        profile(provider, "local");
        assertEquals("서버 · Work", api.get(path).get("checkedIn").asString());
        assertEquals("서버 · Work", search(provider, "none").get("items").get(0).get("checkedIn").asString());
        change("PATCH", path, Map.of("version", 1, "accountStatus", "active", "checkedProfileId", server), 409);
    }

    @Test
    void detailReadsAccountAndCheckedProfileFromTheSameSnapshot() throws Exception {
        var provider = platform("Detail snapshot");
        var id = account(provider, "snapshot");
        var profile = profile(provider, "server");
        assign(profile, 0, 200, id);
        var path = "/accounts/" + id;
        var detail = app.getBean(TransactionTemplate.class).execute(status -> {
            // 계정 조회 후 활동 기록이 대기하는 사이에 다른 트랜잭션에서 상태를 바꾼다.
            jdbc.execute("LOCK TABLE account_event IN SHARE MODE");
            var read = api.sendAsync("GET", path, null, null);
            jdbc.execute("""
                    DO $$ BEGIN
                        FOR n IN 1..250 LOOP
                            IF EXISTS (SELECT FROM pg_locks WHERE NOT granted
                                AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) THEN RETURN; END IF;
                            PERFORM pg_sleep(0.02);
                        END LOOP;
                        RAISE EXCEPTION '계정 조회와 상태 변경이 겹치지 않음';
                    END $$;
                    """);
            jdbc.update("""
                    UPDATE managed_account SET account_status = 'active', checked_at = now(),
                        checked_profile_id = ?, version = version + 1 WHERE id = ?
                    """, profile, Long.valueOf(id));
            return read;
        }).get();
        assertEquals(200, detail.statusCode());
        var before = app.getBean(ObjectMapper.class).readTree(detail.body());
        assertEquals(0, before.get("version").asInt());
        assertEquals("unverified", before.get("accountStatus").asString());
        assertFalse(before.hasNonNull("checkedAt"));
        assertFalse(before.hasNonNull("checkedIn"));
        assertEquals("조회", api.get("/activity?platformId=" + provider).get(0).get("action").asString());
        assertEquals("Work", api.get(path).get("checkedIn").asString());
    }

    @Test
    void concurrentProfileReorderingCommitsOneCompleteList() throws Exception {
        var provider = platform("Concurrent order");
        var a = account(provider, "a");
        var b = account(provider, "b");
        var id = profile(provider, "server");
        assign(id, 0, 200, a, b);
        var token = api.get("/csrf").get("token").asString();
        var left = api.sendAsync("PUT", "/profiles/" + id, Map.of("version", 1, "ids", List.of(b, a)), token);
        var right = api.sendAsync("PUT", "/profiles/" + id, Map.of("version", 1, "ids", List.of(a)), token);
        assertEquals(List.of(200, 409), IntStream.of(left.get().statusCode(), right.get().statusCode())
                .sorted().boxed().toList());
        var profile = api.get("/profiles?platformId=" + provider).get(0);
        assertEquals(2, profile.get("version").asInt());
        var members = profile.get("members");
        assertEquals(left.get().statusCode() == 200 ? 2 : 1, members.size());
        assertEquals(a, members.get(members.size() - 1).get("id").asString());
    }

    @Test
    void failedErasureAfterRestoreConsumesConfirmationBeforeRearchiving() throws Exception {
        var id = account(platform("Restored"), "restored");
        var path = "/accounts/" + id;
        api.post(path + "/archive", Map.of("version", 0), 200);
        api.post("/session/confirm", Map.of("action", "erase", "target", id, "password", TestClient.PASSWORD), 200);
        api.post(path + "/restore", Map.of("version", 1), 200);
        var failed = api.post(path + "/erase", Map.of("version", 1), 409);
        assertEquals("NOT_ARCHIVED", failed.get("code").asString());
        api.post(path + "/archive", Map.of("version", 2), 200);
        var retry = api.post(path + "/erase", Map.of("version", 3), 403);
        assertEquals("RECONFIRM_REQUIRED", retry.get("code").asString());
        assertTrue(api.get(path).hasNonNull("archivedAt"));
    }

    @Test
    void archiveKeepsMembershipUntilConfirmedErasureAndNeverErasesHistory() throws Exception {
        var provider = platform("Archive");
        var a = account(provider, "a");
        var b = account(provider, "b");
        var c = account(provider, "c");
        var id = profile(provider, "server");
        assign(id, 0, 200, a, b, c);
        var path = "/accounts/" + a;
        api.post(path + "/restore", Map.of("version", 0), 409);
        assertEquals("NOT_ARCHIVED", api.post(path + "/erase", Map.of("version", 0), 409).get("code").asString());
        api.post(path + "/archive", Map.of("version", 0), 200);
        api.post(path + "/archive", Map.of("version", 0), 409);
        var archived = api.get("/archive?platformId=" + provider).get(0);
        assertEquals(a, archived.get("id").asString());
        assertEquals(1, archived.get("version").asInt());
        assertTrue(archived.hasNonNull("archivedAt"));
        assertTrue(archived.get("blockers").isEmpty());
        assertTrue(archived.get("subscriptions").isEmpty());
        assertEquals(0, archived.get("trades").asInt());
        assertEquals(2, api.get("/account-options?platformId=" + provider).size());
        var first = api.get("/profiles?platformId=" + provider).get(0).get("members").get(0);
        assertEquals(b, first.get("id").asString());
        assertEquals(1, first.get("slot").asInt());
        assertEquals(1, api.get("/accounts/" + b).get("positions").get(0).get("slot").asInt());
        assertEquals("VERSION_CONFLICT", assign(id, 1, 409, b, c).get("code").asString());
        assertEquals("ACCOUNT_MISSING", assign(id, 2, 409, a).get("code").asString());
        assign(id, 2, 200, c, b);
        api.post(path + "/restore", Map.of("version", 1), 200);
        var restored = api.get("/profiles?platformId=" + provider).get(0).get("members");
        assertEquals(3, restored.size());
        assertEquals(a, restored.get(0).get("id").asString());
        assertEquals(c, restored.get(1).get("id").asString());
        api.post(path + "/archive", Map.of("version", 2), 200);
        api.post(path + "/erase", Map.of("version", 3), 403);
        api.post("/session/confirm", Map.of("action", "erase", "target", b, "password", TestClient.PASSWORD), 200);
        api.post(path + "/erase", Map.of("version", 3), 403);
        var confirm = Map.of("action", "erase", "target", a, "password", TestClient.PASSWORD);
        api.post("/session/confirm", confirm, 200);
        api.post(path + "/erase", Map.of("version", 1), 409);
        api.post(path + "/erase", Map.of("version", 3), 403);
        api.post("/session/confirm", confirm, 200);
        api.post(path + "/erase", Map.of("version", 3), 200);
        api.send("GET", path, null, null, 404);
        assertTrue(api.get("/archive?platformId=" + provider).isEmpty());
        assertEquals(2, api.get("/profiles?platformId=" + provider).get(0).get("members").size());
        var events = api.get("/activity?platformId=" + provider);
        assertFalse(events.toString().contains("@"));
        assertEquals("삭제", events.get(0).get("action").asString());
        assertEquals(a, events.get(0).get("target").asString());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM account_ref WHERE id = ?", Integer.class, Long.valueOf(a)));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM profile_member WHERE account_id = ?", Integer.class, Long.valueOf(a)));
        assertNotEquals(a, account(provider, "a"));
    }
}
