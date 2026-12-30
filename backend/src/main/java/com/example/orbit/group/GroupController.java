package com.example.orbit.group;

import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.group.Members.Member;
import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog;
import com.example.orbit.subscription.Subscriptions;
import com.example.orbit.subscription.Subscriptions.Subscription;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/groups")
class GroupController {
    record Input(@NotBlank String platformId, @NotBlank String accountId, @NotBlank @Size(max = 80) String name,
                 Object capacity, Object extra, @NotNull List<@NotBlank String> subscriptionIds, Object version) {}
    record Family(String id, String platformId, String accountId, String name, long capacity, Long extra, int version,
                  List<String> subscriptionIds, List<Member> members) {}
    record Group(@JsonUnwrapped Family family, String email, boolean allowNew, String accountStatus,
                 boolean archived, boolean deleted, List<Subscription> subscriptions) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;
    private final Subscriptions subscriptions;
    private final Members members;

    GroupController(JdbcTemplate jdbc, AccountRegistry registry, Activity activity, Subscriptions subscriptions, Members members) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
        this.subscriptions = subscriptions;
        this.members = members;
    }

    @GetMapping
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    List<Group> list(@RequestParam String platformId) {
        var catalog = subscriptions.list(platformId).stream().collect(Collectors.toMap(Subscription::id, Function.identity()));
        var people = members.load(platformId, null, null);
        return jdbc.query("""
                SELECT f.*, coalesce(a.email, '삭제된 계정') AS email, a.allow_new,
                    coalesce(a.account_status, 'unverified') AS account_status, a.id IS NULL AS deleted,
                    a.id IS NULL OR a.archived_at IS NOT NULL AS archived,
                    ARRAY(SELECT subscription_id FROM sharing WHERE family_id = f.id AND active ORDER BY position) AS links
                FROM family f LEFT JOIN managed_account a ON a.id = f.owner_id
                WHERE f.provider = ? ORDER BY f.created_at, f.id
                """, (row, i) -> {
            var id = row.getString("id");
            var ids = List.of((String[]) row.getArray("links").getArray());
            var family = new Family(id, platformId, row.getString("owner_id"), row.getString("name"),
                    row.getLong("capacity"), row.getObject("extra", Long.class), row.getInt("version"),
                    ids, people.getOrDefault(id, List.of()));
            return new Group(family, row.getString("email"), row.getBoolean("allow_new"), row.getString("account_status"),
                    row.getBoolean("archived"), row.getBoolean("deleted"), ids.stream().map(catalog::get).toList());
        }, platformId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Family create(@Valid @RequestBody Input input) {
        return save(null, input);
    }

    @PatchMapping("/{id}")
    @Transactional
    Family update(@PathVariable String id, @Valid @RequestBody Input input) {
        return save(id, input);
    }

    private Family save(String id, Input input) {
        var provider = input.platformId();
        registry.lockPlatform(provider);
        var links = input.subscriptionIds().stream().distinct().toList();
        var name = input.name().strip();
        if (name.contains("\0") || !PlanCatalog.safeInteger(input.capacity())
                || input.extra() != null && !PlanCatalog.safeInteger(input.extra())
                || id != null && !(input.version() instanceof Integer)) throw invalid();
        long capacity = ((Number) input.capacity()).longValue();
        Long extra = input.extra() == null ? null : ((Number) input.extra()).longValue();
        if (capacity < 1 || extra != null && extra > capacity) throw invalid();
        var owners = jdbc.queryForList("""
                SELECT id FROM managed_account WHERE provider = ? AND id::text = ? AND (? OR archived_at IS NULL)
                """, Long.class, provider, input.accountId(), id != null);
        if (owners.isEmpty()) throw invalid();
        long owner = owners.getFirst();
        int allowed = jdbc.queryForObject("""
                SELECT count(*) FROM subscription s JOIN plan p ON p.id = s.plan_id
                WHERE s.account_id = ? AND s.id = ANY(?) AND NOT p.workspace AND p.sharing_mode <> 'none'
                """, Integer.class, owner, new SqlArrayValue("text", links.toArray()));
        if (allowed != links.size()) throw invalid();

        String saved;
        int version = 0;
        if (id == null) {
            var ids = jdbc.queryForList("""
                    INSERT INTO family (provider, owner_id, name, capacity, extra)
                    VALUES (?, ?, ?, ?, ?) ON CONFLICT (owner_id) DO NOTHING RETURNING id
                    """, String.class, provider, owner, name, capacity, extra);
            if (ids.isEmpty()) throw invalid();
            saved = ids.getFirst();
        } else {
            saved = id;
            var versions = jdbc.queryForList("""
                    SELECT version FROM family WHERE id = ? AND provider = ? AND owner_id = ?
                    """, Integer.class, id, provider, owner);
            if (versions.isEmpty()) throw invalid();
            if (!input.version().equals(versions.getFirst())) {
                throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "그룹 정보가 변경됐습니다.");
            }
            if (jdbc.queryForObject("""
                    SELECT EXISTS (SELECT FROM term WHERE family_id = ? AND NOT canceled AND ends_on >= ? AND subscription_id <> ALL(?))
                    """, Boolean.class, id, registry.today(), new SqlArrayValue("text", links.toArray()))) {
                throw new ApiProblem(HttpStatus.CONFLICT, "LIVE_TERM", "남은 이용 기간이 있는 구독입니다. 구매자 이용 내역을 확인하세요.");
            }
            version = versions.getFirst() + 1;
            if (jdbc.update("""
                    UPDATE family SET name = ?, capacity = ?, extra = ?, version = ?
                    WHERE id = ? AND EXISTS (SELECT FROM family_usage WHERE id = ? AND last_seat <= ? AND used <= ?)
                    """, name, capacity, extra, version, id, id, capacity, capacity - (extra == null ? 0 : extra)) == 0) throw invalid();
            jdbc.update("UPDATE sharing SET active = false WHERE family_id = ? AND active", id);
        }
        jdbc.update("""
                INSERT INTO sharing (family_id, owner_id, subscription_id, position)
                SELECT ?, ?, id, position FROM unnest(?) WITH ORDINALITY AS links(id, position)
                ON CONFLICT (family_id, subscription_id) DO UPDATE SET active = true, position = excluded.position
                """, saved, owner, new SqlArrayValue("text", links.toArray()));
        activity.record(provider, saved, "가족 그룹", id == null ? "등록" : "수정");
        var people = id == null ? List.<Member>of() : members.load(provider, id, null).getOrDefault(id, List.of());
        return new Family(saved, provider, input.accountId(), name, capacity, extra, version, links, people);
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_GROUP", "관리 계정의 기존 그룹, 자리 수와 연결할 구독을 확인하세요.");
    }
}
