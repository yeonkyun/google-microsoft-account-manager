package com.example.orbit.account;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;

import com.example.orbit.account.AccountRegistry.PlanLabel;
import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/profiles")
class ProfileController {
    record Input(@NotBlank String platformId, @NotNull @Pattern(regexp = "local|server") String kind,
                 @NotNull @Size(max = 80) String name) {}
    record Order(Number version, @NotNull List<@NotBlank String> ids) {}
    record Member(String id, String email, String accountStatus, int slot, List<PlanLabel> plans) {}
    record Profile(String id, String platformId, String name, String kind, int version, List<Member> members) {}
    record Saved(String id) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;

    ProfileController(JdbcTemplate jdbc, AccountRegistry registry, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
    }

    @GetMapping
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    List<Profile> list(@RequestParam String platformId) {
        var profiles = new LinkedHashMap<String, Profile>();
        var plans = new HashMap<Long, List<PlanLabel>>();
        jdbc.query("""
                SELECT p.id, p.name, p.kind, p.version, m.account_id, m.email, m.account_status, m.slot
                FROM profile p LEFT JOIN profile_position m ON m.profile_id = p.id AND m.archived_at IS NULL
                WHERE p.provider = ? ORDER BY p.created_at, p.id, m.slot
                """, row -> {
            var id = row.getString("id");
            if (!profiles.containsKey(id)) {
                profiles.put(id, new Profile(id, platformId, row.getString("name"), row.getString("kind"),
                        row.getInt("version"), new ArrayList<>()));
            }
            if (row.getString("account_id") != null) {
                profiles.get(id).members().add(new Member(row.getString("account_id"), row.getString("email"),
                        row.getString("account_status"), row.getInt("slot"),
                        plans.computeIfAbsent(row.getLong("account_id"), key -> new ArrayList<>())));
            }
        }, platformId);
        registry.loadPlans(plans);
        return List.copyOf(profiles.values());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Profile create(@Valid @RequestBody Input input) {
        var name = input.name().strip();
        registry.lockPlatform(input.platformId());
        var ids = jdbc.queryForList("""
                INSERT INTO profile (provider, name, kind) SELECT ?, ?, ? WHERE ? <> ''
                ON CONFLICT (provider, kind, name) DO NOTHING RETURNING id
                """, String.class, input.platformId(), name, input.kind(), name);
        if (ids.isEmpty()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "INVALID_PROFILE", "같은 구분에서 사용하지 않은 이름을 입력하세요.");
        }
        var id = ids.getFirst();
        activity.record(input.platformId(), id, "프로필", "등록");
        return new Profile(id, input.platformId(), name, input.kind(), 0, List.of());
    }

    @PutMapping("/{id}")
    @Transactional
    Saved assign(@PathVariable String id, @Valid @RequestBody Order input) {
        var version = AccountInput.version(input.version());
        var providers = jdbc.queryForList("SELECT provider FROM profile WHERE id = ?", String.class, id);
        if (providers.isEmpty()) throw conflict();
        var provider = providers.getFirst();
        registry.lockPlatform(provider);
        if (jdbc.update("UPDATE profile SET version = version + 1 WHERE id = ? AND version = ?", id, version) == 0) {
            throw conflict();
        }
        var ids = new ArrayList<>(input.ids());
        if (new HashSet<>(ids).size() != ids.size()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "DUPLICATE", "같은 계정이 두 번 포함됐습니다.");
        }
        int active = jdbc.queryForObject("""
                SELECT count(*) FROM managed_account
                WHERE provider = ? AND archived_at IS NULL AND id::text = ANY(?)
                """, Integer.class, provider, new SqlArrayValue("text", ids.toArray()));
        if (active != ids.size()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ACCOUNT_MISSING", "보관되었거나 사용할 수 없는 계정입니다.");
        }
        // 화면에서 빠진 보관 계정은 복원을 위해 기존 위치에 둔다.
        jdbc.query("""
                SELECT m.account_id, m.position FROM profile_member m JOIN managed_account a ON a.id = m.account_id
                WHERE m.profile_id = ? AND a.archived_at IS NOT NULL ORDER BY m.position
                """, row -> {
            ids.add(Math.min(row.getInt("position") - 1, ids.size()), row.getString("account_id"));
        }, id);
        jdbc.update("DELETE FROM profile_member WHERE profile_id = ?", id);
        jdbc.update("""
                INSERT INTO profile_member (profile_id, provider, account_id, position)
                SELECT ?, ?, account_id, position FROM unnest(?) WITH ORDINALITY AS members(account_id, position)
                """, id, provider, new SqlArrayValue("bigint", ids.toArray()));
        activity.record(provider, id, "프로필", "배치");
        return new Saved(id);
    }

    private ApiProblem conflict() {
        return new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "배치가 바뀌었습니다. 최신 순서를 확인하세요.");
    }
}
