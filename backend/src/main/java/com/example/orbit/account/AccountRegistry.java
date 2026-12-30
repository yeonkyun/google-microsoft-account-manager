package com.example.orbit.account;

import java.time.Instant;
import java.time.InstantSource;

import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static com.example.orbit.account.AccountInput.STATUSES;
import static com.example.orbit.account.AccountInput.invalid;

@Service
@Transactional
class AccountRegistry {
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
        if (input.version() == null || input.version() < 0) throw invalid("version");
        if (input.supplied().contains("platformId")) throw invalid("platformId");
        var account = find(id);
        if (account.archivedAt != null) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ARCHIVED", "보관함에서 복원한 뒤 수정하세요.");
        }
        if (!account.version.equals(input.version())) throw conflict();
        return save(account, input);
    }

    void lockPlatform(String provider) {
        if (jdbc.queryForList("SELECT id FROM platform WHERE id = ? FOR NO KEY UPDATE", String.class, provider).isEmpty()) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "PLATFORM_NOT_FOUND", "플랫폼을 찾을 수 없습니다.");
        }
    }

    boolean registered(String provider, String email, Long exceptId) {
        return jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM managed_account
                    WHERE provider = ? AND lower(btrim(email)) = lower(?) AND id IS DISTINCT FROM ?)
                """, Boolean.class, provider, email, exceptId);
    }

    private ManagedAccount save(ManagedAccount account, AccountInput input) {
        input.apply(account, time.instant());
        boolean creating = account.id == null;
        if (creating || input.email() != null) {
            // 중복 위반이 발생하면 DB 오류 로그에 이메일이 남으므로 잠금 후 확인한다.
            lockPlatform(account.provider);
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

    ManagedAccount find(long id) {
        return accounts.findById(id).orElseThrow(() ->
                new ApiProblem(HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "계정을 찾을 수 없습니다."));
    }
}
