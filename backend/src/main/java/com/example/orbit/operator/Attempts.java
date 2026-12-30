package com.example.orbit.operator;

import java.time.Instant;
import java.util.function.BooleanSupplier;

import com.example.orbit.shared.ApiProblem;
import org.springframework.http.HttpStatus;

// The single operator's failure count must survive switching sessions.
final class Attempts {
    private Instant reset = Instant.MIN;
    private int failures;

    synchronized boolean check(Instant now, BooleanSupplier valid) {
        if (!now.isBefore(reset)) {
            failures = 0;
            reset = now.plusSeconds(60);
        }
        if (failures >= 5) {
            throw new ApiProblem(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "잠시 후 다시 시도해 주세요.");
        }
        boolean success = valid.getAsBoolean();
        failures = success ? 0 : failures + 1;
        return success;
    }
}
