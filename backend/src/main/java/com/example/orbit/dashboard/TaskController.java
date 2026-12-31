package com.example.orbit.dashboard;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import com.example.orbit.account.AccountRegistry;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
class TaskController {
    record Task(String id, int rank, boolean schedule, String category, String date, String detail, String action,
                String target, String path) {}

    private static final Map<String, String> REASONS = Map.of("failure", "이용 전 공급 불가", "withdrawal", "청약 철회",
            "outage", "이용 중 장애", "cancel", "구매자 중도 해지", "excess", "초과 입금 반환", "delay", "초대 지연");
    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;

    TaskController(JdbcTemplate jdbc, AccountRegistry registry) {
        this.jdbc = jdbc;
        this.registry = registry;
    }

    @GetMapping("/api/v1/tasks")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    List<Task> list(@RequestParam String platformId) {
        var today = registry.today();
        var tasks = new ArrayList<Task>();
        buyerTasks(tasks, platformId, today.toString());
        jdbc.query("""
                SELECT a.id, a.email, a.account_status, count(s.id) AS plans
                FROM managed_account a LEFT JOIN subscription s ON s.account_id = a.id AND ?::date <@ s.active_period
                WHERE a.provider = ? AND a.archived_at IS NULL AND a.account_status IN ('verification', 'recovery', 'suspended')
                GROUP BY a.id ORDER BY a.id
                """, row -> {
            var id = row.getString("id");
            int plans = row.getInt("plans");
            tasks.add(new Task("a" + id, plans > 0 ? 2 : 4, false, AccountRegistry.statusLabel(row.getString("account_status")),
                    "", "계정 상태 확인 (구독 " + plans + "건)", "계정 확인", row.getString("email"), "/accounts/" + id));
        }, today, platformId);
        jdbc.query("""
                SELECT c.*, a.email FROM supplier_charge c JOIN subscription s ON s.id = c.subscription_id
                JOIN managed_account a ON a.id = s.account_id
                WHERE c.provider = ? AND c.actual_won IS NULL ORDER BY c.paid_on, c.id
                """, row -> {
            tasks.add(new Task("c" + row.getString("id"), 5, false, "청구 미확정", row.getString("paid_on"), row.getString("name"),
                    "지출 확인", row.getString("email"), "/subscriptions/" + row.getString("subscription_id")));
        }, platformId);
        schedules(tasks, platformId, today);
        tasks.sort(Comparator.comparingInt(Task::rank).thenComparing(t -> t.date().isEmpty() ? "z" : t.date()));
        return tasks;
    }

    private static String won(long amount) {
        return String.format(Locale.KOREA, "%,d원", amount);
    }

