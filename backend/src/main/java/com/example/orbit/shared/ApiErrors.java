package com.example.orbit.shared;

import java.util.LinkedHashMap;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler
    ProblemDetail problem(ApiProblem error) {
        return error.body();
    }

    @ExceptionHandler
    ProblemDetail invalid(MethodArgumentNotValidException error) {
        var problem = new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "입력 내용을 확인하세요.").body();
        var fields = new LinkedHashMap<String, String>();
        error.getFieldErrors().forEach(field -> fields.putIfAbsent(field.getField(), field.getDefaultMessage()));
        problem.setProperty("fieldErrors", fields);
        return problem;
    }

    @ExceptionHandler
    ProblemDetail upload(MultipartException error) {
        if (error instanceof MaxUploadSizeExceededException) {
            return new ApiProblem(HttpStatus.CONTENT_TOO_LARGE, "INVALID_FILE", "파일은 10 MB까지 첨부할 수 있습니다.").body();
        }
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_FILE", "첨부 파일을 확인하세요.").body();
    }

    @ExceptionHandler
    ProblemDetail fallback(Exception error) {
        if (error instanceof HttpMessageNotReadableException) {
            return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_INPUT", "요청 형식을 확인하세요.").body();
        }
        if (error instanceof ErrorResponse response && response.getStatusCode().is4xxClientError()) {
            var status = HttpStatus.valueOf(response.getStatusCode().value());
            return status == HttpStatus.NOT_FOUND
                    ? new ApiProblem(status, "NOT_FOUND", "요청한 항목이 없습니다.").body()
                    : new ApiProblem(status, "INVALID_INPUT", "요청 형식을 확인하세요.").body();
        }
        return new ApiProblem(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "요청을 처리할 수 없습니다.").body();
    }
}
