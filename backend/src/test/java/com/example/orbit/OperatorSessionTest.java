package com.example.orbit;

import java.io.ByteArrayInputStream;
import java.security.Principal;
import java.util.Base64;
import java.util.Map;
import java.util.stream.Stream;

import javax.imageio.ImageIO;

import com.example.orbit.operator.Confirmation;
import com.example.orbit.operator.OperatorAccount;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import org.apache.commons.codec.binary.Base32;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.jdbc.core.JdbcTemplate;

import static com.example.orbit.TestClient.*;
import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OperatorSessionTest {
    private ConfigurableApplicationContext app;
    private JdbcTemplate jdbc;
    private TestDatabase.TestTime time;

    @RestController
    static class ProtectedAction {
        private final Confirmation confirmation;

        ProtectedAction(Confirmation confirmation) {
            this.confirmation = confirmation;
        }

        @PostMapping("/api/v1/test/use")
        Map<String, String> use(Principal principal, @RequestBody Map<String, String> input) {
            confirmation.consume(input.get("action"), input.get("target"));
            return Map.of("operator", principal.getName());
        }
    }

    @BeforeAll
    void start() {
        app = TestDatabase.start(OperatorSessionTest.class, true, ProtectedAction.class);
        jdbc = app.getBean(JdbcTemplate.class);
        time = app.getBean(TestDatabase.TestTime.class);
    }

    @BeforeEach
    void reset() {
        time.advance(600);
        app.getBean(TestDatabase.class).setupKey = null;
        jdbc.update("DELETE FROM operator_user");
    }

    void provision() {
        app.getBean(OperatorAccount.class).create(EMAIL, PASSWORD);
    }

    @AfterAll
    void stop() {
        if (app != null) app.close();
    }

    @Test
    void consoleModeRegistersOnlyOneOperatorWithoutServingRequests() {
        try (var cli = TestDatabase.start(OperatorSessionTest.class, false)) {
            assertNull(cli.getEnvironment().getProperty("local.server.port"));
            var account = cli.getBean(OperatorAccount.class);
            assertThrows(IllegalArgumentException.class, () -> account.create("invalid", PASSWORD));
            assertThrows(IllegalArgumentException.class, () -> account.create(EMAIL, "short"));
            assertThrows(IllegalStateException.class, () -> account.provision(null));
            account.create("  OPERATOR@example.test ", PASSWORD);
            assertThrows(IllegalStateException.class, () -> account.create("other@example.test", PASSWORD));
            assertEquals(EMAIL, jdbc.queryForObject("SELECT email FROM operator_user", String.class));
            assertNotEquals(PASSWORD, jdbc.queryForObject("SELECT password_hash FROM operator_user", String.class));
        }
    }

    @Test
    void noUserExistsUntilProvisioningAndLoginDoesNotCreateOne() throws Exception {
        try (var client = new TestClient(app)) {
            client.post("/session/login", Map.of("email", "operator@example.test", "password", "unknown"), 401);
            assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM operator_user", Integer.class));
        }
    }

    @Test
    void anonymousRequestsCannotReadBusinessDataOrSkipCsrf() throws Exception {
        try (var client = new TestClient(app)) {
            var denied = client.send("GET", "/platforms", null, null, 401);
            assertEquals("AUTH_REQUIRED", denied.get("code").asString());
            assertEquals("anonymous", client.get("/session").get("state").asString());
            var csrf = client.send("POST", "/session/login", Map.of(), null, 403);
            assertEquals("CSRF_INVALID", csrf.get("code").asString());
            client.post("/session/confirm", Map.of(), 401);
            var expired = client.post("/session/verify", Map.of("code", "123456"), 401);
            assertEquals("SESSION_EXPIRED", expired.get("code").asString());
        }
    }

    @Test
    void firstLoginRequiresAnAuthenticatorAndRotatesBothSessions() throws Exception {
        provision();
        try (var client = new TestClient(app)) {
            String firstToken = client.get("/csrf").get("token").asString();
            String anonymous = client.cookie();
            client.post("/session/login", Map.of("email", EMAIL, "password", "wrong"), 401);
            var pending = client.post("/session/login", LOGIN, 200);
            assertEquals("verify", pending.get("state").asString());
            String challenge = client.cookie();
            assertFalse(anonymous.equals(challenge));
            assertTrue(pending.equals(client.get("/session")));
            client.send("GET", "/platforms", null, null, 401);
            client.post("/session/confirm", Map.of(), 401);

            var setup = pending.get("setup");
            String key = setup.get("key").asString();
            byte[] png = Base64.getDecoder().decode(setup.get("qrPng").asString());
            var source = new BufferedImageLuminanceSource(ImageIO.read(new ByteArrayInputStream(png)));
            var bitmap = new BinaryBitmap(new HybridBinarizer(source));
            String uri = new QRCodeReader().decode(bitmap, Map.of(DecodeHintType.PURE_BARCODE, true)).getText();
            assertTrue(uri.startsWith("otpauth://totp/Orbit:") && uri.contains("secret=" + key));
            String code = code(key, time.instant());
            client.send("POST", "/session/verify", Map.of("code", code), firstToken, 403);
            var active = client.post("/session/verify", Map.of("code", code), 200);
            assertEquals("active", active.get("state").asString());
            assertFalse(active.has("setup"));
            assertFalse(challenge.equals(client.cookie()));
            assertEquals(active, client.get("/session"));
            byte[] stored = jdbc.queryForObject("SELECT totp_key FROM operator_user", byte[].class);
            assertFalse(key.equals(new Base32().encodeToString(stored)));

            client.post("/session/logout", Map.of(), 204);
            assertEquals("anonymous", client.get("/session").get("state").asString());
            client.send("GET", "/platforms", null, null, 401);
            var again = client.post("/session/login", LOGIN, 200);
            assertEquals("verify", again.get("state").asString());
            assertFalse(again.has("setup"));
            client.post("/session/verify", Map.of("code", code), 401);
            time.advance(30);
            client.post("/session/verify", Map.of("code", code(key, time.instant())), 200);
        }
    }

    @Test
    void expiredEnrollmentCannotComplete() throws Exception {
        provision();
        try (var client = new TestClient(app)) {
            var setup = client.post("/session/login", LOGIN, 200).get("setup");
            time.advance(300);
            var expired = client.post("/session/verify", Map.of("code", code(setup.get("key").asString(), time.instant())), 401);
            assertEquals("SESSION_EXPIRED", expired.get("code").asString());
            assertEquals("anonymous", client.get("/session").get("state").asString());
        }
    }

    @Test
    void passwordThrottleSurvivesNewSessionsAndExpires() throws Exception {
        provision();
        for (int i = 0; i < 5; i++) {
            try (var client = new TestClient(app)) {
                client.post("/session/login", Map.of("email", EMAIL, "password", "wrong"), 401);
            }
        }
        try (var client = new TestClient(app)) {
            client.post("/session/login", LOGIN, 429);
            time.advance(60);
            client.post("/session/login", LOGIN, 200);
        }
    }

    @Test
    void confirmationRequiresTheRightPasswordActionAndTarget() throws Exception {
        try (var client = new TestClient(app).login(); var other = new TestClient(app).login()) {
            var body = Map.of("action", "erase", "target", "id-1", "password", PASSWORD);
            var erase = Map.of("action", "erase", "target", "id-1");
            client.post("/session/confirm", Map.of("action", "unknown", "target", "id-1", "password", PASSWORD), 400);
            client.post("/session/confirm", Map.of("action", "erase", "target", "id-1", "password", "wrong"), 403);
            var result = client.post("/session/confirm", body, 200);
            assertTrue(result.get("confirmed").asBoolean());
            other.post("/test/use", erase, 403);
            client.post("/test/use", Map.of("action", "erase", "target", "id-2"), 403);
            client.post("/test/use", erase, 403);
            client.post("/session/confirm", body, 200);
            client.post("/test/use", Map.of("action", "export", "target", "id-1"), 403);
            client.post("/session/confirm", body, 200);
            var action = client.post("/test/use", erase, 200);
            assertEquals(jdbc.queryForObject("SELECT id::text FROM operator_user", String.class), action.get("operator").asString());
            client.post("/test/use", erase, 403);
            client.post("/session/confirm", body, 200);
            time.advance(60);
            client.post("/test/use", erase, 403);
            client.post("/session/confirm", Map.of("action", "export", "target", "google/accounts", "password", PASSWORD), 200);
            client.post("/test/use", Map.of("action", "export", "target", "google/accounts"), 200);
        }
    }

    @Test
    void validationProblemsNeverEchoCredentials() throws Exception {
        try (var client = new TestClient(app)) {
            var invalid = client.post("/session/login", Map.of("password", PASSWORD), 400);
            assertEquals("INVALID_INPUT", invalid.get("code").asString());
            assertTrue(invalid.has("fieldErrors"));
            assertFalse(invalid.toString().contains(PASSWORD));
            client.post("/session/login", Map.of("email", EMAIL, "password", Map.of("secret", PASSWORD)), 400);
        }
    }

    @Test
    void codeFailuresAreLimitedAcrossPasswordLogins() throws Exception {
        provision();
        try (var client = new TestClient(app)) {
            var key = client.post("/session/login", LOGIN, 200).get("setup").get("key").asString();
            var valid = code(key, time.instant());
            var previous = code(key, time.instant().minusSeconds(30));
            var wrong = Stream.of("000000", "000001", "000002")
                    .filter(candidate -> !candidate.equals(valid) && !candidate.equals(previous)).findFirst().orElseThrow();
            for (int i = 0; i < 5; i++) client.post("/session/verify", Map.of("code", wrong), 401);
            key = client.post("/session/login", LOGIN, 200).get("setup").get("key").asString();
            client.post("/session/verify", Map.of("code", code(key, time.instant())), 429);
            time.advance(60);
            client.post("/session/verify", Map.of("code", code(key, time.instant())), 200);
        }
    }

    @Test
    void aSecondEnrollmentCannotOverwriteTheFirstOrRecoverItsKey() throws Exception {
        provision();
        try (var first = new TestClient(app); var second = new TestClient(app)) {
            var key = first.post("/session/login", LOGIN, 200).get("setup").get("key").asString();
            var other = second.post("/session/login", LOGIN, 200).get("setup").get("key").asString();
            first.post("/session/verify", Map.of("code", code(key, time.instant())), 200);
            assertFalse(second.get("/session").has("setup"));
            second.post("/session/verify", Map.of("code", code(other, time.instant())), 401);
        }
    }
}
