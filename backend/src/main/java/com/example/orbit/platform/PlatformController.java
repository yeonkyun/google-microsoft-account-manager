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
    record Input(@NotBlank @Size(max = 80) String name, String icon) {
        Input {
            if (name != null) name = name.strip();
        }
    }
    record Platform(String id, String name, String icon) {}

    private final JdbcTemplate jdbc;
    private final Activity activity;

    PlatformController(JdbcTemplate jdbc, Activity activity) {
        this.jdbc = jdbc;
        this.activity = activity;
    }

    @GetMapping
    List<Platform> list() {
        return jdbc.query("SELECT id, name, icon FROM platform ORDER BY created_at, id",
                (row, i) -> new Platform(row.getString("id"), row.getString("name"), row.getString("icon")));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Platform create(@Valid @RequestBody Input input) {
        var icon = PlatformIcon.read(input.icon());
        var id = jdbc.queryForObject("INSERT INTO platform (name, icon) VALUES (?, ?) RETURNING id",
                String.class, input.name(), icon);
        activity.record(id, id, "플랫폼", "등록");
        return new Platform(id, input.name(), icon);
    }

    @PatchMapping("/{id}")
    @Transactional
    Platform update(@PathVariable String id, @Valid @RequestBody Input input) {
        // 이름만 보내면 기존 아이콘을 유지하고 빈 문자열을 보내면 제거한다.
        var saved = jdbc.query("""
                UPDATE platform SET name = ?, icon = CASE WHEN ? THEN ? ELSE icon END
                WHERE id = ? RETURNING icon
                """, (row, i) -> new Platform(id, input.name(), row.getString("icon")),
                input.name(), input.icon() != null, PlatformIcon.read(input.icon()), id).stream().findFirst()
                .orElseThrow(() -> new ApiProblem(HttpStatus.NOT_FOUND, "PLATFORM_NOT_FOUND", "플랫폼을 찾을 수 없습니다."));
        activity.record(id, id, "플랫폼", "수정");
        return saved;
    }

    record Message(String template, int version) {}
    record MessageInput(Object template, Object version) {}

    @GetMapping("/{id}/renewal-message")
    Message renewalMessage(@PathVariable String id) {
        return jdbc.query("SELECT renewal_message, renewal_message_version FROM platform WHERE id = ?",
                (row, i) -> new Message(row.getString(1), row.getInt(2)), id).stream().findFirst()
                .orElseThrow(() -> new ApiProblem(HttpStatus.NOT_FOUND, "PLATFORM_NOT_FOUND", "플랫폼을 찾을 수 없습니다."));
    }

    @PatchMapping("/{id}/renewal-message")
    @Transactional
    Message saveRenewalMessage(@PathVariable String id, @RequestBody MessageInput input) {
        if (!(input.version() instanceof Integer version) || version < 0 ||
                !(input.template() instanceof String text) || text.isBlank() || text.length() > 2000 || text.contains("\0") ||
                text.replaceAll("\\{\\$(구매자님?|구독이름|구독명|만료일자?|기간|연장기간|연장시작일|연장일자?|연장금액|금액|합계|총금액)}", "").contains("{$")) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_TEMPLATE", "안내문 내용과 변수를 확인하세요.");
        }
        if (jdbc.update("""
                UPDATE platform SET renewal_message = ?, renewal_message_version = renewal_message_version + 1
                WHERE id = ? AND renewal_message_version = ?
                """, text, id, version) == 0) {
            throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "다른 화면에서 안내문이 변경됐습니다.");
        }
        activity.record(id, id, "연장 안내문", "수정");
        return new Message(text, version + 1);
    }

    @ExceptionHandler(DuplicateKeyException.class)
    ProblemDetail duplicate() {
        return new ApiProblem(HttpStatus.CONFLICT, "PLATFORM_DUPLICATE", "이미 등록한 플랫폼입니다.").body();
    }
}
