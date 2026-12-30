package com.example.orbit.subscription;

import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog.Plan;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/plans")
class PlanController {
    record Input(@NotBlank String platformId, @NotBlank @Size(max = 100) String name, @NotBlank String currency,
                 Object cost, Object monthlyWon, Object cycle, @NotBlank String mode, Object workspace,
                 Object perSeat, String pendingSeats, List<@NotBlank String> reminderIds, Object version) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final PlanCatalog catalog;
    private final Activity activity;

    PlanController(JdbcTemplate jdbc, AccountRegistry registry, PlanCatalog catalog, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.catalog = catalog;
        this.activity = activity;
    }

    @GetMapping
    List<Plan> list(@RequestParam String platformId) {
        return catalog.load(platformId, null);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Plan create(@Valid @RequestBody Input input) {
        return save(null, input);
    }

    @PatchMapping("/{id}")
    @Transactional
    Plan update(@PathVariable String id, @Valid @RequestBody Input input) {
        return save(id, input);
    }

    private Plan save(String id, Input input) {
        var provider = input.platformId();
        var name = input.name().strip();
        boolean perSeat = Boolean.TRUE.equals(input.perSeat());
        var pending = Boolean.TRUE.equals(input.workspace()) ? input.pendingSeats() : null;
        if (!(input.cost() instanceof String price) || !PlanCatalog.validCost(price, input.currency())
                || !PlanCatalog.safeInteger(input.monthlyWon())
                || !(input.cycle() instanceof Integer cycle) || (cycle != 1 && cycle != 12)
                || !(input.workspace() instanceof Boolean workspace) || input.perSeat() != null && !(input.perSeat() instanceof Boolean)
                || !List.of("none", "member", "group").contains(input.mode()) || name.contains("\0")
                || (workspace && (!input.mode().equals("member") || !("send".equals(pending) || "accept".equals(pending))))
                || (perSeat && !workspace) || (id != null && !(input.version() instanceof Integer))) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_PLAN", "금액의 소수 자릿수와 공유 방식을 확인하세요.");
        }
        registry.lockPlatform(provider);
        if (id != null) {
            var plans = catalog.load(provider, id);
            if (plans.isEmpty() || !input.version().equals(plans.getFirst().version())) {
                throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "요금제의 최신 정보를 확인하세요.");
            }
            var old = plans.getFirst();
            if (old.hasSubscriptions() && (!old.currency().equals(input.currency()) || !old.mode().equals(input.mode())
                    || old.workspace() != workspace || old.perSeat() != perSeat || !Objects.equals(old.pendingSeats(), pending))) {
                throw new ApiProblem(HttpStatus.CONFLICT, "PLAN_IN_USE", "연결된 구독이 있습니다. 다른 계약은 새 요금제로 등록하세요.");
            }
        }
        var reminders = input.reminderIds() == null ? List.<String>of() : input.reminderIds().stream().distinct().toList();
        int valid = jdbc.queryForObject("""
                SELECT count(*) FROM reminder WHERE provider = ? AND id = ANY(?) AND kind <> 'buyer'
                """, Integer.class, provider, new SqlArrayValue("text", reminders.toArray()));
        if (valid != reminders.size()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REMINDER", "연결할 구독 알림을 확인하세요.");
        }
        if (jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM plan WHERE provider = ? AND lower(btrim(name)) = lower(?)
                    AND currency = ? AND id IS DISTINCT FROM ?)
                """, Boolean.class, provider, name, input.currency(), id)) {
            throw new ApiProblem(HttpStatus.CONFLICT, "PLAN_DUPLICATE", "같은 이름과 통화로 등록한 요금제가 있습니다.");
        }
        var cost = new BigDecimal(price);
        String saved;
        if (id == null) {
            saved = jdbc.queryForObject("""
                    INSERT INTO plan (provider, name, currency, cost, monthly_won, cycle, sharing_mode, workspace, per_seat, pending_seats)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                    """, String.class, provider, name, input.currency(), cost, input.monthlyWon(), cycle, input.mode(),
                    workspace, perSeat, pending);
        } else {
            saved = id;
            jdbc.update("""
                    UPDATE plan SET name = ?, currency = ?, cost = ?, monthly_won = ?, cycle = ?, sharing_mode = ?,
                        workspace = ?, per_seat = ?, pending_seats = ?, version = version + 1 WHERE id = ?
                    """, name, input.currency(), cost, input.monthlyWon(), cycle, input.mode(), workspace, perSeat, pending, id);
            jdbc.update("DELETE FROM plan_reminder WHERE plan_id = ?", id);
        }
        jdbc.update("""
                INSERT INTO plan_reminder (plan_id, provider, reminder_id, position)
                SELECT ?, ?, id, position FROM unnest(?) WITH ORDINALITY AS r(id, position)
                """, saved, provider, new SqlArrayValue("text", reminders.toArray()));
        activity.record(provider, saved, "요금제", id == null ? "등록" : "수정");
        return catalog.load(provider, saved).getFirst();
    }
}
