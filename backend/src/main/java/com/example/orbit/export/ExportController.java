package com.example.orbit.export;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.operator.Confirmation;
import com.example.orbit.shared.ApiProblem;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
class ExportController {
    record Selection(String platformId, String kind, List<?> ids, List<String> columns, String month) {}

    // 각 SELECT의 별칭만 허용한다. 요청한 열 이름은 SQL에 넣지 않는다.
    private static final Map<String, String> LISTS = Map.of(
            "accounts", """
                SELECT a.email AS "계정 이메일", a.display_name AS "계정 이름", a.account_status AS "계정 상태",
                    (SELECT string_agg(p.name, ' · ' ORDER BY p.created_at, p.id)
                     FROM profile_member m JOIN profile_label p ON p.id = m.profile_id
                     WHERE m.account_id = a.id) AS "프로필",
                    (SELECT string_agg(p.name || ' (' || p.currency || ')', ' · ' ORDER BY s.created_at, s.id)
                     FROM subscription s JOIN plan p ON p.id = s.plan_id
                     WHERE s.account_id = a.id AND r.today <@ s.active_period) AS "구독",
                    a.country AS "국가", CASE WHEN a.allow_new THEN '허용' ELSE '중지' END AS "신규 배정 허용",
                    a.recovery_email AS "복구 이메일", a.phone AS "전화번호", a.memo AS "메모"
                FROM requested r JOIN managed_account a ON a.id::text = r.id AND a.provider = r.provider
                WHERE a.archived_at IS NULL
                """,
            "subscriptions", """
                SELECT coalesce(a.email, '삭제된 계정') AS "계정 이메일", p.name || ' (' || p.currency || ')' AS "요금제",
                    s.starts_on::text AS "시작일", CASE WHEN s.cycle = 12 THEN '연간' ELSE '월간' END AS "결제 주기",
                    s.next_bill::text AS "다음 결제일", s.paid_through::text AS "확보한 이용일",
                    s.benefit_end::text AS "혜택 종료일", p.currency AS "결제 통화", s.cost::text AS "공급사 비용",
                    CASE WHEN s.starts_on > r.today THEN '시작 전'
                         WHEN s.ends_on < r.today THEN '종료'
                         WHEN a.id IS NULL OR a.archived_at IS NOT NULL THEN '보관'
                         WHEN p.workspace THEN '워크스페이스'
                         WHEN s.sharing THEN '공유 중' ELSE '개인' END AS "공유"
                FROM requested r JOIN subscription s ON s.id = r.id AND s.provider = r.provider
                JOIN plan p ON p.id = s.plan_id LEFT JOIN managed_account a ON a.id = s.account_id
                """,
            "buyers", """
                SELECT b.number AS "구매자 번호", ch.name AS "기본 채널", c.value AS "기본 연락처", b.payer AS "입금자명",
                    (SELECT string_agg(a.email, ' · ' ORDER BY f.created_at, f.id, a.created_at, a.id)
                     FROM assignment a JOIN family f ON f.id = a.family_id
                     WHERE a.buyer_id = b.id AND a.released_at IS NULL) AS "초대 이메일",
                    current.names AS "이용 구독", current.nearest::text AS "가까운 만료일", b.memo AS "메모"
                FROM requested r JOIN buyer b ON b.id = r.id AND b.provider = r.provider
                JOIN contact c ON c.buyer_id = b.id AND c.is_primary JOIN channel ch ON ch.id = c.channel_id
                CROSS JOIN LATERAL (
                    SELECT string_agg(t.name, ' · ' ORDER BY t.ends_on, first.created_at, first.bill_id, first.position) AS names,
                           min(t.ends_on) AS nearest
                    FROM latest_term t CROSS JOIN LATERAL (
                        SELECT created_at, bill_id, position FROM term
                        WHERE assignment_id = t.assignment_id AND subscription_id = t.subscription_id AND NOT canceled
                        ORDER BY created_at, bill_id, position LIMIT 1
                    ) first
                    WHERE t.buyer_id = b.id AND t.ends_on >= r.today
                ) current
                """,
            "cash", """
                SELECT t.day::text AS "거래일", t.kind AS "구분", t.target AS "대상", t.won AS "거래 금액", t.status AS "상태"
                FROM requested r JOIN (
                    SELECT b.provider, tx.*, c.value || ' · ' || p.payer AS target
                    FROM payment p JOIN buyer b ON b.id = p.buyer_id JOIN contact c ON c.buyer_id = b.id AND c.is_primary
                    CROSS JOIN LATERAL (
                        SELECT 'p-' || p.id AS id, p.paid_on AS day, '입금' AS kind, p.actual_won AS won,
                               CASE WHEN p.bill_id IS NULL THEN '미배정' ELSE '확인 완료' END AS status
                        UNION ALL
                        SELECT 'r-' || f.id, f.sent_on, '환불', -f.amount_won, '송금 완료'
                        FROM refund f WHERE f.payment_id = p.id AND f.status = 'sent'
                    ) tx
                    UNION ALL
                    SELECT c.provider, 'c-' || c.id, c.paid_on, '구독비', -c.actual_won, '청구 확정', coalesce(a.email, '삭제된 계정')
                    FROM supplier_charge c JOIN subscription s ON s.id = c.subscription_id
                    LEFT JOIN managed_account a ON a.id = s.account_id WHERE c.actual_won IS NOT NULL
                ) t ON t.id = r.id AND t.provider = r.provider AND to_char(t.day, 'YYYY-MM') = r.month
                """);

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Confirmation confirmation;
    private final Activity activity;

    ExportController(JdbcTemplate jdbc, AccountRegistry registry, Confirmation confirmation, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.confirmation = confirmation;
        this.activity = activity;
    }

    @PostMapping("/api/v1/exports")
    @Transactional
    List<List<?>> export(@RequestBody Selection input) {
        var kind = input.kind();
        var provider = input.platformId();
        confirmation.consume("export", provider + "/" + kind);
        if (kind == null || !LISTS.containsKey(kind) || provider == null || provider.contains("\0")
                || !valid(input.ids()) || !valid(input.columns())
                || kind.equals("cash") && (input.month() == null || !input.month().matches("[0-9]{4}-(0[1-9]|1[0-2])"))) {
            throw invalid();
        }
        var rows = jdbc.queryForList("""
                WITH requested AS (
                    SELECT id, ord, ?::text AS provider, ?::date AS today, ?::text AS month
                    FROM unnest(?::text[]) WITH ORDINALITY AS selection(id, ord)
                )
                """ + LISTS.get(kind) + " ORDER BY r.ord", provider, registry.today(), kind.equals("cash") ? input.month() : null,
                new SqlArrayValue("text", input.ids().toArray()));
        if (rows.size() != input.ids().size() || !rows.getFirst().keySet().containsAll(input.columns())) throw invalid();
        var sheet = new ArrayList<List<?>>();
        sheet.add(input.columns());
        for (var row : rows) {
            sheet.add(input.columns().stream().map(column -> switch (column) {
                case "계정 상태" -> AccountRegistry.statusLabel((String) row.get(column));
                case "구매자 번호" -> "%05d".formatted(row.get(column));
                default -> Objects.requireNonNullElse(row.get(column), "");
            }).toList());
        }
        activity.record(provider, rows.size() + "건", kind, "내보내기");
        return sheet;
    }

    private static boolean valid(List<?> values) {
        return values != null && !values.isEmpty() && new HashSet<>(values).size() == values.size()
                && values.stream().allMatch(v -> v instanceof String s && !s.isBlank() && !s.contains("\0"));
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_RANGE", "선택한 행과 열을 다시 확인하세요.");
    }
}
