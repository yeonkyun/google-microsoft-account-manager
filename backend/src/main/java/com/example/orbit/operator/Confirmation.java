package com.example.orbit.operator;

import java.time.Instant;
import java.time.InstantSource;

import com.example.orbit.shared.ApiProblem;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.context.annotation.SessionScope;

@Component
@SessionScope
public class Confirmation {
    private record Grant(String action, String target, Instant expires) {}

    private final OperatorAccount account;
    private final InstantSource time;
    private Grant grant;

    Confirmation(OperatorAccount account, InstantSource time) {
        this.account = account;
        this.time = time;
    }

    synchronized void issue(String action, String target, String password) {
        grant = null;
        if (!account.reconfirm(password)) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "PASSWORD_INVALID", "운영자 비밀번호를 확인하세요.");
        }
        grant = new Grant(action, target, time.instant().plusSeconds(60));
    }

    public synchronized void discard() {
        grant = null;
    }

    public synchronized void consume(String action, String target) {
        var previous = grant;
        grant = null;
        if (previous == null || !previous.action().equals(action) || !previous.target().equals(target)
                || !time.instant().isBefore(previous.expires())) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "RECONFIRM_REQUIRED", "운영자 본인 확인을 다시 진행하세요.");
        }
    }
}
