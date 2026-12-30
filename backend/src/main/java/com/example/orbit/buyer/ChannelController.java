package com.example.orbit.buyer;

import java.util.List;

import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/channels")
class ChannelController {
    record Channel(String id, String name, String label, String kind, int version) {}
    record Input(@NotBlank @Size(max = 48) String name, @NotBlank @Size(max = 48) String label,
                 @NotBlank String kind, Object version) {}

    private final JdbcTemplate jdbc;

    ChannelController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    List<Channel> list() {
        return jdbc.query("SELECT * FROM channel ORDER BY position", (row, i) -> new Channel(
                row.getString("id"), row.getString("name"), row.getString("label"),
                row.getString("kind"), row.getInt("version")));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Channel create(@RequestBody @Valid Input input) {
        return save(null, input);
    }

    @PatchMapping("/{id}")
    @Transactional
    Channel edit(@PathVariable String id, @RequestBody @Valid Input input) {
        return save(id, input);
    }

    private Channel save(String id, Input input) {
        var name = input.name().strip();
        var label = input.label().strip();
        var kind = input.kind();
        if (name.contains("\0") || label.contains("\0") || !List.of("text", "tel", "email").contains(kind)
                || id != null && !(input.version() instanceof Integer)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_CHANNEL", "채널 이름, 입력 항목과 형식을 확인하세요.");
        }
        try {
            if (id == null) {
                var saved = jdbc.queryForObject("INSERT INTO channel (name, label, kind) VALUES (?, ?, ?) RETURNING id",
                        String.class, name, label, kind);
                return new Channel(saved, name, label, kind, 0);
            }
            if (jdbc.update("""
                    UPDATE channel SET name = ?, label = ?, kind = ?, version = version + 1 WHERE id = ? AND version = ?
                    """, name, label, kind, id, input.version()) == 0) {
                throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "채널 정보가 변경되었습니다. 다시 확인하세요.");
            }
            return new Channel(id, name, label, kind, (int) input.version() + 1);
        } catch (DuplicateKeyException error) {
            throw new ApiProblem(HttpStatus.CONFLICT, "DUPLICATE", "이미 같은 이름의 채널이 있습니다.");
        }
    }
}
