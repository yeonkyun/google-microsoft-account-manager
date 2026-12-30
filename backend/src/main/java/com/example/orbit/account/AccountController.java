package com.example.orbit.account;

import java.net.URI;
import java.util.List;

import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import static com.example.orbit.account.AccountInput.FIELDS;

@RestController
@RequestMapping("/api/v1/accounts")
@Transactional
class AccountController {
    record View(@JsonUnwrapped AccountSearch.Row account, String country, String recoveryEmail,
                String phone, String memo, Object family, List<?> workspaces) {
        static View of(ManagedAccount account) {
            return new View(AccountSearch.Row.of(account), account.country, account.recoveryEmail,
                    account.phone, account.memo, null, List.of());
        }
    }
    record Copy(@NotBlank String field) {}
    record Recorded(boolean recorded) {}

    private final AccountRegistry registry;
    private final Activity activity;

    AccountController(AccountRegistry registry, Activity activity) {
        this.registry = registry;
        this.activity = activity;
    }

    @PostMapping
    ResponseEntity<View> create(@Valid @RequestBody AccountInput input) {
        var account = registry.create(input);
        return ResponseEntity.created(URI.create("/api/v1/accounts/" + account.id)).body(View.of(account));
    }

    @PatchMapping("/{id}")
    View update(@PathVariable long id, @Valid @RequestBody AccountInput input) {
        return View.of(registry.update(id, input));
    }

    @GetMapping("/{id}")
    View detail(@PathVariable long id) {
        var account = registry.find(id);
        activity.account(account.provider, id, "관리 계정", "조회");
        return View.of(account);
    }

    @PostMapping("/{id}/copy")
    Recorded copy(@PathVariable long id, @Valid @RequestBody Copy copy) {
        var account = registry.find(id);
        var item = FIELDS.get(copy.field());
        if (item == null) throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_FIELD", "기록할 항목을 확인하세요.");
        activity.account(account.provider, id, item, "복사");
        return new Recorded(true);
    }
}
