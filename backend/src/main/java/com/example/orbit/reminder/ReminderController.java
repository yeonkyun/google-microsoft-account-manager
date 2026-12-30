package com.example.orbit.reminder;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/reminders")
class ReminderController {
    record Input(@NotBlank String platformId, @NotBlank @Size(max = 64) String name,
                 Object days, Object active, Object version) {}
    record Rule(String id, String platformId, String kind, String name, int days, boolean active, int version) {}

    private static final RowMapper<Rule> RULE = (row, i) -> new Rule(row.getString("id"), row.getString("provider"),
            row.getString("kind"), row.getString("name"), row.getInt("days"), row.getBoolean("active"), row.getInt("version"));
    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;

    ReminderController(JdbcTemplate jdbc, AccountRegistry registry, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
    }

    @GetMapping
    List<Rule> list(@RequestParam String platformId) {
        return jdbc.query("""
                SELECT * FROM reminder WHERE provider = ?
                ORDER BY CASE kind WHEN 'buyer' THEN 1 WHEN 'billing' THEN 2 WHEN 'trial' THEN 3
                         WHEN 'benefit' THEN 4 ELSE 5 END, created_at, id
                """, RULE, platformId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Rule create(@Valid @RequestBody Input input) {
        return save(null, input);
    }

    @PatchMapping("/{id}")
    @Transactional
    Rule update(@PathVariable String id, @Valid @RequestBody Input input) {
        return save(id, input);
    }

    private Rule save(String id, Input input) {
        var provider = input.platformId();
        var name = input.name().strip();
        registry.lockPlatform(provider);
        if (!(input.active() instanceof Boolean) || !(input.days() instanceof Integer days) || days < 0 ||
                days > ChronoUnit.DAYS.between(registry.today(), LocalDate.of(9999, 12, 31)) ||
                (id != null && !(input.version() instanceof Integer)) || name.contains("\0") ||
                jdbc.queryForObject("SELECT EXISTS (SELECT FROM reminder WHERE provider = ? AND name = ? AND id IS DISTINCT FROM ?)",
                        Boolean.class, provider, name, id)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REMINDER", "다른 알림과 겹치지 않는 이름과 일수를 입력하세요.");
        }
        var rows = id == null
                ? jdbc.query("INSERT INTO reminder (provider, name, days, active) VALUES (?, ?, ?, ?) RETURNING *",
                        RULE, provider, name, days, input.active())
                : jdbc.query("""
                        UPDATE reminder SET name = ?, days = ?, active = ?, version = version + 1
                        WHERE provider = ? AND id = ? AND version = ? RETURNING *
                        """, RULE, name, days, input.active(), provider, id, input.version());
        if (rows.isEmpty()) throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "다른 화면에서 알림이 변경됐습니다.");
        var saved = rows.getFirst();
        activity.record(provider, saved.id(), "알림", id == null ? "등록" : "수정");
        return saved;
    }
}
