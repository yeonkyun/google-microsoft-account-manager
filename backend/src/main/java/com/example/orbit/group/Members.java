package com.example.orbit.group;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/groups/{family}/members")
class Members {
    record Input(String id, Object version, @NotBlank @Size(max = 80) String label,
                 @NotNull @Email @Size(max = 254) String email, @NotBlank String status, Object returned,
                 Map<String, String> access, String sentOn, String reason, String confirmation) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Event(Instant time, String status, String email, String previous, String reason, String confirmation, String sentOn) {}
    record Member(String id, long slot, String label, String email, String status, List<Event> events, Map<String, String> access) {}
    record Owner(boolean deleted, boolean archived, int version, long capacity, Long extra) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;

    Members(JdbcTemplate jdbc, AccountRegistry registry, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
    }

    Map<String, List<Member>> load(String provider, String family, String id) {
        var groups = new HashMap<String, List<Member>>();
        var members = new HashMap<String, Member>();
        jdbc.query("""
                SELECT a.* FROM assignment a JOIN family f ON f.id = a.family_id
                WHERE f.provider = ? AND (?::text IS NULL OR f.id = ?) AND (?::text IS NULL OR a.id = ?)
                ORDER BY a.created_at, a.id
                """, row -> {
            var member = new Member(row.getString("id"), row.getLong("seat_no"), row.getString("label"),
                    row.getString("email"), row.getString("status"), new ArrayList<>(), new HashMap<>());
            members.put(member.id(), member);
            groups.computeIfAbsent(row.getString("family_id"), key -> new ArrayList<>()).add(member);
        }, provider, family, family, id, id);
        if (members.isEmpty()) return groups;
        jdbc.query("SELECT * FROM invitation WHERE assignment_id = ANY(?) ORDER BY id", row -> {
            members.get(row.getString("assignment_id")).events().add(new Event(
                    row.getTimestamp("occurred_at").toInstant(), row.getString("status"), row.getString("email"),
                    row.getString("previous"), row.getString("reason"), row.getString("confirmation"), row.getString("sent_on")));
        }, new SqlArrayValue("text", members.keySet().toArray()));
        jdbc.query("""
                SELECT DISTINCT ON (assignment_id, subscription_id) assignment_id, subscription_id, state
                FROM member_access WHERE assignment_id = ANY(?) ORDER BY assignment_id, subscription_id, invitation_id DESC
                """, row -> {
            members.get(row.getString("assignment_id")).access().put(row.getString("subscription_id"), row.getString("state"));
        }, new SqlArrayValue("text", members.keySet().toArray()));
        return groups;
    }

