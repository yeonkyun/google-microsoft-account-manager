package com.example.orbit;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class BootstrapTest {
    @Test
    void refusesAnUnisolatedDatabase() {
        assertThrows(IllegalStateException.class, () -> TestDatabase.url(null));
        assertThrows(IllegalStateException.class, () -> TestDatabase.url("9999/other"));
    }

    @Test
    void emptyDatabaseHasDefaultPlatforms() throws Exception {
        try (var app = TestDatabase.start()) {
            var jdbc = app.getBean(JdbcTemplate.class);
            var port = app.getEnvironment().getRequiredProperty("local.server.port");
            var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/platforms")).GET().build();
            try (var http = HttpClient.newHttpClient()) {
                assertEquals(401, http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode());
            }
            assertEquals(List.of("google", "microsoft"), jdbc.queryForList("SELECT id FROM platform ORDER BY id", String.class));
            assertThrows(DuplicateKeyException.class, () ->
                    jdbc.update("INSERT INTO platform (id, name) VALUES ('other', ' gOoGle ')"));
        }
        try (var app = TestDatabase.start()) {
            var jdbc = app.getBean(JdbcTemplate.class);
            assertEquals(List.of("Google", "Microsoft"), jdbc.queryForList("SELECT name FROM platform ORDER BY id", String.class));
        }
    }
}
