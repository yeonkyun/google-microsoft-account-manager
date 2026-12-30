package com.example.orbit.account;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.InstantSource;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;

import com.example.orbit.activity.Activity;
import com.example.orbit.operator.Confirmation;
import com.example.orbit.shared.ApiProblem;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class AccountArchive {
    record Reference(String id, String name) {}
    record Archived(String id, String email, int version, Instant archivedAt, int trades,
                    List<String> blockers, List<Reference> subscriptions) {}
    record Change(Number version) {}
    record Saved(String id) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;
    private final Confirmation confirmation;
    private final InstantSource time;

    AccountArchive(JdbcTemplate jdbc, AccountRegistry registry, Activity activity, Confirmation confirmation, InstantSource time) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
        this.confirmation = confirmation;
        this.time = time;
    }

    @GetMapping("/archive")
    List<Archived> list(@RequestParam String platformId) {
        var accounts = new LinkedHashMap<String, Archived>();
        jdbc.query("""
                SELECT a.id, a.email, a.version, a.archived_at, s.id AS subscription_id,
                    p.name || ' (' || p.currency || ')' AS label, s.ends_on IS NULL OR s.ends_on >= ? AS ongoing
                FROM managed_account a LEFT JOIN subscription s ON s.account_id = a.id
                LEFT JOIN plan p ON p.id = s.plan_id
                WHERE a.provider = ? AND a.archived_at IS NOT NULL ORDER BY a.archived_at DESC, a.id, s.created_at, s.id
                """, row -> {
            var id = row.getString("id");
            if (!accounts.containsKey(id)) {
                accounts.put(id, new Archived(id, row.getString("email"), row.getInt("version"),
                        row.getTimestamp("archived_at").toInstant(), 0, new ArrayList<>(), new ArrayList<>()));
            }
            var account = accounts.get(id);
            if (row.getString("subscription_id") != null) {
                account.subscriptions().add(new Reference(row.getString("subscription_id"), row.getString("label")));
                if (row.getBoolean("ongoing") && account.blockers().isEmpty()) account.blockers().add("이용 중인 구독");
            }
        }, registry.today(), platformId);
        return List.copyOf(accounts.values());
    }

    @PostMapping("/accounts/{id}/{action:archive|restore|erase}")
    @Transactional
    Saved change(@PathVariable long id, @PathVariable String action, @RequestBody Change input) {
        int version = AccountInput.version(input.version());
        var account = registry.find(id);
        registry.lockPlatform(account.provider);
        boolean archive = action.equals("archive");
        boolean erase = action.equals("erase");
        if (!archive && account.archivedAt == null) {
            if (erase) confirmation.discard();
            throw new ApiProblem(HttpStatus.CONFLICT, "NOT_ARCHIVED", "보관 중인 계정만 처리할 수 있습니다.");
        }
        if (erase) confirmation.consume("erase", Long.toString(id));
        if (account.version != version || archive && account.archivedAt != null) throw conflict();
        if (erase && jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM subscription WHERE account_id = ? AND (ends_on IS NULL OR ends_on >= ?))
                """, Boolean.class, id, registry.today())) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ACTIVE", "남은 업무를 먼저 처리하세요.");
        }

        jdbc.update("""
                UPDATE profile SET version = version + 1
                WHERE id IN (SELECT profile_id FROM profile_member WHERE account_id = ?)
                """, id);
        int changed = erase
                ? jdbc.update("DELETE FROM managed_account WHERE id = ? AND version = ?", id, version)
                : jdbc.update("""
                        UPDATE managed_account SET archived_at = ?, version = version + 1, updated_at = now()
                        WHERE id = ? AND version = ?
                        """, archive ? Timestamp.from(time.instant()) : null, id, version);
        if (changed == 0) throw conflict();
        activity.account(account.provider, id, "관리 계정", erase ? "삭제" : archive ? "보관" : "복원");
        return new Saved(Long.toString(id));
    }

    private ApiProblem conflict() {
        return new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "계정 정보가 바뀌었습니다. 다시 확인하세요.");
    }
}
