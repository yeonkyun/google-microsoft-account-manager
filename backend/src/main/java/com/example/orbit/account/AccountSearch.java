package com.example.orbit.account;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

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
               Instant checkedAt, Instant archivedAt, int version, List<?> positions, List<?> plans) {
        static Row of(ManagedAccount account) {
            return new Row(account.id.toString(), account.provider, account.email, account.displayName,
                    account.allowNew, account.accountStatus, account.checkedAt, account.archivedAt,
                    account.version, List.of(), List.of());
        }
    }
    record Match(@JsonUnwrapped Row account, @JsonInclude(JsonInclude.Include.NON_NULL) String memo) {
        static Match of(ManagedAccount account, String term) {
            var memo = account.memo;
            boolean matched = !term.isEmpty() && memo != null && memo.toLowerCase(Locale.ROOT).contains(term);
            return new Match(Row.of(account), matched ? memo : null);
        }
    }
    record Results(List<Match> items, int page, int size, int totalElements, int totalAccounts,
                   int unassigned, List<?> profiles, List<String> matchingIds) {}

    private final JdbcTemplate jdbc;
    private final ManagedAccounts accounts;

    AccountSearch(JdbcTemplate jdbc, ManagedAccounts accounts) {
        this.jdbc = jdbc;
        this.accounts = accounts;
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
        var ids = jdbc.queryForList("""
                SELECT id FROM managed_account WHERE provider = ? AND archived_at IS NULL
                    AND (? = '' OR account_status = ?)
                    AND (strpos(lower(email), lower(?)) > 0 OR strpos(lower(display_name), lower(?)) > 0
                         OR strpos(lower(memo), lower(?)) > 0)
                    AND coalesce(?, '') IN ('', 'none') AND coalesce(?, '') IN ('', 'no')
                ORDER BY %s %s, id %s
                """.formatted(order, direction, direction), Long.class, search.platformId(), status, status,
                query, query, query, search.profileId(), search.subscription());
        var page = ids.stream().skip((long) (search.page() - 1) * search.size()).limit(search.size()).toList();
        var term = query.toLowerCase(Locale.ROOT);
        var rows = accounts.findAllById(page).stream().collect(Collectors.toMap(a -> a.id, a -> Match.of(a, term)));
        var items = page.stream().map(rows::get).toList();
        return new Results(items, search.page(), search.size(), ids.size(), total, total, List.of(),
                ids.stream().map(String::valueOf).toList());
    }
}
