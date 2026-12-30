package com.example.orbit.account;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

import com.example.orbit.account.AccountRegistry.Membership;
import com.example.orbit.account.AccountRegistry.PlanLabel;
import com.example.orbit.account.AccountRegistry.Position;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class AccountSearch {
    record Search(@NotBlank String platformId, String query, @Min(1) int page, @Min(1) @Max(100) int size,
                  String status, String profileId, @Pattern(regexp = "|yes|no|regular|trial|student") String subscription,
                  @Pattern(regexp = "|email|accountStatus|id") String sort, @Pattern(regexp = "|asc|desc") String direction) {}
    record Option(String id, String email, String accountStatus) {}
    record Row(String id, String platformId, String email, String name, boolean allowNew, String accountStatus,
               Instant checkedAt, String checkedIn, Instant archivedAt, int version, List<Position> positions, List<PlanLabel> plans,
               @JsonInclude(JsonInclude.Include.NON_NULL) Long used, @JsonInclude(JsonInclude.Include.NON_NULL) Long capacity) {
        static Row of(ManagedAccount account, Membership membership) {
            return new Row(account.id.toString(), account.provider, account.email, account.displayName,
                    account.allowNew, account.accountStatus, account.checkedAt, membership.checkedIn(), account.archivedAt,
                    account.version, membership.positions(), membership.plans(), membership.used(), membership.capacity());
        }
    }
    record Match(@JsonUnwrapped Row account, @JsonInclude(JsonInclude.Include.NON_NULL) String memo) {
        static Match of(ManagedAccount account, String term, Membership membership) {
            var memo = account.memo;
            boolean matched = !term.isEmpty() && memo != null && memo.toLowerCase(Locale.ROOT).contains(term);
            return new Match(Row.of(account, membership), matched ? memo : null);
        }
    }
    record Profile(String id, String name) {}
    record Results(List<Match> items, int page, int size, int totalElements, int totalAccounts,
                   int unassigned, List<Profile> profiles, List<String> matchingIds) {}

    private final JdbcTemplate jdbc;
    private final ManagedAccounts accounts;
    private final AccountRegistry registry;

    AccountSearch(JdbcTemplate jdbc, ManagedAccounts accounts, AccountRegistry registry) {
        this.jdbc = jdbc;
        this.accounts = accounts;
        this.registry = registry;
    }

    @GetMapping("/account-options")
    List<Option> options(@RequestParam String platformId) {
        return jdbc.query("""
                SELECT id, email, account_status FROM managed_account
                WHERE provider = ? AND archived_at IS NULL ORDER BY lower(email), id
                """, (row, i) -> new Option(row.getString(1), row.getString(2), row.getString(3)), platformId);
    }

    @PostMapping("/accounts/search")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    Results search(@Valid @RequestBody Search search) {
        var status = search.status() == null ? "" : search.status();
        if (!status.isEmpty() && !AccountInput.STATUSES.containsKey(status)) throw AccountInput.invalid("status");
        var query = search.query() == null ? "" : search.query().strip();
        var order = "accountStatus".equals(search.sort()) ? "account_status" :
                "id".equals(search.sort()) ? "id" : "lower(email)";
        var direction = "desc".equals(search.direction()) ? "DESC" : "ASC";
        int total = jdbc.queryForObject("SELECT count(*) FROM managed_account WHERE provider = ? AND archived_at IS NULL",
                Integer.class, search.platformId());
        int unassigned = jdbc.queryForObject("""
                SELECT count(*) FROM managed_account a WHERE provider = ? AND archived_at IS NULL
                    AND NOT EXISTS (SELECT FROM profile_member WHERE account_id = a.id)
                """, Integer.class, search.platformId());
        var profiles = jdbc.query("""
                SELECT id, name FROM profile_label p WHERE provider = ?
                    AND EXISTS (SELECT FROM profile_position WHERE profile_id = p.id AND archived_at IS NULL)
                ORDER BY created_at, id
                """, (row, i) -> new Profile(row.getString("id"), row.getString("name")), search.platformId());
        var profile = search.profileId() == null ? "" : search.profileId();
        var subscription = search.subscription() == null ? "" : search.subscription();
        var ids = jdbc.queryForList("""
                SELECT id FROM managed_account a WHERE provider = ? AND archived_at IS NULL
                    AND (? = '' OR account_status = ?)
                    AND (strpos(lower(email), lower(?)) > 0 OR strpos(lower(display_name), lower(?)) > 0
                         OR strpos(lower(memo), lower(?)) > 0)
                    AND (? = '' OR CASE WHEN ? = 'none'
                        THEN NOT EXISTS (SELECT FROM profile_member WHERE account_id = a.id)
                        ELSE EXISTS (SELECT FROM profile_member WHERE account_id = a.id AND profile_id = ?) END)
                    AND (? = '' OR EXISTS (
                        SELECT FROM subscription s WHERE s.account_id = a.id AND ?::date <@ s.active_period
                            AND (? IN ('yes', 'no') OR s.deal = ?)
                    ) = (? <> 'no'))
                ORDER BY %s %s, id %s
                """.formatted(order, direction, direction), Long.class, search.platformId(), status, status,
                query, query, query, profile, profile, profile, subscription, registry.today(), subscription, subscription, subscription);
        var page = ids.stream().skip((long) (search.page() - 1) * search.size()).limit(search.size()).toList();
        var term = query.toLowerCase(Locale.ROOT);
        var memberships = registry.memberships(page);
        var rows = accounts.findAllById(page).stream().collect(Collectors.toMap(a -> a.id,
                a -> Match.of(a, term, memberships.get(a.id))));
        var items = page.stream().map(rows::get).toList();
        return new Results(items, search.page(), search.size(), ids.size(), total, unassigned, profiles,
                ids.stream().map(String::valueOf).toList());
    }
}
