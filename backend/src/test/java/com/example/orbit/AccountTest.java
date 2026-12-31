package com.example.orbit;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.http.HttpResponse;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AccountTest {
    private ConfigurableApplicationContext app;
    private TestClient api;
    private JdbcTemplate jdbc;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(AccountTest.class);
        jdbc = app.getBean(JdbcTemplate.class);
        api = new TestClient(app).login();
    }

    @AfterAll
    void close() {
        if (api != null) api.close();
        if (app != null) app.close();
    }

    private JsonNode patch(String path, Object body, int expected) throws Exception {
        return api.send("PATCH", path, body, api.get("/csrf").get("token").asString(), expected);
    }

    private String platform(String name) throws Exception {
        return api.post("/platforms", Map.of("name", name), 201).get("id").asString();
    }

    private JsonNode register(String platform, String email) throws Exception {
        return api.post("/accounts", Map.of("platformId", platform, "email", email), 201);
    }

    @Test
    void platformNamesAreUniqueAcrossRenamesAndIdsStayLinked() throws Exception {
        var list = api.get("/platforms");
        assertEquals("google", list.get(0).get("id").asString());
        assertEquals("microsoft", list.get(1).get("id").asString());
        var duplicate = api.post("/platforms", Map.of("name", " GOOGLE "), 409);
        assertEquals("PLATFORM_DUPLICATE", duplicate.get("code").asString());
        api.post("/platforms", Map.of("name", " "), 400);
        var id = platform(" Test Service ");
        var account = register(id, "owner@example.invalid");
        patch("/platforms/" + id, Map.of("name", "Microsoft"), 409);
        var renamed = patch("/platforms/" + id, Map.of("name", " TEST SERVICE "), 200);
        assertEquals(id, renamed.get("id").asString());
        assertEquals("TEST SERVICE", renamed.get("name").asString());
        assertEquals(id, api.get("/accounts/" + account.get("id").asString()).get("platformId").asString());
        patch("/platforms/missing", Map.of("name", "unknown"), 404);
    }

    @Test
    void platformIconsSurviveReloadAndRenameAndCanBeReplacedAndRemoved() throws Exception {
        var created = api.post("/platforms", Map.of("name", "With icon", "icon", icon("png", 512)), 201);
        var id = created.get("id").asString();
        var path = "/platforms/" + id;
        var saved = created.get("icon").asString();
        assertTrue(saved.startsWith("data:image/png;base64,"));
        var bytes = Base64.getDecoder().decode(saved.split(",")[1]);
        assertEquals(128, ImageIO.read(new ByteArrayInputStream(bytes)).getWidth());
        assertEquals(saved, patch(path, Map.of("name", "Renamed"), 200).get("icon").asString());
        var changed = patch(path, Map.of("name", "Renamed", "icon", icon("jpeg", 16)), 200);
        assertNotEquals(saved, changed.get("icon").asString());
        assertTrue(changed.get("icon").asString().startsWith("data:image/png;base64,"));
        assertTrue(api.get("/platforms").toString().contains(changed.get("icon").asString()));
        assertFalse(api.get("/activity?platformId=" + id).toString().contains("base64"));
        assertTrue(patch(path, Map.of("name", "Renamed", "icon", ""), 200).get("icon").isNull());
        assertNull(jdbc.queryForObject("SELECT icon FROM platform WHERE id = ?", String.class, id));
    }

    @Test
    void invalidPlatformIconsLeaveTheExistingPlatformUntouched() throws Exception {
        var id = platform("Icon validation");
        var png = icon("png", 8);
        for (var invalid : new String[]{"https://example.invalid/icon.png", "data:image/svg+xml;base64,PHN2Zy8+",
                png.substring(0, png.length() - 8), icon("jpeg", 8).replace("jpeg", "png"), icon("png", 2049),
                "data:image/png;base64," + "A".repeat(1_400_000)}) {
            var error = patch("/platforms/" + id, Map.of("name", "Changed", "icon", invalid), 400);
            assertEquals("INVALID_ICON", error.get("code").asString());
        }
        assertEquals("Icon validation", jdbc.queryForObject("SELECT name FROM platform WHERE id = ?", String.class, id));
    }

    private static String icon(String type, int width) throws Exception {
        var out = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(new BufferedImage(width, 16, BufferedImage.TYPE_INT_RGB), type, out));
        return "data:image/" + type + ";base64," + Base64.getEncoder().encodeToString(out.toByteArray());
    }

    @Test
    void duplicateEmailLeavesNoReferenceOrActivityEvenForArchivedAccounts() throws Exception {
        var id = platform("Duplicates");
        var saved = register(id, " user@example.invalid ");
        assertTrue(saved.get("id").isString());
        assertEquals("user@example.invalid", saved.get("email").asString());
        assertEquals("unverified", saved.get("accountStatus").asString());
        assertTrue(saved.get("allowNew").asBoolean());
        assertEquals(0, saved.get("version").asInt());
        assertTrue(saved.get("archivedAt").isNull());
        assertTrue(saved.get("positions").isEmpty());
        assertTrue(saved.get("plans").isEmpty());
        var duplicate = Map.of("platformId", id, "email", "USER@example.invalid");
        var problem = api.post("/accounts", duplicate, 409);
        assertEquals("ACCOUNT_DUPLICATE", problem.get("code").asString());
        assertFalse(problem.toString().contains("USER@"));
        register("microsoft", "USER@example.invalid");
        jdbc.update("UPDATE managed_account SET archived_at = now() WHERE provider = ?", id);
        api.post("/accounts", duplicate, 409);
        patch("/accounts/" + saved.get("id").asString(), Map.of("version", 0, "name", "ignored"), 409);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM account_ref WHERE provider = ?", Integer.class, id));
        assertEquals(2, api.get("/activity?platformId=" + id).size());
        assertTrue(api.get("/account-options?platformId=" + id).isEmpty());
        var search = api.post("/accounts/search", Map.of("platformId", id, "size", 8, "page", 1), 200);
        assertEquals(0, search.get("totalAccounts").asInt());
        assertTrue(search.get("matchingIds").isEmpty());
    }

    @Test
    void activityFailureRollsBackBothAccountTables() throws Exception {
        var id = platform("Rollback");
        jdbc.execute("ALTER TABLE account_event ADD CONSTRAINT fail_audit CHECK (item <> '관리 계정') NOT VALID");
        try {
            api.post("/accounts", Map.of("platformId", id, "email", "rollback@example.invalid"), 500);
        } finally {
            jdbc.execute("ALTER TABLE account_event DROP CONSTRAINT fail_audit");
        }
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM account_ref WHERE provider = ?", Integer.class, id));
        assertTrue(api.get("/account-options?platformId=" + id).isEmpty());
        assertEquals(1, api.get("/activity?platformId=" + id).size());
    }

    @Test
    void patchPreservesMissingFieldsClearsNullAndChecksTheVersionBeforeRecordingChanges() throws Exception {
        var id = platform("Edit");
        var create = new HashMap<String, Object>(Map.of("platformId", id, "email", "edit@example.invalid",
                "name", "sample name", "memo", "private memo", "allowNew", false, "accountStatus", "unverified"));
        create.put("phone", null);
        var saved = api.post("/accounts", create, 201);
        var path = "/accounts/" + saved.get("id").asString();
        var update = new HashMap<String, Object>(Map.of("version", 0, "accountStatus", "recovery"));
        update.put("name", null);
        var edited = patch(path, update, 200);
        assertFalse(edited.hasNonNull("name"));
        assertFalse(edited.get("allowNew").asBoolean());
        assertEquals(1, edited.get("version").asInt());
        assertEquals("recovery", edited.get("accountStatus").asString());
        assertTrue(edited.hasNonNull("checkedAt"));
        var conflict = patch(path, Map.of("version", 0, "memo", "stale"), 409);
        assertEquals("VERSION_CONFLICT", conflict.get("code").asString());
        var detail = api.get(path);
        assertEquals("private memo", detail.get("memo").asString());
        assertEquals(edited.get("checkedAt"), detail.get("checkedAt"));
        assertTrue(detail.get("family").isNull());
        assertTrue(detail.get("workspaces").isEmpty());
        assertTrue(api.post(path + "/copy", Map.of("field", "email"), 200).get("recorded").asBoolean());
        api.post(path + "/copy", Map.of("field", "unsupported"), 400);
        var events = api.get("/activity?platformId=" + id);
        assertEquals(6, events.size());
        assertEquals("계정 이메일", events.get(0).get("item").asString());
        assertEquals("복사", events.get(0).get("action").asString());
        assertEquals(saved.get("id"), events.get(0).get("target"));
        assertEquals("조회", events.get(1).get("action").asString());
        assertEquals("복구 필요", events.get(2).get("action").asString());
        assertEquals("수정", events.get(3).get("action").asString());
        assertFalse(events.toString().contains("@"));
        assertFalse(events.toString().contains("private memo"));
        assertFalse(events.toString().contains("sample name"));
        assertEquals(2, patch(path, Map.of("version", 1), 200).get("version").asInt());
        assertFalse(patch(path, Map.of("version", 2, "accountStatus", "unverified"), 200).hasNonNull("checkedAt"));
    }

    private HttpResponse<String> race(String method, String path, Object first, Object second, int success, String code)
            throws Exception {
        var csrf = api.get("/csrf").get("token").asString();
        var a = api.sendAsync(method, path, first, csrf);
        var b = api.sendAsync(method, path, second, csrf);
        var left = a.get();
        var right = b.get();
        var saved = left.statusCode() == success ? left : right;
        var rejected = left.statusCode() == success ? right : left;
        assertEquals(success, saved.statusCode());
        assertEquals(409, rejected.statusCode());
        assertEquals(code, app.getBean(ObjectMapper.class).readTree(rejected.body()).get("code").asString());
        return saved;
    }

    @Test
    void concurrentRegistrationAndPatchesCommitOnlyOneWinnerEach() throws Exception {
        var id = platform("Concurrent");
        var saved = race("POST", "/accounts", Map.of("platformId", id, "email", "race@example.invalid"),
                Map.of("platformId", id, "email", "RACE@example.invalid"), 201, "ACCOUNT_DUPLICATE");
        var accountId = app.getBean(ObjectMapper.class).readTree(saved.body()).get("id").asString();
        var path = "/accounts/" + accountId;
        assertEquals("/api/v1" + path, saved.headers().firstValue("Location").orElseThrow());
        race("PATCH", path, Map.of("version", 0, "name", "one"), Map.of("version", 0, "name", "two"),
                200, "VERSION_CONFLICT");
        assertEquals(3, api.get("/activity?platformId=" + id).size());
        assertEquals(1, api.get(path).get("version").asInt());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM account_ref WHERE provider = ?", Integer.class, id));
    }

    @Test
    void invalidEditsCannotMoveAnAccountOrOverrideReadonlyFields() throws Exception {
        var id = platform("Validation");
        api.post("/accounts", Map.of("platformId", "missing", "email", "new@example.invalid"), 404);
        var invalid = api.post("/accounts", Map.of("platformId", id, "email", "invalid"), 400);
        assertTrue(invalid.get("fieldErrors").has("email"));
        var first = register(id, "first@example.invalid");
        register(id, "second@example.invalid");
        String path = "/accounts/" + first.get("id").asString();
        patch(path, Map.of("email", "new@example.invalid"), 400);
        patch(path, Map.of("version", 0.7), 400);
        patch(path, Map.of("version", 0, "platformId", "microsoft"), 400);
        patch(path, Map.of("version", 0, "archivedAt", "2026-01-01T00:00:00Z"), 400);
        patch(path, Map.of("version", 0, "accountStatus", "unknown"), 400);
        patch(path, Map.of("version", 0, "allowNew", "false"), 400);
        patch(path, Map.of("version", 0, "recoveryEmail", "invalid"), 400);
        patch(path, Map.of("version", 0, "accountStatus", "active", "checkedProfileId", "123"), 409);
        var clear = new HashMap<String, Object>();
        clear.put("version", 0);
        clear.put("email", null);
        patch(path, clear, 400);
        var duplicate = patch(path, Map.of("version", 0, "email", "SECOND@example.invalid"), 409);
        assertEquals("ACCOUNT_DUPLICATE", duplicate.get("code").asString());
        assertEquals(first.get("email"), api.get(path).get("email"));
        var missing = api.send("GET", "/accounts/999999", null, null, 404);
        assertEquals("ACCOUNT_NOT_FOUND", missing.get("code").asString());
    }

    @Test
    void searchReturnsOnlyMemosMatchingANonblankQuery() throws Exception {
        var id = platform("Memo search");
        var account = api.post("/accounts", Map.of("platformId", id, "email", "owner@example.invalid",
                "memo", "Follow up"), 201);
        var filters = new HashMap<String, Object>(Map.of("platformId", id, "page", 1, "size", 8, "query", " FOLLOW "));
        var item = api.post("/accounts/search", filters, 200).get("items").get(0);
        assertTrue(item.hasNonNull("memo"));
        assertEquals("Follow up", item.get("memo").asString());
        for (String query : new String[] {"owner", "  "}) {
            filters.put("query", query);
            assertFalse(api.post("/accounts/search", filters, 200).get("items").get(0).has("memo"));
        }
        assertEquals("Follow up", api.get("/accounts/" + account.get("id").asString()).get("memo").asString());
    }

    @Test
    void registrationOrderAndStatusTiesAreStableAcrossSearchPages() throws Exception {
        var id = platform("Registration order");
        var first = register(id, "c@example.invalid").get("id");
        var second = register(id, "a@example.invalid").get("id");
        var last = register(id, "b@example.invalid").get("id");
        patch("/accounts/" + first.asString(), Map.of("version", 0, "name", "Edited"), 200);
        var filters = new HashMap<String, Object>(Map.of("platformId", id, "page", 1, "size", 2,
                "sort", "id", "direction", "desc"));
        var page = api.post("/accounts/search", filters, 200);
        assertEquals(last, page.get("items").get(0).get("id"));
        assertEquals(second, page.get("items").get(1).get("id"));
        filters.put("page", 2);
        var next = api.post("/accounts/search", filters, 200);
        assertEquals(first, next.get("items").get(0).get("id"));
        assertEquals(page.get("matchingIds"), next.get("matchingIds"));
        filters.put("sort", "accountStatus");
        assertEquals(page.get("matchingIds"), api.post("/accounts/search", filters, 200).get("matchingIds"));
    }

    @Test
    void searchFiltersBeforePagingAndCountsOnlyAccountsInTheSelectedPlatform() throws Exception {
        var id = platform("Search");
        register(id, "z@example.invalid");
        var a = api.post("/accounts", Map.of("platformId", id, "email", "a@example.invalid",
                "name", "Needle", "accountStatus", "active"), 201);
        var b = api.post("/accounts", Map.of("platformId", id, "email", "b@example.invalid",
                "memo", "needle%_", "accountStatus", "active"), 201);
        var filters = new HashMap<String, Object>(Map.of("platformId", id, "query", " NEEDLE ", "size", 1, "page", 2,
                "status", "", "profileId", "", "subscription", "", "sort", "email", "direction", "desc"));
        var result = api.post("/accounts/search", filters, 200);
        assertEquals(3, result.get("totalAccounts").asInt());
        assertEquals(3, result.get("unassigned").asInt());
        assertEquals(2, result.get("totalElements").asInt());
        assertEquals(2, result.get("page").asInt());
        assertEquals(1, result.get("size").asInt());
        assertEquals(1, result.get("items").size());
        assertEquals(a.get("id"), result.get("items").get(0).get("id"));
        assertEquals(b.get("id"), result.get("matchingIds").get(0));
        assertEquals(a.get("id"), result.get("matchingIds").get(1));
        assertTrue(result.get("profiles").isEmpty());
        filters.putAll(Map.of("query", "%_", "sort", "accountStatus", "profileId", "none", "subscription", "no", "page", 1));
        assertEquals(1, api.post("/accounts/search", filters, 200).get("totalElements").asInt());
        filters.putAll(Map.of("query", "", "status", "unverified", "sort", "id"));
        assertEquals(1, api.post("/accounts/search", filters, 200).get("totalElements").asInt());
        filters.put("subscription", "student");
        assertTrue(api.post("/accounts/search", filters, 200).get("items").isEmpty());
        filters.put("size", 101);
        api.post("/accounts/search", filters, 400);
        filters.putAll(Map.of("size", 100, "sort", "country"));
        api.post("/accounts/search", filters, 400);
        var options = api.get("/account-options?platformId=" + id);
        assertEquals(3, options.size());
        assertTrue(options.get(0).has("accountStatus"));
        assertFalse(options.toString().contains("needle"));
    }
}
