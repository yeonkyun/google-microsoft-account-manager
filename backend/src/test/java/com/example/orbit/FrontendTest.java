package com.example.orbit;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class FrontendTest {
    @Test
    void publicRoutesServeTheBuiltApplication() throws Exception {
        try (var app = TestDatabase.start(FrontendTest.class); var http = HttpClient.newHttpClient()) {
            var base = URI.create("http://127.0.0.1:" + app.getEnvironment().getRequiredProperty("local.server.port"));
            var dist = Path.of("../frontend/dist");
            var index = dist.resolve("index.html");
            if (Files.notExists(index)) {
                getAndHead(http, base.resolve("/login"), 404);
                return;
            }

            var html = Files.readString(index);
            for (var path : List.of("/", "/login", "/index.html", "/menu", "/search", "/tasks", "/quotes", "/cash",
                    "/activity", "/guide", "/profiles", "/settings", "/settings/reminders", "/settings/channels",
                    "/settings/platforms", "/settings/renewal-message", "/buyers", "/buyers/new", "/buyers/expiring?show=all", "/buyers/buyer-1",
                    "/accounts", "/accounts/archive", "/accounts/import", "/accounts/new", "/accounts/1", "/accounts/1/edit",
                    "/groups", "/groups/group-1", "/plans", "/plans/new", "/plans/plan-1/edit",
                    "/subscriptions", "/subscriptions/new", "/subscriptions/sub-1", "/subscriptions/sub-1/edit")) {
                var response = getAndHead(http, base.resolve(path), 200);
                assertTrue(response.headers().firstValue("Content-Type").orElseThrow().startsWith("text/html"), path);
                assertEquals(html, new String(response.body(), StandardCharsets.UTF_8), path);
            }

            var icon = getAndHead(http, base.resolve("/orbit.svg"), 200);
            assertArrayEquals(Files.readAllBytes(dist.resolve("orbit.svg")), icon.body());
            for (var extension : List.of("css", "js")) {
                var match = Pattern.compile("/assets/[^\"/]+\\." + extension).matcher(html);
                assertTrue(match.find(), extension);
                var path = match.group();
                var response = getAndHead(http, base.resolve(path), 200);
                assertEquals("gzip", response.headers().firstValue("Content-Encoding").orElse(""), path);
                try (var decoded = new GZIPInputStream(new ByteArrayInputStream(response.body()))) {
                    assertArrayEquals(Files.readAllBytes(dist.resolve(path.substring(1))), decoded.readAllBytes(), path);
                }
            }
        }
    }

    @Test
    void missingAssetsAndApisNeverReturnTheApplication() throws Exception {
        try (var app = TestDatabase.start(FrontendTest.class); var http = HttpClient.newHttpClient();
             var client = new TestClient(app)) {
            var base = URI.create("http://127.0.0.1:" + app.getEnvironment().getRequiredProperty("local.server.port"));
            getAndHead(http, base.resolve("/assets/missing.js"), 404);
            getAndHead(http, base.resolve("/missing.svg"), 404);
            getAndHead(http, base.resolve("/api/v1/missing"), 401);
            client.login().send("GET", "/missing", null, null, 404);
        }
    }

    private HttpResponse<byte[]> getAndHead(HttpClient http, URI uri, int status) throws Exception {
        var request = HttpRequest.newBuilder(uri).header("Accept-Encoding", "gzip");
        var get = http.send(request.GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        assertEquals(status, get.statusCode(), "GET " + uri);
        var head = http.send(request.method("HEAD", HttpRequest.BodyPublishers.noBody()).build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertEquals(status, head.statusCode(), "HEAD " + uri);
        assertEquals(0, head.body().length, "HEAD " + uri);
        return get;
    }
}
