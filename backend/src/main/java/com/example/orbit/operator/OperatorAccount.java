package com.example.orbit.operator;

import java.io.Console;
import java.nio.CharBuffer;
import java.time.InstantSource;
import java.util.Arrays;
import java.util.Locale;
import java.util.function.Predicate;

import jakarta.validation.Validator;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class OperatorAccount {
    private record Registration(@Email @NotBlank @Size(max = 254) String email,
                                @NotBlank @Size(min = 12, max = 128) CharSequence password) {}

    private final JdbcTemplate jdbc;
    private final Validator validator;
    private final InstantSource time;
    private final Attempts attempts = new Attempts();
    private final Pbkdf2PasswordEncoder passwords = new Pbkdf2PasswordEncoder("", 16, 600_000,
            Pbkdf2PasswordEncoder.SecretKeyFactoryAlgorithm.PBKDF2WithHmacSHA256);

    OperatorAccount(JdbcTemplate jdbc, Validator validator, InstantSource time) {
        this.jdbc = jdbc;
        this.validator = validator;
        this.time = time;
    }

    public void provision(Console console) {
        if (console == null) throw new IllegalStateException("운영자 생성은 대화형 터미널에서 실행하세요.");
        String email = console.readLine("운영자 이메일: ");
        char[] password = console.readPassword("비밀번호 (12~128자): ");
        if (email == null || password == null) throw new IllegalStateException("입력이 취소됐습니다.");
        try {
            create(email, CharBuffer.wrap(password));
            console.printf("운영자를 등록했습니다. 첫 로그인에서 인증 앱을 연결하세요.%n");
        } finally {
            Arrays.fill(password, '\0');
        }
    }

    public void create(String email, CharSequence password) {
        String normalized = email.strip().toLowerCase(Locale.ROOT);
        if (!validator.validate(new Registration(normalized, password)).isEmpty()) {
            throw new IllegalArgumentException("이메일과 비밀번호 길이(12~128자)를 확인하세요.");
        }
        if (jdbc.update("INSERT INTO operator_user (email, password_hash) VALUES (?, ?) ON CONFLICT DO NOTHING",
                normalized, passwords.encode(password)) == 0) {
            throw new IllegalStateException("이미 등록된 운영자가 있습니다.");
        }
    }

    boolean matches(String email, String password) {
        return check(password, stored -> stored.equalsIgnoreCase(email.strip()));
    }

    boolean reconfirm(String password) {
        return check(password, stored -> true);
    }

    private boolean check(String password, Predicate<String> emailMatches) {
        return attempts.check(time.instant(), () -> jdbc.query("SELECT email, password_hash FROM operator_user",
                (rs, row) -> passwords.matches(password, rs.getString("password_hash"))
                        && emailMatches.test(rs.getString("email")))
                .contains(true));
    }
}
