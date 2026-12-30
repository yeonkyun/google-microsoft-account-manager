package com.example.orbit.workspace;

import java.util.Objects;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/subscriptions/{id}/team")
class WorkspaceController {
    record Input(String id, Object version, String label, @Email @Size(max = 254) String email, String role,
                 String tierId, Object pending, Object remove) {}
    record Saved(int version) {}
    record Owner(boolean deleted, boolean archived, int version) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;

    WorkspaceController(JdbcTemplate jdbc, AccountRegistry registry, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
    }

    @PostMapping
    @Transactional
    Saved save(@PathVariable String id, @Valid @RequestBody Input input) {
        var providers = jdbc.queryForList("""
                SELECT provider FROM subscription WHERE id = ? AND workspace_name IS NOT NULL
                """, String.class, id);
        if (providers.isEmpty()) throw new ApiProblem(HttpStatus.NOT_FOUND, "NOT_FOUND", "워크스페이스를 찾을 수 없습니다.");
        var provider = providers.getFirst();
        registry.lockPlatform(provider);
        var owner = jdbc.queryForObject("""
                SELECT a.id IS NULL AS deleted, a.archived_at IS NOT NULL AS archived, s.version
                FROM subscription s LEFT JOIN managed_account a ON a.id = s.account_id WHERE s.id = ? FOR UPDATE OF s
                """, (row, i) -> new Owner(row.getBoolean("deleted"), row.getBoolean("archived"), row.getInt("version")), id);
        if (owner.deleted()) throw new ApiProblem(HttpStatus.CONFLICT, "DELETED", "삭제된 계정입니다.");
        if (!(input.version() instanceof Integer version) || input.remove() != null && !(input.remove() instanceof Boolean)) throw invalid();
        if (version != owner.version()) throw conflict();
        if (input.id() == null && owner.archived()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ARCHIVED", "보관 중인 계정에는 추가할 수 없습니다.");
        }
        if (Boolean.TRUE.equals(input.remove())) {
            if (jdbc.update("DELETE FROM roster WHERE subscription_id = ? AND id = ?", id, input.id()) == 0) throw conflict();
        } else {
            update(id, input);
        }
        jdbc.update("UPDATE subscription SET version = version + 1 WHERE id = ?", id);
        activity.record(provider, id, "팀 구성원", "명단 변경");
        return new Saved(version + 1);
    }

    private void update(String id, Input input) {
        var label = Objects.toString(input.label(), "").strip();
        var role = Objects.toString(input.role(), "").strip();
        var email = Objects.toString(input.email(), "").strip();
        var tier = input.tierId();
        if (label.isEmpty() || label.contains("\0") || role.isEmpty() || role.contains("\0")
                || email.lastIndexOf('.') <= email.indexOf('@') || !(input.pending() instanceof Boolean pending)
                || tier == null || tier.contains("\0")) throw invalid();
        if (jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM roster WHERE subscription_id = ? AND lower(email) = lower(?) AND id IS DISTINCT FROM ?)
                """, Boolean.class, id, email, input.id())) throw invalid();
        if (!tier.isEmpty() && !jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM tier t WHERE subscription_id = ? AND id = ?
                    AND quantity > (SELECT count(*) FROM roster r WHERE r.subscription_id = t.subscription_id
                        AND r.tier_id = t.id AND r.id IS DISTINCT FROM ?))
                """, Boolean.class, id, tier, input.id())) {
            throw new ApiProblem(HttpStatus.CONFLICT, "FULL", "선택한 등급에 남은 좌석이 없습니다.");
        }
        if (input.id() == null) {
            jdbc.update("""
                    INSERT INTO roster (subscription_id, label, email, role, tier_id, pending)
                    VALUES (?, ?, ?, ?, nullif(?, ''), ?)
                    """, id, label, email, role, tier, pending);
        } else if (jdbc.update("""
                UPDATE roster SET label = ?, email = ?, role = ?, tier_id = nullif(?, ''), pending = ?
                WHERE subscription_id = ? AND id = ?
                """, label, email, role, tier, pending, id, input.id()) == 0) throw conflict();
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_STAFF", "이름과 역할, 중복되지 않은 이메일을 확인하세요.");
    }

    private static ApiProblem conflict() {
        return new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "워크스페이스가 변경되었습니다. 다시 확인하세요.");
    }
}
