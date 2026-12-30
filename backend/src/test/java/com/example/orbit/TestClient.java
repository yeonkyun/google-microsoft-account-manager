package com.example.orbit;

import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import javax.crypto.spec.SecretKeySpec;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import com.example.orbit.operator.OperatorAccount;
import org.apache.commons.codec.binary.Base32;

import org.springframework.context.ConfigurableApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

public final class TestClient implements AutoCloseable {
    static final String EMAIL = "operator@example.test";
    static final String PASSWORD = "synthetic-operator-password";
    static final Map<String, String> LOGIN = Map.of("email", EMAIL, "password", PASSWORD);

    private final ConfigurableApplicationContext app;
    private final String base;
    private final ObjectMapper json;
    private final CookieManager cookies = new CookieManager();
    private final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).build();

    public TestClient(ConfigurableApplicationContext app) {
        this.app = app;
        base = "http://127.0.0.1:" + app.getEnvironment().getRequiredProperty("local.server.port") + "/api/v1";
        json = app.getBean(ObjectMapper.class);
    }

    public TestClient login() throws Exception {
        var db = app.getBean(TestDatabase.class);
        var time = app.getBean(TestDatabase.TestTime.class);
        if (db.setupKey == null) app.getBean(OperatorAccount.class).create(EMAIL, PASSWORD);
        var pending = post("/session/login", LOGIN, 200);
        if (db.setupKey == null) db.setupKey = pending.get("setup").get("key").asString();
        time.advance(30);
        post("/session/verify", Map.of("code", code(db.setupKey, time.instant())), 200);
        return this;
    }

    static String code(String key, Instant instant) throws Exception {
        var otp = new TimeBasedOneTimePasswordGenerator();
        return otp.generateOneTimePasswordString(new SecretKeySpec(new Base32().decode(key), otp.getAlgorithm()), instant);
    }

    public JsonNode get(String path) throws Exception {
        return send("GET", path, null, null, 200);
    }

    public JsonNode post(String path, Object body, int expected) throws Exception {
        return send("POST", path, body, get("/csrf").get("token").asString(), expected);
    }

    public CompletableFuture<HttpResponse<String>> sendAsync(String method, String path, Object body, String csrf) {
        return sendAsync(method, path, body, csrf, null);
    }

    public CompletableFuture<HttpResponse<String>> sendAsync(String method, String path, Object body, String csrf, String key) {
        var request = HttpRequest.newBuilder(URI.create(base + path));
        if (csrf != null) request.header("X-CSRF-TOKEN", csrf);
        if (key != null) request.header("Idempotency-Key", key);
        if (body != null) request.header("Content-Type", "application/json");
        request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
        return http.sendAsync(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    public JsonNode send(String method, String path, Object body, String csrf, int expected) throws Exception {
        return send(method, path, body, csrf, expected, null);
    }

    public JsonNode send(String method, String path, Object body, String csrf, int expected, String key) throws Exception {
        var response = sendAsync(method, path, body, csrf, key).get();
        assertEquals(expected, response.statusCode(), method + " " + path);
        var result = json.readTree(response.body());
        if (expected >= 400) {
            assertTrue(response.headers().firstValue("Content-Type").orElse("").startsWith("application/problem+json"));
            assertTrue(result.hasNonNull("detail"));
        }
        return result;
    }

    HttpResponse<byte[]> file(String path, String csrf, HttpRequest.BodyPublisher body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(base + path));
        if (body != null) {
            request.header("Content-Type", "multipart/form-data; boundary=orbit-test").header("X-CSRF-TOKEN", csrf).POST(body);
        } else {
            request.header("Accept", "application/pdf, image/jpeg, image/png, application/problem+json");
        }
        return http.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    String cookie() {
        return cookies.getCookieStore().getCookies().getFirst().getValue();
    }

    @Override
    public void close() {
        http.close();
    }
}
