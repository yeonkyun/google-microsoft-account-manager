package com.example.orbit.account;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.Validator;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import static com.example.orbit.account.AccountInput.invalid;

@RestController
@RequestMapping("/api/v1/accounts/import")
@Transactional
class AccountImport {
    record Sheet(@NotBlank String platformId, @NotEmpty List<@NotNull Map<String, Object>> rows) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Result(int id, String email, String name, String country, String recoveryEmail, String phone,
                  String memo, String status) {}

    private final AccountRegistry registry;
    private final Validator validator;

    AccountImport(AccountRegistry registry, Validator validator) {
        this.registry = registry;
        this.validator = validator;
    }

    @PostMapping("/preview")
    List<Result> preview(@Valid @RequestBody Sheet sheet) {
        return process(sheet, false);
    }

    @PostMapping
    List<Result> save(@Valid @RequestBody Sheet sheet) {
        return process(sheet, true);
    }

    private boolean validEmail(String value) {
        return value != null && value.lastIndexOf('.') > value.indexOf('@')
                && validator.validateValue(AccountInput.class, "email", value).isEmpty();
    }

    private List<Result> process(Sheet sheet, boolean save) {
        var rows = new LinkedHashMap<Integer, AccountInput>();
        var counts = new HashMap<String, Integer>();
        for (var row : sheet.rows()) {
            var fields = new HashMap<>(row);
            if (!(fields.remove("id") instanceof Integer id) || id < 1 || rows.containsKey(id)) throw invalid("id");
            fields.forEach((key, value) -> {
                if (!AccountInput.FIELDS.containsKey(key)) throw invalid("rows");
                if (value != null && !(value instanceof String)) throw invalid(key);
            });
            fields.put("platformId", sheet.platformId());
            var input = AccountInput.read(fields);
            rows.put(id, input);
            if (input.email() != null) counts.merge(input.email().toLowerCase(Locale.ROOT), 1, Integer::sum);
        }

        registry.lockPlatform(sheet.platformId());
        var existing = new HashSet<String>();
        for (var email : registry.registeredEmails(sheet.platformId())) existing.add(email.strip().toLowerCase(Locale.ROOT));
        var selected = new ArrayList<AccountInput>();
        var results = new ArrayList<Result>();
        rows.forEach((id, row) -> {
            var email = row.email() == null ? "" : row.email();
            var key = email.toLowerCase(Locale.ROOT);
            String status;
            if (!validEmail(email)) status = "계정 이메일 오류";
            else if (existing.contains(key)) status = "이미 등록됨";
            else if (row.recoveryEmail() != null && !validEmail(row.recoveryEmail())) status = "복구 이메일 오류";
            else if (counts.get(key) > 1) status = "중복";
            else if (!save) status = "신규 등록";
            else {
                selected.add(row);
                status = "등록 완료";
            }
            results.add(new Result(id, email, row.name(), row.country(), row.recoveryEmail(), row.phone(), row.memo(), status));
        });
        if (!selected.isEmpty()) registry.importRows(sheet.platformId(), selected);
        return results;
    }
}
