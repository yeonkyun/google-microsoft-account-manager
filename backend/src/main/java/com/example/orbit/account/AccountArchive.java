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
                    List<String> blockers, String groupId, List<Reference> subscriptions) {}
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
        return archived(platformId, null);
    }

    private List<Archived> archived(String platformId, Long accountId) {
        var accounts = new LinkedHashMap<String, Archived>();
        var today = registry.today();
        jdbc.query("""
                SELECT a.id, a.email, a.version, a.archived_at, s.id AS subscription_id,
                    f.id AS group_id, f.id IS NOT NULL AND (f.used > 0 OR f.extra IS DISTINCT FROM 0) AS held,
                    coalesce(history.trades, 0) + coalesce(costs.charges, 0) AS trades,
                    history.live, history.pending, costs.unconfirmed,
                    EXISTS (SELECT FROM roster WHERE subscription_id = s.id) AS team,
                    p.name || ' (' || p.currency || ')' AS label, s.ends_on IS NULL OR s.ends_on >= ? AS ongoing
                FROM managed_account a LEFT JOIN subscription s ON s.account_id = a.id
                LEFT JOIN plan p ON p.id = s.plan_id
                LEFT JOIN family_usage f ON f.owner_id = a.id
                LEFT JOIN (
                    SELECT t.family_id, count(DISTINCT t.bill_id) AS trades, bool_or(NOT t.canceled AND t.ends_on >= ?) AS live,
                        bool_or(p.pending) AS pending
                    FROM term t LEFT JOIN payment_balance p ON p.bill_id = t.bill_id
                    WHERE t.provider = ? GROUP BY t.family_id
                ) history ON history.family_id = f.id
                LEFT JOIN (
                    SELECT s.account_id, count(*) AS charges, bool_or(c.actual_won IS NULL) AS unconfirmed
                    FROM supplier_charge c JOIN subscription s ON s.id = c.subscription_id
                    WHERE c.provider = ? GROUP BY s.account_id
                ) costs ON costs.account_id = a.id
                WHERE a.provider = ? AND a.archived_at IS NOT NULL AND (?::bigint IS NULL OR a.id = ?)
                ORDER BY a.archived_at DESC, a.id, s.created_at, s.id
                """, row -> {
            var id = row.getString("id");
            if (!accounts.containsKey(id)) {
                var blockers = new ArrayList<String>();
                if (row.getBoolean("live")) blockers.add("남은 이용 기간");
                if (row.getBoolean("held")) blockers.add("반환할 자리");
                if (row.getBoolean("pending")) blockers.add("처리 중인 환불");
                if (row.getBoolean("unconfirmed")) blockers.add("청구 미확정");
                accounts.put(id, new Archived(id, row.getString("email"), row.getInt("version"),
                        row.getTimestamp("archived_at").toInstant(), row.getInt("trades"), blockers,
                        row.getString("group_id"), new ArrayList<>()));
            }
            var account = accounts.get(id);
            if (row.getString("subscription_id") != null) {
                account.subscriptions().add(new Reference(row.getString("subscription_id"), row.getString("label")));
                var blockers = account.blockers();
                if (row.getBoolean("ongoing") && !blockers.contains("이용 중인 구독")) blockers.addFirst("이용 중인 구독");
                if (row.getBoolean("team") && !blockers.contains("팀 구성원")) blockers.add("팀 구성원");
            }
        }, today, today, platformId, platformId, platformId, accountId, accountId);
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
        if (erase) {
            var current = archived(account.provider, id);
            if (current.isEmpty()) throw conflict();
            if (!current.getFirst().blockers().isEmpty()) {
                throw new ApiProblem(HttpStatus.CONFLICT, "ACTIVE", "남은 업무를 먼저 처리하세요.");
            }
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