    @PostMapping
    @Transactional
    Member save(@PathVariable String family, @Valid @RequestBody Input input) {
        var providers = jdbc.queryForList("SELECT provider FROM family WHERE id = ?", String.class, family);
        if (providers.isEmpty()) throw new ApiProblem(HttpStatus.NOT_FOUND, "NOT_FOUND", "그룹을 찾을 수 없습니다.");
        var provider = providers.getFirst();
        registry.lockPlatform(provider);
        var owner = jdbc.queryForObject("""
                SELECT a.id IS NULL AS deleted, a.archived_at IS NOT NULL AS archived, f.version, f.capacity, f.extra
                FROM family f LEFT JOIN managed_account a ON a.id = f.owner_id WHERE f.id = ?
                """, (row, i) -> new Owner(row.getBoolean("deleted"), row.getBoolean("archived"),
                row.getInt("version"), row.getLong("capacity"), row.getObject("extra", Long.class)), family);
        if (owner.deleted()) throw new ApiProblem(HttpStatus.CONFLICT, "DELETED", "삭제된 계정입니다.");
        if (!(input.version() instanceof Integer version)) throw invalid();
        if (owner.version() != version) throw conflict();
        var id = input.id();
        var label = input.label().strip();
        var email = input.email().strip();
        var status = input.status();
        boolean release = status.equals("released");
        if (!List.of("ready", "sent", "joined", "expired", "failed", "released").contains(status)
                || label.contains("\0") || (email.isEmpty() ? !release && !status.equals("ready")
                        : email.lastIndexOf('.') <= email.indexOf('@'))) throw invalid();
        if (release && (id == null || !Boolean.TRUE.equals(input.returned()))) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "CONFIRM_RETURN", "실제 자리가 비었는지 확인하세요.");
        }
        var sent = status.equals("sent") ? sentOn(input.sentOn()) : null;
        String previous = null;
        if (id != null) {
            var current = jdbc.queryForList("""
                    SELECT email FROM assignment WHERE id = ? AND family_id = ? AND released_at IS NULL
                    """, String.class, id, family);
            if (current.isEmpty()) throw conflict();
            var before = current.getFirst();
            if (!before.isEmpty() && !before.equals(email)) {
                if (email.isEmpty() || input.reason() == null || input.reason().isBlank() || input.reason().contains("\0")
                        || input.confirmation() == null || input.confirmation().isBlank() || input.confirmation().contains("\0")) {
                    throw new ApiProblem(HttpStatus.BAD_REQUEST, "CONFIRM_CHANGE", "주소 변경 사유와 확인 내용을 입력하세요.");
                }
                previous = before;
            }
        }
        if (!email.isEmpty() && jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM assignment WHERE family_id = ? AND released_at IS NULL
                    AND lower(email) = lower(?) AND id IS DISTINCT FROM ?)
                """, Boolean.class, family, email, id)) {
            throw new ApiProblem(HttpStatus.CONFLICT, "DUPLICATE", "같은 이메일이 이 그룹의 자리를 사용 중입니다.");
        }
        var access = input.access() == null ? Map.<String, String>of() : input.access();
        if (!access.isEmpty()) {
            int allowed = jdbc.queryForObject("""
                    SELECT count(*) FROM sharing h JOIN subscription s ON s.id = h.subscription_id
                    JOIN plan p ON p.id = s.plan_id
                    WHERE h.family_id = ? AND h.active AND p.sharing_mode = 'member' AND s.id = ANY(?)
                    """, Integer.class, family, new SqlArrayValue("text", access.keySet().toArray()));
            if (allowed != access.size() || access.values().stream().anyMatch(
                    value -> value == null || !List.of("active", "unknown", "off").contains(value))) throw invalid();
        }
        if (id == null) {
            if (owner.archived()) throw new ApiProblem(HttpStatus.CONFLICT, "ARCHIVED", "보관 중인 계정에는 추가할 수 없습니다.");
            long slot = availableSeat(family, owner);
            jdbc.update("INSERT INTO seat (family_id, seat_no) VALUES (?, ?) ON CONFLICT DO NOTHING", family, slot);
            id = jdbc.queryForObject("""
                    INSERT INTO assignment (family_id, seat_no, label, email, status) VALUES (?, ?, ?, ?, ?) RETURNING id
                    """, String.class, family, slot, label, email, status);
        } else {
            jdbc.update("""
                    UPDATE assignment SET label = ?, email = ?, status = ?, released_at = CASE WHEN ? THEN now() END WHERE id = ?
                    """, label, email, status, release, id);
        }
        var event = jdbc.queryForObject("""
                INSERT INTO invitation (assignment_id, status, email, previous, reason, confirmation, sent_on)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, id, status, email, previous, previous == null ? null : input.reason().strip(),
                previous == null ? null : input.confirmation().strip(), sent);
        if (!access.isEmpty()) {
            var batch = new ArrayList<Object[]>();
            for (var e : access.entrySet()) batch.add(new Object[]{event, id, family, e.getKey(), e.getValue()});
            jdbc.batchUpdate("""
                    INSERT INTO member_access (invitation_id, assignment_id, family_id, subscription_id, state)
                    VALUES (?, ?, ?, ?, ?)
                    """, batch);
        }
        jdbc.update("UPDATE family SET version = version + 1 WHERE id = ?", family);
        activity.record(provider, id, "초대 상태", release ? "자리 반환" : "기록");
        return load(provider, family, id).get(family).getFirst();
    }

    private long availableSeat(String family, Owner owner) {
        var used = jdbc.queryForList("""
                SELECT seat_no FROM assignment WHERE family_id = ? AND released_at IS NULL ORDER BY seat_no
                """, Long.class, family);
        if (owner.extra() == null || used.size() + owner.extra() >= owner.capacity()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "FULL", "남은 자리와 외부 점유 수를 확인하세요.");
        }
        long slot = 1;
        for (var number : used) {
            if (slot != number) break;
            slot++;
        }
        return slot;
    }

    private LocalDate sentOn(String value) {
        var today = registry.today();
        if (value == null || value.isEmpty()) return today;
        try {
            var date = LocalDate.parse(value);
            if (value.length() == 10 && date.getYear() > 0 && !date.isAfter(today)) return date;
        } catch (DateTimeParseException ignored) {
            // 아래에서 범위 오류와 같은 안내를 준다.
        }
        throw new ApiProblem(HttpStatus.BAD_REQUEST, "CONFIRM_SENT", "직접 초대를 발송한 날짜와 주소를 확인하세요.");
    }

    private static ApiProblem conflict() {
        return new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "명단이 바뀌었습니다. 다시 확인하세요.");
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_MEMBER", "표시 이름과 초대 이메일, 공유 상태를 확인하세요.");
    }
}
