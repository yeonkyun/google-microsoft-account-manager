package com.example.orbit.shared;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

public final class ApiProblem extends RuntimeException {
    private final ProblemDetail problem;

    public ApiProblem(HttpStatus status, String code, String detail) {
        super(detail);
        problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setProperty("code", code);
    }

    public ProblemDetail body() {
        return problem;
    }
}
