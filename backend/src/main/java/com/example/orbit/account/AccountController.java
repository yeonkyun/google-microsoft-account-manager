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
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import static com.example.orbit.account.AccountInput.FIELDS;

@RestController
@RequestMapping("/api/v1/accounts")
@Transactional
class AccountController {
    record View(@JsonUnwrapped AccountSearch.Row account, String country, String recoveryEmail,
                String phone, String memo, AccountRegistry.Family family, List<AccountRegistry.Workspace> workspaces) {}
    record Copy(@NotBlank String field) {}
    record Recorded(boolean recorded) {}

    private final AccountRegistry registry;
    private final Activity activity;

    AccountController(AccountRegistry registry, Activity activity) {
        this.registry = registry;
        this.activity = activity;
    }

    private View view(ManagedAccount account) {
        var membership = registry.memberships(List.of(account.id)).get(account.id);
        if (membership == null) throw new ApiProblem(HttpStatus.NOT_FOUND, "ACCOUNT_NOT_FOUND", "계정을 찾을 수 없습니다.");
        return new View(AccountSearch.Row.of(account, membership), account.country, account.recoveryEmail,
                account.phone, account.memo, registry.family(account.id), registry.workspaces(account.id));
    }

    @PostMapping
    ResponseEntity<View> create(@Valid @RequestBody AccountInput input) {
        var account = registry.create(input);
        return ResponseEntity.created(URI.create("/api/v1/accounts/" + account.id)).body(view(account));
    }

    @PatchMapping("/{id}")
    View update(@PathVariable long id, @Valid @RequestBody AccountInput input) {
        return view(registry.update(id, input));
    }

    @GetMapping("/{id}")
    @Transactional(isolation = Isolation.REPEATABLE_READ)
    View detail(@PathVariable long id) {
        var account = registry.find(id);
        activity.account(account.provider, id, "관리 계정", "조회");
        return view(account);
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
