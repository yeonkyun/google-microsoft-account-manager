package com.example.orbit.activity;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.InstantSource;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class Activity {
    record Event(String id, String platformId, Instant time, String actor, String target, String item, String action) {}

    private final JdbcTemplate jdbc;
    private final InstantSource time;

    Activity(JdbcTemplate jdbc, InstantSource time) {
        this.jdbc = jdbc;
        this.time = time;
    }

    public void account(String provider, long accountId, String item, String action) {
        save(provider, accountId, null, item, action);
    }

    public long record(String provider, String target, String item, String action) {
        return save(provider, null, target, item, action);
    }

    private long save(String provider, Long accountId, String target, String item, String action) {
        var operator = SecurityContextHolder.getContext().getAuthentication().getName();
        return jdbc.queryForObject("""
                INSERT INTO account_event (operator_id, provider, account_id, target, item, action, occurred_at)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, Long.parseLong(operator), provider, accountId, target, item, action, Timestamp.from(time.instant()));
    }

    @GetMapping("/api/v1/activity")
    List<Event> events(@RequestParam String platformId) {
        return jdbc.query("""
                SELECT id, occurred_at, coalesce(account_id::text, target) AS target, item, action
                FROM account_event WHERE provider = ? ORDER BY occurred_at DESC, id DESC
                """, (row, i) -> new Event(row.getString("id"), platformId, row.getTimestamp("occurred_at").toInstant(),
                "운영자", row.getString("target"), row.getString("item"), row.getString("action")), platformId);
    }
}
