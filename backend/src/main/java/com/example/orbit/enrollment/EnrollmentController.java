package com.example.orbit.enrollment;

import java.time.LocalDate;
import java.util.List;

import com.example.orbit.account.AccountRegistry;
import com.example.orbit.billing.Bills;
import com.example.orbit.billing.Payments;
import com.example.orbit.billing.Quote;
import com.example.orbit.billing.RequestLog;
import com.example.orbit.buyer.Buyers;
import com.example.orbit.group.Members;
import com.example.orbit.shared.ApiProblem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
class EnrollmentController {
    record Input(@NotBlank String platformId, @NotBlank String groupId, Object version, String buyerId, Object confirmed,
                 String memberId, Object newSeat, @Valid Buyers.Contact contact, @NotBlank @Size(max = 80) String payer,
                 @NotNull @Email @Size(max = 254) String email, @NotEmpty List<@NotNull @Valid Quote> lines,
                 @Valid Payments.Receipt payment) {}
    record Saved(String id, boolean unassigned) {}

    private final AccountRegistry registry;
    private final Buyers buyers;
    private final Members members;
    private final Bills bills;
    private final Payments payments;
    private final RequestLog requests;

    EnrollmentController(AccountRegistry registry, Buyers buyers, Members members, Bills bills, Payments payments, RequestLog requests) {
        this.registry = registry;
        this.buyers = buyers;
        this.members = members;
        this.bills = bills;
        this.payments = payments;
        this.requests = requests;
    }

    @PostMapping("/api/v1/enrollments")
    ResponseEntity<Saved> create(@Valid @RequestBody Input input,
                                 @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return requests.once("enrollment", key, input, Saved.class, () -> enroll(input));
    }

    private Saved enroll(Input input) {
        var provider = input.platformId();
        var family = input.groupId();
        var payer = input.payer().strip();
        var email = input.email().strip();
        var id = input.buyerId();
        boolean invalidBuyer = id == null ? input.contact() == null || input.memberId() != null : input.contact() != null;
        if (!(input.version() instanceof Integer version) || version < 0 || payer.contains("\0")
                || invalidBuyer || input.newSeat() != null && !(input.newSeat() instanceof Boolean)
                || !email.isEmpty() && email.lastIndexOf('.') <= email.indexOf('@')) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "구매자, 관리 계정, 초대 이메일을 확인하세요.");
        }
        var lines = input.lines();
        long total = Quote.total(lines);
        registry.lockPlatform(provider);
        if (!Boolean.TRUE.equals(input.confirmed()) && (id != null || members.knownAddress(provider, email, null))) {
            throw new ApiProblem(HttpStatus.CONFLICT, "CHECK_BUYER", "기존 구매자와 초대 기록을 먼저 대조하세요.");
        }
        var existing = id == null ? null : buyers.existing(provider, id);
        long slot = members.candidate(provider, family, version, email, id, input.memberId(), Boolean.TRUE.equals(input.newSeat()),
                LocalDate.parse(lines.getFirst().start()), lines.stream().map(Quote::subscriptionId).toList());
        boolean unassigned = !bills.current(family, lines) || slot == 0;
        if (unassigned && input.payment() == null) {
            if (slot == 0) throw new ApiProblem(HttpStatus.CONFLICT, "SEAT_TAKEN", "자리나 가입 정보가 변경되었습니다. 배정을 확인하세요.");
            throw new ApiProblem(HttpStatus.CONFLICT, "QUOTE_CHANGED", "금액 또는 제공 기한이 바뀌었습니다. 다시 계산하세요.");
        }

        var buyer = existing == null ? buyers.register(provider, payer, input.contact()) : existing;
        String bill = null;
        if (!unassigned) {
            var assignment = input.memberId() == null
                    ? members.assign(provider, family, slot, buyer.id(), buyer.label(), email) : input.memberId();
            bill = bills.create(provider, buyer.id(), family, assignment, lines);
        }
        if (input.payment() != null) payments.receive(buyer.id(), bill, total, payer, input.payment());
        buyers.changed(buyer, "구매자", unassigned ? "미배정 입금 확인" : input.payment() == null ? "신청 등록" : "신청 등록 및 입금 확인");
        return new Saved(buyer.id(), unassigned);
    }
}
