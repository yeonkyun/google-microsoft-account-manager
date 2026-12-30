package com.example.orbit.buyer;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class Buyers {
    public record Contact(@NotBlank String channelId, @NotBlank @Size(max = 150) String value) {}
    public record Buyer(String id, String provider, String label, int version) {}
    record Profile(Object version, @Valid Contact contact, String primary, @Size(max = 80) String payer,
                   @Size(max = 1000) String memo) {}

    private final JdbcTemplate jdbc;
    private final AccountRegistry registry;
    private final Activity activity;

    Buyers(JdbcTemplate jdbc, AccountRegistry registry, Activity activity) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.activity = activity;
    }

    public Buyer register(String provider, String payer, Contact contact) {
        var id = jdbc.queryForObject("INSERT INTO buyer (provider, payer) VALUES (?, ?) RETURNING id",
                String.class, provider, payer);
        addContact(id, contact, true);
        activity.record(provider, id, "구매자", "등록");
        return new Buyer(id, provider, contact.value().strip(), 0);
    }

    public Buyer existing(String provider, String id) {
        var rows = jdbc.query("""
                SELECT b.*, c.value FROM buyer b JOIN contact c ON c.buyer_id = b.id AND c.is_primary
                WHERE b.provider = ? AND b.id = ? FOR UPDATE OF b
                """, (row, i) -> new Buyer(id, provider, row.getString("value"), row.getInt("version")), provider, id);
        if (rows.isEmpty()) throw missing();
        return rows.getFirst();
    }

    public Buyer lock(String id, Object version) {
        if (!(version instanceof Integer v) || v < 0) throw invalid();
        var providers = jdbc.queryForList("SELECT provider FROM buyer WHERE id = ?", String.class, id);
        if (providers.isEmpty()) throw missing();
        var provider = providers.getFirst();
        registry.lockPlatform(provider);
        var buyer = existing(provider, id);
        if (buyer.version() != v) {
            throw new ApiProblem(HttpStatus.CONFLICT, "VERSION_CONFLICT", "구매자 정보가 변경됐습니다. 다시 확인하세요.");
        }
        return buyer;
    }

    public long changed(Buyer buyer, String item, String action) {
        jdbc.update("UPDATE buyer SET version = version + 1 WHERE id = ?", buyer.id());
        return activity.record(buyer.provider(), buyer.id(), item, action);
    }

    void edit(Buyer buyer, Profile input) {
        var id = buyer.id();
        String action;
        if (input.contact() != null || input.primary() != null) {
            if (input.payer() != null || input.memo() != null) throw invalid();
            if (input.contact() != null) {
                if (input.primary() != null) throw invalid();
                addContact(id, input.contact(), false);
                action = "연락처 추가";
            } else {
                jdbc.update("UPDATE contact SET is_primary = false WHERE buyer_id = ? AND is_primary", id);
                if (jdbc.update("UPDATE contact SET is_primary = true WHERE buyer_id = ? AND id = ?", id, input.primary()) == 0) {
                    throw invalid();
                }
                action = "기본 연락처 변경";
            }
        } else {
            var memo = input.memo() == null ? "" : input.memo().strip();
            if (input.payer() == null || input.payer().isBlank() || input.payer().contains("\0") || memo.contains("\0")) throw invalid();
            jdbc.update("UPDATE buyer SET payer = ?, memo = ? WHERE id = ?", input.payer().strip(), memo, id);
            action = "입금자명과 메모 수정";
        }
        changed(buyer, "구매자 정보", action);
    }

    private void addContact(String buyer, Contact contact, boolean primary) {
        var kinds = jdbc.queryForList("SELECT kind FROM channel WHERE id = ? FOR SHARE", String.class, contact.channelId());
        var value = contact.value().strip();
        if (kinds.isEmpty() || value.contains("\0")
                || kinds.getFirst().equals("email") && !value.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")
                || kinds.getFirst().equals("tel") && (!value.matches("[+\\d\\s()-]+") || value.replaceAll("\\D", "").length() < 7)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_CONTACT", "채널과 연락처 형식을 확인하세요.");
        }
        if (jdbc.update("""
                INSERT INTO contact (buyer_id, channel_id, value, is_primary) VALUES (?, ?, ?, ?)
                ON CONFLICT (buyer_id, channel_id, value) DO NOTHING
                """, buyer, contact.channelId(), value, primary) == 0) {
            throw new ApiProblem(HttpStatus.CONFLICT, "DUPLICATE", "이미 등록한 연락처입니다.");
        }
    }

    private ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "구매자 정보와 등록된 연락처를 확인하세요.");
    }

    private ApiProblem missing() {
        return new ApiProblem(HttpStatus.NOT_FOUND, "NOT_FOUND", "구매자를 찾을 수 없습니다.");
    }
}
