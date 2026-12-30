package com.example.orbit.account;

import java.time.Instant;
import java.util.Map;
import java.util.Set;

import com.example.orbit.shared.ApiProblem;
import com.fasterxml.jackson.annotation.JsonCreator;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;

record AccountInput(String platformId, Integer version, @Email @Size(max = 254) String email,
                    String name, String country, @Email @Size(max = 254) String recoveryEmail,
                    String phone, String memo, Boolean allowNew, String accountStatus,
                    String checkedProfileId, Set<String> supplied) {
    static final Map<String, String> FIELDS = Map.of("email", "계정 이메일", "name", "계정 이름",
            "country", "국가", "recoveryEmail", "복구 이메일", "phone", "전화번호", "memo", "메모");
    static final Map<String, String> STATUSES = Map.of("unverified", "미확인", "active", "정상",
            "verification", "인증 필요", "recovery", "복구 필요", "suspended", "정지");

    private static final Set<String> CONTROLS = Set.of("platformId", "version", "allowNew", "accountStatus", "checkedProfileId");

    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static AccountInput read(Map<String, Object> body) {
        return new AccountInput(text(body, "platformId"), (Integer) body.get("version"), text(body, "email"),
                text(body, "name"), text(body, "country"), text(body, "recoveryEmail"), text(body, "phone"),
                text(body, "memo"), (Boolean) body.get("allowNew"), text(body, "accountStatus"),
                text(body, "checkedProfileId"), body.keySet());
    }

    private static String text(Map<String, Object> body, String field) {
        String value = (String) body.get(field);
        return value == null || value.isBlank() ? null : value.strip();
    }

    static ApiProblem invalid(String field) {
        var problem = new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "입력 내용을 확인하세요.");
        problem.body().setProperty("fieldErrors", Map.of(field, "입력값을 확인하세요."));
        return problem;
    }

    static int version(Number value) {
        if (!(value instanceof Integer version) || version < 0) throw invalid("version");
        return version;
    }

    void apply(ManagedAccount account, Instant now) {
        for (var key : supplied) {
            if (!FIELDS.containsKey(key) && !CONTROLS.contains(key)) throw invalid("account");
        }
        if (supplied.contains("email")) account.email = email;
        if (account.email == null) throw invalid("email");
        if (supplied.contains("name")) account.displayName = name;
        if (supplied.contains("country")) account.country = country;
        if (supplied.contains("recoveryEmail")) account.recoveryEmail = recoveryEmail;
        if (supplied.contains("phone")) account.phone = phone;
        if (supplied.contains("memo")) account.memo = memo;
        if (supplied.contains("allowNew")) {
            if (allowNew == null) throw invalid("allowNew");
            account.allowNew = allowNew;
        }
        if (supplied.contains("accountStatus")) {
            if (accountStatus == null || !STATUSES.containsKey(accountStatus)) throw invalid("accountStatus");
            account.accountStatus = accountStatus;
            account.checkedAt = accountStatus.equals("unverified") ? null : now;
            account.checkedProfileId = account.checkedAt == null ? null : checkedProfileId;
        }
    }
}