    private void buyerTasks(List<Task> tasks, String provider, String today) {
        var targets = new HashMap<String, String>();
        jdbc.query("""
                SELECT b.id, b.number, c.value FROM buyer b JOIN contact c ON c.buyer_id = b.id AND c.is_primary
                WHERE b.provider = ?
                """, row -> {
            targets.put(row.getString("id"), row.getString("value") + " (%05d)".formatted(row.getLong("number")));
        }, provider);
        if (targets.isEmpty()) return;
        jdbc.query("""
                SELECT p.id, p.buyer_id, p.paid_on, p.balance, r.id AS refund_id, r.status, r.due_on, r.amount_won, r.reason
                FROM payment_balance p JOIN buyer b ON b.id = p.buyer_id
                LEFT JOIN refund r ON r.payment_id = p.id AND r.status IN ('requested', 'confirmed')
                WHERE b.provider = ? AND (r.id IS NOT NULL OR (p.bill_id IS NULL AND p.balance > 0))
                ORDER BY b.number, p.confirmed_at, p.id
                """, row -> {
            var buyer = row.getString("buyer_id");
            var date = row.getString("paid_on");
            var due = row.getString("due_on");
            if (due == null) {
                tasks.add(new Task("p" + row.getString("id"), 1, false, "미배정 입금", date,
                        "구매자와 배정 확인 (잔액 " + won(row.getLong("balance")) + ")", "입금 확인", targets.get(buyer), "/buyers/" + buyer));
            } else {
                long amount = row.getLong("amount_won");
                tasks.add(new Task("r" + row.getString("refund_id"), due.compareTo(today) <= 0 ? 0 : 2, false,
                        row.getString("status").equals("confirmed") ? "환불 송금" : "환불 접수", due,
                        REASONS.get(row.getString("reason")) + " (" + (amount > 0 ? "환불액 " + won(amount) + ", " : "") + date + " 입금분)",
                        "환불 처리", targets.get(buyer), "/buyers/" + buyer));
            }
        }, provider);
        jdbc.query("""
                SELECT t.id, t.buyer_id, t.name, a.sent_on, a.amount_won FROM term t JOIN adjustment a ON a.term_id = t.id
                WHERE t.provider = ? AND NOT t.canceled AND a.decision IS NULL
                AND NOT EXISTS (SELECT FROM refund WHERE term_id = t.id AND status <> 'withdrawn')
                ORDER BY t.created_at, t.bill_id, t.position
                """, row -> {
            var buyer = row.getString("buyer_id");
            var detail = row.getString("amount_won") == null ? "새 회차와 기간 확인" : "안내액과 차액 확인";
            tasks.add(new Task("a" + row.getString("id"), 3, false, "초대일 변경", row.getString("sent_on"),
                    row.getString("name") + " " + detail, "구매자 보기", targets.get(buyer), "/buyers/" + buyer));
        }, provider);
        jdbc.query("""
                SELECT buyer_id, (array_agg(starts_on ORDER BY created_at, bill_id, position))[1] AS first_start,
                    count(*) AS unpaid, sum(charge_won) AS total
                FROM term t WHERE provider = ? AND NOT canceled AND charge_won > 0
                AND NOT EXISTS (SELECT FROM payment WHERE bill_id = t.bill_id)
                GROUP BY buyer_id ORDER BY buyer_id
                """, row -> {
            var buyer = row.getString("buyer_id");
            tasks.add(new Task("u" + buyer, 6, false, "입금 대기", row.getString("first_start"),
                    "총 " + won(row.getLong("total")) + " (" + row.getInt("unpaid") + "건)", "입금 확인", targets.get(buyer), "/buyers/" + buyer));
        }, provider);
        jdbc.query("""
                WITH held AS (
                    SELECT t.assignment_id, t.ends_on,
                        CASE WHEN t.ends_on < ?::date THEN NULL
                             WHEN p.balance = 0 AND (t.starts_on >= ?::date OR EXISTS (
                                 SELECT FROM refund WHERE payment_id = p.id AND status = 'sent' AND reason = 'failure'
                             )) THEN 'refunded'
                             WHEN p.id IS NOT NULL OR NOT EXISTS (
                                 SELECT FROM term u WHERE u.bill_id = t.bill_id AND NOT u.canceled AND u.charge_won > 0
                             ) THEN 'ready' END AS invitation
                    FROM term t LEFT JOIN payment_balance p ON p.bill_id = t.bill_id
                    WHERE t.provider = ? AND NOT t.canceled
                )
                SELECT a.id, a.buyer_id, a.status, a.email, f.name, max(t.ends_on) AS last_day,
                    bool_or(t.invitation = 'ready') AS ready, bool_or(t.invitation = 'refunded') AS refunded,
                    (SELECT sent_on FROM invitation WHERE assignment_id = a.id ORDER BY id DESC LIMIT 1) AS sent_on
                FROM assignment a JOIN family f ON f.id = a.family_id
                LEFT JOIN held t ON t.assignment_id = a.id
                WHERE a.buyer_provider = ? AND a.released_at IS NULL
                GROUP BY a.id, f.name ORDER BY a.created_at, a.id
                """, row -> {
            var buyer = row.getString("buyer_id");
            var target = targets.get(buyer);
            var path = "/buyers/" + buyer;
            var id = "m" + row.getString("id");
            var last = row.getString("last_day");
            var status = row.getString("status");
            if (last == null || last.compareTo(today) < 0) {
                tasks.add(new Task(id, 3, false, "이용 종료", Objects.requireNonNullElse(last, today),
                        last == null ? "남은 신청이 없습니다. 실제 자리 반환 여부를 확인하세요." : "연장 또는 자리 반환 여부를 확인하세요.",
                        "구매자 보기", target, path));
            } else if (status.equals("failed")) {
                tasks.add(new Task(id, 1, false, "가입 확인", today, row.getString("name") + " 가입 문제 확인", "구매자 보기", target, path));
            } else if (status.equals("ready") && row.getBoolean("ready")) {
                boolean missing = row.getString("email").isEmpty();
                tasks.add(new Task(id, 2, false, missing ? "초대 이메일" : "초대 대기", today,
                        missing ? "구매자에게 받은 주소를 등록하세요." : "초대 발송 결과를 기록하세요.", "구매자 보기", target, path));
            } else if (status.equals("ready") && row.getBoolean("refunded")) {
                tasks.add(new Task(id, 3, false, "계약 확인", today, "전액 환불 후 신청 취소와 자리 반환 여부를 확인하세요.",
                        "구매자 보기", target, path));
            } else if (status.equals("sent")) {
                tasks.add(new Task(id, 7, false, "수락 대기", Objects.toString(row.getString("sent_on"), ""),
                        row.getString("name") + " 가입 결과 확인", "구매자 보기", target, path));
            }
        }, today, today, provider, provider);
    }

