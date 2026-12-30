package com.example.orbit.account;

import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static com.example.orbit.account.AccountInput.STATUSES;
import static com.example.orbit.account.AccountInput.invalid;

@Service
@Transactional
public class AccountRegistry {
    private final ManagedAccounts accounts;
    private final JdbcTemplate jdbc;
    private final Activity activity;
    private final InstantSource time;

    AccountRegistry(ManagedAccounts accounts, JdbcTemplate jdbc, Activity activity, InstantSource time) {
        this.accounts = accounts;
        this.jdbc = jdbc;
        this.activity = activity;
        this.time = time;
    }

    ManagedAccount create(AccountInput input) {
        if (input.platformId() == null) throw invalid("platformId");
        if (input.supplied().contains("version")) throw invalid("version");
        var account = new ManagedAccount();
        account.provider = input.platformId();
        return save(account, input);
    }

    ManagedAccount update(long id, AccountInput input) {
        AccountInput.version(input.version());
        if (input.supplied().contains("platformId")) throw invalid("platformId");
        var account = find(id);
        if (account.archivedAt != null) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ARCHIVED", "보관함에서 복원한 뒤 수정하세요.");
        }
        if (!account.version.equals(input.version())) throw conflict();
        return save(account, input);
    }

    public LocalDate today() {
        return LocalDate.ofInstant(time.instant(), ZoneId.of("Asia/Seoul"));
    }

    public void lockPlatform(String provider) {
        if (jdbc.queryForList("SELECT id FROM platform WHERE id = ? FOR NO KEY UPDATE", String.class, provider).isEmpty()) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "PLATFORM_NOT_FOUND", "플랫폼을 찾을 수 없습니다.");
        }
    }

    List<String> registeredEmails(String provider) {
        return jdbc.queryForList("SELECT email FROM managed_account WHERE provider = ?", String.class, provider);
    }

    void importRows(String provider, List<AccountInput> rows) {
        var ids = jdbc.queryForList("""
                INSERT INTO account_ref (provider) SELECT ? FROM generate_series(1, ?) RETURNING id
                """, Long.class, provider, rows.size());
        var imported = new ArrayList<ManagedAccount>();
        var now = time.instant();
        for (int i = 0; i < rows.size(); i++) {
            var account = new ManagedAccount();
            account.id = ids.get(i);
            account.provider = provider;
            account.updatedAt = now;
            rows.get(i).apply(account, now);
            imported.add(account);
        }
        accounts.saveAll(imported);
        activity.record(provider, rows.size() + "개", "관리 계정", "가져오기");
    }

    private boolean registered(String provider, String email, Long exceptId) {
        return jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM managed_account
                    WHERE provider = ? AND lower(btrim(email)) = lower(?) AND id IS DISTINCT FROM ?)
                """, Boolean.class, provider, email, exceptId);
    }

    private ManagedAccount save(ManagedAccount account, AccountInput input) {
        input.apply(account, time.instant());
        boolean creating = account.id == null;
        if (creating || input.email() != null || input.checkedProfileId() != null) lockPlatform(account.provider);
        if (input.checkedProfileId() != null) {
            boolean member = jdbc.queryForObject("""
                    SELECT EXISTS (SELECT FROM profile_member WHERE profile_id = ? AND account_id = ?)
                    """, Boolean.class, input.checkedProfileId(), account.id);
            if (!member || input.accountStatus() == null) {
                throw new ApiProblem(HttpStatus.CONFLICT, "INVALID_PROFILE", "계정이 속한 프로필을 다시 선택하세요.");
            }
        }
        if (creating || input.email() != null) {
            // 중복 위반이 발생하면 DB 오류 로그에 이메일이 남으므로 잠금 후 확인한다.
            if (registered(account.provider, account.email, account.id)) {
                throw new ApiProblem(HttpStatus.CONFLICT, "ACCOUNT_DUPLICATE", "이미 등록한 계정입니다. 보관함도 확인하세요.");
            }
        }
        if (creating) {
            account.id = jdbc.queryForObject("INSERT INTO account_ref (provider) VALUES (?) RETURNING id",
                    Long.class, account.provider);
        }
        // 같은 상태를 재확인해도 한 번의 저장으로 기록한다.
        account.updatedAt = Instant.now();
        try {
            accounts.saveAndFlush(account);
        } catch (OptimisticLockingFailureException error) {
            throw conflict();
        }
        activity.account(account.provider, account.id, "관리 계정", creating ? "등록" : "수정");
        if (input.accountStatus() != null && (!creating || account.checkedAt != null)) {
            activity.account(account.provider, account.id, "계정 상태", STATUSES.get(account.accountStatus));
        }
        return account;
    }

    private ApiProblem conflict() {
        return new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "다른 화면에서 변경했습니다. 최신 값과 비교하세요.");
    }

    record Position(String id, String name, int slot) {}
    record PlanLabel(String subscriptionId, String name, String deal) {}
    record Membership(String checkedIn, List<Position> positions, List<PlanLabel> plans) {}

    void loadPlans(Map<Long, List<PlanLabel>> byAccount) {
        if (byAccount.isEmpty()) return;
        jdbc.query("""
                SELECT s.account_id, s.id, p.name || ' (' || p.currency || ')' AS label, s.deal
                FROM subscription s JOIN plan p ON p.id = s.plan_id
                WHERE s.account_id = ANY(?) AND ?::date <@ s.active_period ORDER BY s.created_at, s.id
                """, row -> {
            byAccount.get(row.getLong("account_id")).add(new PlanLabel(
                    row.getString("id"), row.getString("label"), row.getString("deal")));
        }, new SqlArrayValue("bigint", byAccount.keySet().toArray()), today());
    }

    Map<Long, Membership> memberships(List<Long> ids) {
        var profiles = new HashMap<Long, Membership>();
        var plans = new HashMap<Long, List<PlanLabel>>();
        jdbc.query("""
                SELECT a.id AS account_id, checked.name AS checked_in, p.id, p.name, m.slot
                FROM managed_account a
                LEFT JOIN profile_label checked ON checked.id = a.checked_profile_id
                LEFT JOIN profile_position m ON m.account_id = a.id
                LEFT JOIN profile_label p ON p.id = m.profile_id
                WHERE a.id = ANY(?) ORDER BY p.created_at, p.id
                """, row -> {
            var name = row.getString("checked_in");
            var membership = profiles.computeIfAbsent(row.getLong("account_id"), id ->
                    new Membership(name, new ArrayList<>(), plans.computeIfAbsent(id, key -> new ArrayList<>())));
            if (row.getString("id") != null) {
                membership.positions().add(new Position(row.getString("id"), row.getString("name"), row.getInt("slot")));
            }
        }, new SqlArrayValue("bigint", ids.toArray()));
        loadPlans(plans);
        return profiles;
    }

    ManagedAccount find(long id) {
        return accounts.findById(id).orElseThrow(() ->
                new ApiProblem(HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "계정을 찾을 수 없습니다."));
    }
}
