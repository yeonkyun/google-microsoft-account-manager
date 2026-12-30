package com.example.orbit;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.http.HttpRequest.BodyPublisher;
import java.net.http.HttpRequest.BodyPublishers;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

import javax.imageio.ImageIO;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.*;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DataAccessTest {
    private ConfigurableApplicationContext app;
    private ObjectMapper json;
    private TestClient api;
    private String csrf, provider, owner, subscription, files;
    private Map<String, Object> contract;
    private int sequence;

    @BeforeAll
    void start() throws Exception {
        app = TestDatabase.start(DataAccessTest.class);
        json = app.getBean(ObjectMapper.class);
        api = new TestClient(app).login();
        csrf = api.get("/csrf").get("token").asString();
    }

    @AfterAll
    void close() {
        if (api != null) api.close();
        if (app != null) app.close();
    }

    private String create(String path, Object body) throws Exception {
        return api.post(path, body, 201).get("id").asString();
    }

    @BeforeEach
    void setup() throws Exception {
        provider = create("/platforms", Map.of("name", "Files " + ++sequence));
        owner = create("/accounts", Map.of("platformId", provider, "email", "owner@example.invalid",
                "accountStatus", "active", "memo", "가상 메모", "phone", "00123456"));
        var plan = create("/plans", Map.of("platformId", provider, "name", "Family", "currency", "JPY", "cost", "1000",
                "monthlyWon", 4800, "mode", "group", "cycle", 1, "workspace", false, "reminderIds", List.of()));
        contract = new HashMap<String, Object>(Map.of("platformId", provider, "accountId", owner, "planId", plan,
                "planVersion", 0, "deal", "regular", "start", "2025-01-01", "paidThrough", "2025-12-31", "cycle", 1, "cost", "1000"));
        contract.putAll(Map.of("custom", Map.of(), "sharing", true, "verified", true,
                "nextBill", "2026-01-01", "maintainUntil", "2026-12-31"));
        subscription = create("/subscriptions", contract);
        files = "/subscriptions/" + subscription + "/files";
    }

    private void confirm(String kind) throws Exception {
        api.post("/session/confirm", Map.of("action", "export", "target", provider + "/" + kind, "password", TestClient.PASSWORD), 200);
    }

    private JsonNode export(String kind, List<String> ids, List<String> columns, int expected) throws Exception {
        confirm(kind);
        var request = new HashMap<String, Object>(Map.of("platformId", provider, "kind", kind, "ids", ids, "columns", columns));
        if (kind.equals("cash")) request.put("month", "2026-01");
        return api.post("/exports", request, expected);
    }

    @Test
    void exportRequiresOneFreshConfirmationForThisPlatformAndList() throws Exception {
        var request = Map.of("platformId", provider, "kind", "accounts", "ids", List.of(owner), "columns", List.of("계정 이메일"));
        api.post("/exports", request, 403);
        confirm("buyers");
        api.post("/exports", request, 403);
        confirm("accounts");
        app.getBean(TestDatabase.TestTime.class).advance(60);
        api.post("/exports", request, 403);
        confirm("accounts");
        var foreign = new HashMap<>(request);
        foreign.put("platformId", "microsoft");
        api.post("/exports", foreign, 403);
        api.post("/exports", request, 403);
        confirm("accounts");
        var first = api.sendAsync("POST", "/exports", request, csrf);
        var second = api.sendAsync("POST", "/exports", request, csrf);
        assertEquals(List.of(200, 403), Stream.of(first.get().statusCode(), second.get().statusCode()).sorted().toList());
        api.post("/exports", request, 403);
    }

    @Test
    void exportRejectsArchivedForeignAndDuplicateRowsAndUnknownOrPrivateColumns() throws Exception {
        var other = create("/accounts", Map.of("platformId", "microsoft", "email", "other@example.invalid"));
        for (var ids : List.of(List.of(owner, owner), List.of(owner, other), List.<String>of())) {
            assertEquals("INVALID_RANGE", export("accounts", ids, List.of("계정 이메일"), 400).get("code").asString());
        }
        for (var column : List.of("비밀번호", "OTP", "증빙 파일", "계정 이메일", "거래 금액")) {
            export("accounts", List.of(owner), List.of("계정 이메일", column), 400);
        }
        export("accounts", List.of(owner), List.of(), 400);
        export("files", List.of(subscription), List.of("증빙 파일"), 400);
        api.post("/accounts/" + owner + "/archive", Map.of("version", 0), 200);
        export("accounts", List.of(owner), List.of("계정 이메일"), 400);
    }

    @Test
    void selectedAccountAndSubscriptionCellsFollowRequestOrderWithNoHiddenColumns() throws Exception {
        var second = create("/accounts", Map.of("platformId", provider, "email", "second@example.invalid"));
        for (var kind : List.of("server", "local")) {
            var id = create("/profiles", Map.of("platformId", provider, "kind", kind, "name", "Work"));
            api.send("PUT", "/profiles/" + id, Map.of("version", 0, "ids", List.of(owner)), csrf, 200);
        }
        var columns = List.of("계정 상태", "프로필", "구독", "계정 이메일", "전화번호", "신규 배정 허용");
        var sheet = export("accounts", List.of(second, owner), columns, 200);
        assertEquals(json.valueToTree(List.of(columns, List.of("미확인", "", "", "second@example.invalid", "", "허용"),
                List.of("정상", "서버 · Work · 로컬 · Work", "Family (JPY)", "owner@example.invalid", "00123456", "허용"))), sheet);
        var row = export("subscriptions", List.of(subscription), List.of("요금제", "시작일", "결제 주기", "다음 결제일",
                "확보한 이용일", "혜택 종료일", "결제 통화", "공급사 비용", "공유"), 200).get(1);
        assertEquals(json.valueToTree(List.of("Family (JPY)", "2025-01-01", "월간", "2026-01-01", "2025-12-31",
                "", "JPY", "1000", "공유 중")), row);
        var activity = api.get("/activity?platformId=" + provider);
        assertEquals("내보내기", activity.get(0).get("action").asString());
        assertFalse(activity.toString().contains("owner@example"));
    }

    @Test
    void subscriptionSharingFollowsDatesThenArchiveWorkspaceAndSharing() throws Exception {
        contract.putAll(Map.of("start", "2026-01-02", "paidThrough", "2026-01-31", "nextBill", "2026-02-01"));
        var future = create("/subscriptions", contract);
        contract.putAll(Map.of("start", "2026-01-01", "endsOn", "2026-01-01"));
        var today = create("/subscriptions", contract);
        contract.put("sharing", false);
        var personal = create("/subscriptions", contract);
        var plan = create("/plans", Map.of("platformId", provider, "name", "Team", "currency", "JPY", "cost", "1000",
                "monthlyWon", 0, "cycle", 1, "mode", "member", "workspace", true, "pendingSeats", "accept", "reminderIds", List.of()));
        contract.putAll(Map.of("planId", plan, "workspaceName", "Office", "verified", false,
                "tiers", List.of(Map.of("id", "a", "name", "Basic", "count", 1, "cost", "0"))));
        var team = create("/subscriptions", contract);
        var ids = List.of(future, today, personal, team);
        var columns = List.of("공유");
        assertEquals(json.valueToTree(List.of(columns, List.of("시작 전"), List.of("공유 중"), List.of("개인"), List.of("워크스페이스"))),
                export("subscriptions", ids, columns, 200));
        api.post("/accounts/" + owner + "/archive", Map.of("version", 0), 200);
        assertEquals(json.valueToTree(List.of(columns, List.of("시작 전"), List.of("보관"), List.of("보관"), List.of("보관"))),
                export("subscriptions", ids, columns, 200));
    }

    @Test
    void equalExpiryDatesKeepTheFirstSubscriptionOrderAfterRenewal() throws Exception {
        var plan = create("/plans", Map.of("platformId", provider, "name", "Extra", "currency", "JPY", "cost", "1000",
                "monthlyWon", 4800, "mode", "group", "cycle", 1, "workspace", false));
        contract.put("planId", plan);
        var extra = create("/subscriptions", contract);
        var group = create("/groups", Map.of("platformId", provider, "accountId", owner, "name", "Group",
                "capacity", 1, "extra", 0, "subscriptionIds", List.of(subscription, extra)));
        var first = new HashMap<String, Object>(Map.of("subscriptionId", subscription, "name", "Family", "start", "2025-12-01",
                "end", "2025-12-31", "cycleStart", "2025-12-01", "firstEnd", "2025-12-31", "basis", "full"));
        first.putAll(Map.of("monthlyWon", 4800, "days", 0, "months", 1, "base", 4800, "deduction", 0, "amount", 4800));
        var second = new HashMap<>(first);
        second.putAll(Map.of("subscriptionId", extra, "name", "Extra", "months", 2, "base", 9600, "amount", 9600, "end", "2026-01-31"));
        var order = Map.of("platformId", provider, "groupId", group, "version", 0, "payer", "가상",
                "contact", Map.of("channelId", "open", "value", "바다"), "email", "",
                "lines", List.of(first, second), "payment", Map.of("amount", 14400, "date", "2025-12-01"));
        var id = api.send("POST", "/enrollments", order, csrf, 201, provider).get("id").asString();
        var term = api.get("/buyers?platformId=" + provider).get(0).get("terms").get(0).get("id").asString();
        var line = Map.of("previous", term, "months", 1, "start", "2026-01-01", "end", "2026-01-31",
                "amount", 4800, "monthlyWon", 4800, "credit", 0, "name", "Family");
        var renewal = Map.of("version", 1, "lines", List.of(line), "payment", Map.of("amount", 4800, "date", "2026-01-01", "payer", "가상"));
        api.send("POST", "/buyers/" + id + "/renewals", renewal, csrf, 201, provider);
        var rows = export("buyers", List.of(id), List.of("이용 구독", "가까운 만료일"), 200);
        assertEquals(json.valueToTree(List.of("Family · Extra", "2026-01-31")), rows.get(1));
    }

    @Test
    void buyersAndCashUseCurrentPrimaryContactAndOnlyConfirmedAmountsInTheSelectedMonth() throws Exception {
        var group = create("/groups", Map.of("platformId", provider, "accountId", owner, "name", "Group",
                "capacity", 1, "extra", 0, "subscriptionIds", List.of(subscription)));
        var quote = new HashMap<String, Object>(Map.of("subscriptionId", subscription, "name", "Family", "start", "2025-12-01",
                "end", "2026-01-31", "cycleStart", "2025-12-01", "firstEnd", "2025-12-31", "basis", "2025-12-01"));
        quote.putAll(Map.of("monthlyWon", 4800, "days", 0, "months", 2, "base", 9600, "deduction", 0, "amount", 9600));
        var order = Map.of("platformId", provider, "groupId", group, "version", 0, "payer", "가상",
                "contact", Map.of("channelId", "open", "value", "바다"), "email", "invite@example.invalid",
                "lines", List.of(quote), "payment", Map.of("amount", 9600, "date", "2025-12-01", "memo", ""));
        var id = api.send("POST", "/enrollments", order, csrf, 201, provider).get("id").asString();
        var path = "/buyers/" + id;
        api.send("PATCH", path + "/profile", Map.of("version", 1, "contact", Map.of("channelId", "market", "value", "하늘")), csrf, 200);
        var buyer = api.get("/buyers?platformId=" + provider).get(0);
        var contact = buyer.get("contacts").get(1).get("id").asString();
        api.send("PATCH", path + "/profile", Map.of("version", 2, "primary", contact), csrf, 200);
        var payment = buyer.get("payments").get(0).get("id").asString();
        var unassigned = api.send("POST", path + "/payments", Map.of("version", 3, "payer", "가상", "date", "2026-01-01",
                "amount", 2400), csrf, 201, provider).get("id").asString();
        var refund = api.send("POST", path + "/refunds", Map.of("version", 4, "action", "request", "reason", "excess",
                "paymentId", payment, "due", "2026-01-01", "memo", "가상 접수"), csrf, 201, provider).get("id").asString();
        var columns = List.of("거래일", "구분", "대상", "거래 금액", "상태");
        export("cash", List.of("p-" + payment), columns, 400);
        export("cash", List.of("r-" + refund), columns, 400);
        api.send("POST", path + "/refunds", Map.of("version", 5, "action", "confirm", "paymentId", payment,
                "id", refund, "amount", 400, "used", 0, "fee", 0), csrf, 201, provider + "confirm");
        api.send("POST", path + "/refunds", Map.of("version", 6, "action", "send", "paymentId", payment,
                "id", refund, "amount", 400, "verified", true, "date", "2026-01-01"), csrf, 201, provider + "sent");
        var charge = new HashMap<String, Object>(Map.of("subscriptionId", subscription, "version", 0,
                "due", "2026-01-01", "date", "2026-01-01", "cost", "1000"));
        charge.put("won", null);
        var cost = api.send("POST", "/charges", charge, csrf, 201, provider).get("id").asString();
        export("cash", List.of("c-" + cost), columns, 400);
        api.send("POST", "/charges", Map.of("id", cost, "won", 9350), csrf, 201, provider + "confirmed");
        var rows = export("cash", List.of("c-" + cost, "p-" + unassigned, "r-" + refund), columns, 200);
        assertEquals(json.valueToTree(List.of(columns, List.of("2026-01-01", "구독비", "owner@example.invalid", -9350, "청구 확정"),
                List.of("2026-01-01", "입금", "하늘 · 가상", 2400, "미배정"), List.of("2026-01-01", "환불", "하늘 · 가상", -400, "송금 완료"))), rows);
        var data = export("buyers", List.of(id), List.of("구매자 번호", "기본 채널", "기본 연락처", "입금자명", "초대 이메일",
                "이용 구독", "가까운 만료일", "메모"), 200);
        assertEquals(json.valueToTree(List.of("00001", "중고나라 채팅", "하늘", "가상", "invite@example.invalid",
                "Family", "2026-01-31", "")), data.get(1));
    }

    private BodyPublisher multipart(String name, String type, byte[] bytes) {
        return BodyPublishers.concat(BodyPublishers.ofString("--orbit-test\r\nContent-Disposition: form-data; name=\"file\"; filename=\""
                + name + "\"\r\nContent-Type: " + type + "\r\n\r\n"), BodyPublishers.ofByteArray(bytes),
                BodyPublishers.ofString("\r\n--orbit-test--\r\n"));
    }

    private JsonNode upload(String name, String type, byte[] bytes, int expected) throws Exception {
        var response = api.file(files, csrf, multipart(name, type, bytes));
        assertEquals(expected, response.statusCode());
        var result = json.readTree(response.body());
        if (expected >= 400) {
            assertTrue(response.headers().firstValue("Content-Type").orElseThrow().startsWith("application/problem+json"));
            assertFalse(result.toString().contains(name));
            assertTrue(result.hasNonNull("detail"));
        }
        return result;
    }

    private byte[] example(String type) throws Exception {
        var out = new ByteArrayOutputStream();
        if (type.equals("pdf")) {
            try (var doc = new PDDocument()) {
                doc.addPage(new PDPage());
                doc.save(out);
            }
        } else {
            assertTrue(ImageIO.write(new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB), type, out));
        }
        return out.toByteArray();
    }

    @Test
    void privateEvidenceRoundTripsAsBinaryWithOneRecordOnRetryAndNoNameInActivity() throws Exception {
        assertTrue(api.get(files).isEmpty());
        for (var ext : List.of("pdf", "jpeg", "png")) {
            var bytes = example(ext);
            var type = ext.equals("pdf") ? "application/pdf" : "image/" + ext;
            var name = "가상 자료." + ext;
            var info = upload(Normalizer.normalize(name, Normalizer.Form.NFD), type, bytes, 201);
            assertEquals(name, info.get("name").asString());
            assertEquals(info, upload(name, type, bytes, 200));
            assertEquals(bytes.length, info.get("size").asInt());
            assertEquals(type, info.get("type").asString());
            var path = files + "/" + info.get("id").asString();
            for (var mode : List.of("preview", "download")) {
                var response = api.file(path + "/" + mode, null, null);
                assertEquals(200, response.statusCode());
                assertEquals(type, response.headers().firstValue("Content-Type").orElseThrow());
                assertTrue(response.headers().firstValue("Cache-Control").orElseThrow().contains("no-store"));
                assertTrue(response.headers().firstValue("Content-Disposition").orElseThrow()
                        .startsWith(mode.equals("preview") ? "inline" : "attachment"));
                assertArrayEquals(bytes, response.body());
            }
        }
        assertEquals(3, api.get(files).size());
        var activity = api.get("/activity?platformId=" + provider);
        assertFalse(activity.toString().contains("가상 자료"));
        assertEquals("다운로드", activity.get(0).get("action").asString());
        assertEquals("미리보기", activity.get(1).get("action").asString());
        assertEquals("업로드", activity.get(2).get("action").asString());
    }

    @Test
    void mismatchedTruncatedUnsafeAndOversizeFilesDoNotReachStorage() throws Exception {
        var png = example("png");
        upload("자료.jpg", "image/png", png, 400);
        upload("자료.pdf", "application/pdf", png, 400);
        upload("자료.png", "image/png", Arrays.copyOf(png, 30), 400);
        upload("자료.jpg", "image/jpeg", new byte[]{-1, -40, -1}, 400);
        upload("자료.pdf", "application/pdf", "%PDF-1.7\n%%EOF".getBytes(), 400);
        upload("../자료.png", "image/png", png, 400);
        upload("빈 자료.png", "image/png", new byte[0], 400);
        var error = upload("초과.pdf", "application/pdf", new byte[10 * 1024 * 1024 + 1], 413);
        assertEquals("INVALID_FILE", error.get("code").asString());
        upload("과대 요청.pdf", "application/pdf", new byte[12 * 1024 * 1024], 413);
        assertTrue(api.get(files).isEmpty());
    }

    @Test
    void sameFileNameInTwoSubscriptionsNeverGrantsAccessAcrossThem() throws Exception {
        var bytes = example("png");
        var first = upload("a.png", "image/png", bytes, 201).get("id").asString();
        files = "/subscriptions/" + create("/subscriptions", contract) + "/files";
        assertTrue(api.get(files).isEmpty());
        api.send("GET", files + "/" + first + "/preview", null, null, 404);
        api.send("GET", files + "/" + first + "/download", null, null, 404);
        assertNotEquals(first, upload("a.png", "image/png", bytes, 201).get("id").asString());
    }

    @Test
    void aFullTenMiBFileFitsIncludingMultipartOverhead() throws Exception {
        var pdf = example("pdf");
        int offset = new String(pdf, StandardCharsets.ISO_8859_1).lastIndexOf("startxref");
        var full = Arrays.copyOf(pdf, 10 * 1024 * 1024);
        int end = full.length - (pdf.length - offset);
        Arrays.fill(full, offset, end, (byte) ' ');
        System.arraycopy(pdf, offset, full, end, pdf.length - offset);
        var info = upload("limit.PDF", "application/pdf", full, 201);
        assertEquals(full.length, info.get("size").asInt());
        assertEquals(info, api.get(files).get(0));
    }

    @Test
    void simultaneousRetriesRecordOnlyOneUploadAndPreserveDifferentContent() throws Exception {
        var bytes = example("pdf");
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(() -> api.file(files, csrf, multipart("a.pdf", "application/pdf", bytes)));
            var second = pool.submit(() -> api.file(files, csrf, multipart("a.pdf", "application/pdf", bytes)));
            assertEquals(List.of(200, 201), Stream.of(first.get().statusCode(), second.get().statusCode()).sorted().toList());
            assertEquals(json.readTree(first.get().body()), json.readTree(second.get().body()));
        }
        assertEquals(1, api.get(files).size());
        var other = Arrays.copyOf(bytes, bytes.length + 1);
        other[bytes.length] = '\n';
        upload("a.pdf", "application/pdf", other, 201);
        assertEquals(2, api.get(files).size());
    }

    @Test
    void aJpegWithNoCompressedImageDataCannotHideBehindAnEndMarker() throws Exception {
        var jpeg = example("jpeg");
        var truncated = Arrays.copyOf(jpeg, jpeg.length - 5);
        truncated[truncated.length - 2] = -1;
        truncated[truncated.length - 1] = -39;
        upload("broken.jpeg", "image/jpeg", truncated, 400);
    }

    @Test
    void accountErasureDropsAllEvidenceButRetainsTheSubscription() throws Exception {
        var bytes = example("jpeg");
        var info = upload("sample.jpg", "image/jpeg", bytes, 201);
        var path = files + "/" + info.get("id").asString() + "/download";
        try (var anonymous = new TestClient(app)) {
            anonymous.send("GET", path, null, null, 401);
            anonymous.send("GET", files, null, null, 401);
        }
        var jdbc = app.getBean(JdbcTemplate.class);
        jdbc.update("UPDATE subscription SET ends_on = '2025-12-31' WHERE id = ?", subscription);
        api.post("/accounts/" + owner + "/archive", Map.of("version", 0), 200);
        assertEquals(info, api.get(files).get(0));
        api.post("/session/confirm", Map.of("action", "erase", "target", owner, "password", TestClient.PASSWORD), 200);
        api.post("/accounts/" + owner + "/erase", Map.of("version", 1), 200);
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM attachment WHERE subscription_id = ?", Integer.class, subscription));
        api.send("GET", files, null, null, 404);
        api.send("GET", path, null, null, 404);
        upload("sample.jpg", "image/jpeg", bytes, 404);
        assertEquals(json.valueToTree(List.of("삭제된 계정", "종료")),
                export("subscriptions", List.of(subscription), List.of("계정 이메일", "공유"), 200).get(1));
    }
}
