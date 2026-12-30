package com.example.orbit.billing;

import java.util.function.Supplier;

import com.example.orbit.shared.ApiProblem;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Service
public class RequestLog {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    RequestLog(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional
    public <T> ResponseEntity<T> once(String operation, String key, Object input, Class<T> type, Supplier<T> action) {
        if (key == null || key.isBlank() || key.length() > 200) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "REQUEST_KEY", "저장 요청 키를 확인하세요.");
        }
        long operator = Long.parseLong(SecurityContextHolder.getContext().getAuthentication().getName());
        var request = json.writeValueAsString(input);
        // 같은 키의 동시 요청은 먼저 시작한 거래의 커밋이나 롤백을 기다린다.
        if (jdbc.update("""
                INSERT INTO request_log (operator_id, operation, request_key, fingerprint)
                VALUES (?, ?, ?, sha256(convert_to(?, 'UTF8'))) ON CONFLICT DO NOTHING
                """, operator, operation, key, request) == 0) {
            var saved = jdbc.queryForList("""
                    SELECT response FROM request_log WHERE operator_id = ? AND operation = ? AND request_key = ?
                    AND fingerprint = sha256(convert_to(?, 'UTF8'))
                    """, String.class, operator, operation, key, request);
            if (saved.isEmpty()) {
                throw new ApiProblem(HttpStatus.CONFLICT, "REQUEST_KEY_REUSED", "다른 내용으로 저장한 요청입니다. 기존 기록을 확인하세요.");
            }
            return ResponseEntity.ok(json.readValue(saved.getFirst(), type));
        }
        var result = action.get();
        jdbc.update("""
                UPDATE request_log SET response = ?::jsonb WHERE operator_id = ? AND operation = ? AND request_key = ?
                """, json.writeValueAsString(result), operator, operation, key);
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }
}
