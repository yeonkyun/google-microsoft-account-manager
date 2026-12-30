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
import com.example.orbit.billing.Adjustments;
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
public class Members {
    record Input(String id, Object version, @NotBlank @Size(max = 80) String label,
                 @NotNull @Email @Size(max = 254) String email, @NotBlank String status, Object returned,
                 Map<String, String> access, String sentOn, String reason, String confirmation, Object sent, String confirmedAddress) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Event(Instant time, String status, String email, String previous, String reason, String confirmation, String sentOn) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Member(String id, long slot, String label, String email, String status, List<Event> events,
                         Map<String, String> access, String buyerId) {}
    record Owner(boolean deleted, boolean archived, int version, long capacity, Long extra) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;
    private final Adjustments adjustments;

    Members(JdbcTemplate jdbc, AccountRegistry registry, Activity activity, Adjustments adjustments) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
        this.adjustments = adjustments;
    }

    public Map<String, List<Member>> load(String provider, String family, String id) {
        var groups = new HashMap<String, List<Member>>();
        var members = new HashMap<String, Member>();
        jdbc.query("""
                SELECT a.* FROM assignment a JOIN family f ON f.id = a.family_id
                WHERE f.provider = ? AND (?::text IS NULL OR f.id = ?) AND (?::text IS NULL OR a.id = ?)
                ORDER BY a.created_at, a.id
                """, row -> {
            var member = new Member(row.getString("id"), row.getLong("seat_no"), row.getString("label"),
                    row.getString("email"), row.getString("status"), new ArrayList<>(), new HashMap<>(), row.getString("buyer_id"));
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
            record Recipient(String email, String buyer) {}
            var current = jdbc.query("""
                    SELECT email, buyer_id FROM assignment WHERE id = ? AND family_id = ? AND released_at IS NULL
                    """, (row, i) -> new Recipient(row.getString("email"), row.getString("buyer_id")), id, family);
            if (current.isEmpty()) throw conflict();
            var before = current.getFirst().email();
            var buyer = current.getFirst().buyer();
            if (buyer != null) {
                if (release && jdbc.queryForObject("""
                        SELECT EXISTS (SELECT FROM term WHERE assignment_id = ? AND NOT canceled AND ends_on >= ?)
                        """, Boolean.class, id, registry.today())) {
                    throw new ApiProblem(HttpStatus.CONFLICT, "LIVE_TERM", "남은 이용 기간이 있습니다. 이 자리의 구독을 모두 확인하세요.");
                }
                if (sent != null && (!Boolean.TRUE.equals(input.sent()) || input.sentOn() == null || input.sentOn().isBlank())) {
                    throw new ApiProblem(HttpStatus.BAD_REQUEST, "CONFIRM_SENT", "직접 초대를 발송한 날짜와 주소를 확인하세요.");
                }
                if (!before.equalsIgnoreCase(email) && !email.equalsIgnoreCase(input.confirmedAddress())
                        && knownAddress(provider, email, buyer)) {
                    throw new ApiProblem(HttpStatus.CONFLICT, "CHECK_BUYER", "이 주소의 기존 초대 기록을 먼저 대조하세요.");
                }
            }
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
            long slot = availableSeat(family, owner.capacity(), owner.extra());
            if (slot == 0) throw new ApiProblem(HttpStatus.CONFLICT, "FULL", "남은 자리와 외부 점유 수를 확인하세요.");
            id = insert(family, slot, label, email, status, null, null);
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
        var member = load(provider, family, id).get(family).getFirst();
        if (sent != null && member.buyerId() != null && member.events().stream().filter(e -> e.sentOn() != null).count() == 1) {
            adjustments.firstSend(member.buyerId(), id, sent);
        }
        return member;
    }

    public boolean knownAddress(String provider, String email, String exceptBuyer) {
        return !email.isEmpty() && jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT FROM assignment a JOIN family f ON f.id = a.family_id
                    LEFT JOIN invitation i ON i.assignment_id = a.id
                    WHERE f.provider = ? AND (?::text IS NULL OR a.buyer_id IS DISTINCT FROM ?)
                    AND lower(?) IN (lower(a.email), lower(i.email), lower(i.previous))
                )
                """, Boolean.class, provider, exceptBuyer, exceptBuyer, email);
    }

    public long candidate(String provider, String family, int version, String email,
                          String buyer, String member, boolean newSeat, List<String> subscriptions) {
        record Vacancy(boolean allowed, long capacity, Long extra) {}
        var rows = jdbc.query("""
                SELECT f.capacity, f.extra, f.version = ? AND a.archived_at IS NULL
                    AND a.allow_new AND a.account_status = 'active' AS allowed
                FROM family f LEFT JOIN managed_account a ON a.id = f.owner_id
                WHERE f.id = ? AND f.provider = ?
                """, (row, i) -> new Vacancy(row.getBoolean("allowed"), row.getLong("capacity"),
                row.getObject("extra", Long.class)), version, family, provider);
        if (rows.isEmpty()) throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "관리 계정과 그룹을 확인하세요.");
        var owner = rows.getFirst();
        if (!owner.allowed() || owner.extra() == null) return 0;
        if (member != null) {
            if (newSeat || buyer == null) return 0;
            var seats = jdbc.queryForList("""
                    SELECT seat_no FROM assignment a
                    WHERE id = ? AND family_id = ? AND buyer_id = ? AND email = ? AND released_at IS NULL
                    AND NOT EXISTS (SELECT FROM term WHERE assignment_id = a.id AND NOT canceled AND subscription_id = ANY(?))
                    """, Long.class, member, family, buyer, email, new SqlArrayValue("text", subscriptions.toArray()));
            return seats.isEmpty() ? 0 : seats.getFirst();
        }
        if (jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM assignment WHERE released_at IS NULL
                    AND ((family_id = ? AND email <> '' AND lower(email) = lower(?)) OR (buyer_id = ? AND NOT ?)))
                """, Boolean.class, family, email, buyer, newSeat)) return 0;
        return availableSeat(family, owner.capacity(), owner.extra());
    }

    public String assign(String provider, String family, long slot, String buyer, String label, String email) {
        var id = insert(family, slot, label, email, "ready", buyer, provider);
        jdbc.update("INSERT INTO invitation (assignment_id, status, email) VALUES (?, 'ready', ?)", id, email);
        jdbc.update("UPDATE family SET version = version + 1 WHERE id = ?", family);
        return id;
    }

    private String insert(String family, long slot, String label, String email, String status, String buyer, String provider) {
        jdbc.update("INSERT INTO seat (family_id, seat_no) VALUES (?, ?) ON CONFLICT DO NOTHING", family, slot);
        return jdbc.queryForObject("""
                INSERT INTO assignment (family_id, seat_no, label, email, status, buyer_id, buyer_provider)
                VALUES (?, ?, left(?, 80), ?, ?, ?, ?) RETURNING id
                """, String.class, family, slot, label, email, status, buyer, provider);
    }

    private long availableSeat(String family, long capacity, Long extra) {
        var used = jdbc.queryForList("""
                SELECT seat_no FROM assignment WHERE family_id = ? AND released_at IS NULL ORDER BY seat_no
                """, Long.class, family);
        if (extra == null || used.size() + extra >= capacity) return 0;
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