    private void schedules(List<Task> tasks, String provider, LocalDate today) {
        jdbc.query("""
                WITH schedule AS (
                    SELECT s.id, a.email, p.name AS plan, s.ends_on, r.id AS rule, r.kind, r.name, r.days,
                        CASE WHEN r.kind = 'billing' AND (s.deal = 'regular' OR s.benefit_end IS NULL OR s.next_bill <= s.benefit_end)
                             THEN s.next_bill
                             WHEN r.kind = 'trial' AND s.deal = 'trial' OR r.kind = 'benefit' AND s.deal = 'student' THEN s.benefit_end
                             WHEN r.kind = 'custom' THEN d.due_on END AS due
                    FROM subscription s JOIN managed_account a ON a.id = s.account_id
                    JOIN plan p ON p.id = s.plan_id JOIN plan_reminder pr ON pr.plan_id = p.id
                    JOIN reminder r ON r.provider = s.provider AND r.id = pr.reminder_id AND r.active
                    LEFT JOIN subscription_reminder d ON d.subscription_id = s.id AND d.reminder_id = r.id
                    WHERE s.provider = ? AND (s.ends_on IS NULL OR s.ends_on >= ?)
                    AND (r.kind <> 'billing' OR NOT EXISTS (
                        SELECT FROM supplier_charge c WHERE c.subscription_id = s.id AND c.due_on >= s.next_bill
                    ))
                )
                SELECT s.*, (SELECT max(ends_on) FROM term WHERE subscription_id = s.id AND NOT canceled) AS deadline
                FROM schedule s WHERE due - days <= ? AND (ends_on IS NULL OR due <= ends_on) ORDER BY s.id, s.rule
                """, row -> {
            var id = row.getString("id");
            var date = row.getObject("due", LocalDate.class);
            var deadline = row.getObject("deadline", LocalDate.class);
            var benefit = List.of("benefit", "trial").contains(row.getString("kind"));
            var detail = row.getString("plan");
            if (benefit) detail += deadline != null && deadline.isAfter(date)
                    ? " 혜택 종료 후에도 " + deadline + "까지 약정" : " 일반 요금 전환 확인";
            tasks.add(new Task("s" + id + "/" + row.getString("rule"), !date.isAfter(today) ? 2 : benefit ? 4 : 5,
                    true, row.getString("name"), date.toString(), detail, "구독 보기", row.getString("email"), "/subscriptions/" + id));
        }, provider, today, today);
    }
}
