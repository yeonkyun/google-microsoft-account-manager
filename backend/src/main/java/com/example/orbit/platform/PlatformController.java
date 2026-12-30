package com.example.orbit.platform;

import java.util.List;

import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/platforms")
class PlatformController {
    record Name(@NotBlank @Size(max = 80) String name) {
        Name {
            if (name != null) name = name.strip();
        }
    }
    record Platform(String id, String name) {}

    private final JdbcTemplate jdbc;
    private final Activity activity;

    PlatformController(JdbcTemplate jdbc, Activity activity) {
        this.jdbc = jdbc;
        this.activity = activity;
    }

    @GetMapping
    List<Platform> list() {
        return jdbc.query("SELECT id, name FROM platform ORDER BY created_at, id",
                (row, i) -> new Platform(row.getString("id"), row.getString("name")));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Platform create(@Valid @RequestBody Name input) {
        var id = jdbc.queryForObject("INSERT INTO platform (name) VALUES (?) RETURNING id", String.class, input.name());
        activity.record(id, id, "플랫폼", "등록");
        return new Platform(id, input.name());
    }

    @PatchMapping("/{id}")
    @Transactional
    Platform rename(@PathVariable String id, @Valid @RequestBody Name input) {
        if (jdbc.update("UPDATE platform SET name = ? WHERE id = ?", input.name(), id) == 0) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "PLATFORM_NOT_FOUND", "플랫폼을 찾을 수 없습니다.");
        }
        activity.record(id, id, "플랫폼", "수정");
        return new Platform(id, input.name());
    }

    @ExceptionHandler(DuplicateKeyException.class)
    ProblemDetail duplicate() {
        return new ApiProblem(HttpStatus.CONFLICT, "PLATFORM_DUPLICATE", "이미 등록한 플랫폼입니다.").body();
    }
}
