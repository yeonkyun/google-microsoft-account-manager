package com.example.orbit;

import java.time.Instant;
import java.time.InstantSource;
import java.util.List;
import java.util.Locale;

import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

public final class TestDatabase {
    String setupKey;

    static ConfigurableApplicationContext start() {
        return start(BootstrapTest.class);
    }

    public static ConfigurableApplicationContext start(Class<?> owner) {
        return start(owner, true);
    }

    static ConfigurableApplicationContext start(Class<?> owner, boolean web, Class<?>... additional) {
        String schema = owner.getSimpleName().toLowerCase(Locale.ROOT);
        String db = url(System.getenv("ORBIT_TEST_PORT")) + "?currentSchema=" + schema;
        var application = new SpringApplication(OrbitApplication.class, TestDatabase.class);
        application.addPrimarySources(List.of(additional));
        return application.run("--server.port=0",
                "--spring.main.web-application-type=" + (web ? "servlet" : "none"),
                "--spring.datasource.url=" + db, "--spring.flyway.url=" + db,
                "--spring.flyway.user=orbit", "--spring.flyway.password=${spring.datasource.password}",
                "--spring.flyway.default-schema=" + schema);
    }

    @Bean
    @Primary
    TestTime testTime() {
        return new TestTime();
    }

    static class TestTime implements InstantSource {
        private Instant now = Instant.parse("2026-01-01T00:00:00Z");

        @Override
        public Instant instant() {
            return now;
        }

        void advance(long seconds) {
            now = now.plusSeconds(seconds);
        }
    }

    static String url(String port) {
        if (port == null || !port.matches("[0-9]{1,5}")) {
            throw new IllegalStateException("격리된 PostgreSQL에서 테스트하려면 ./check.sh를 실행하세요.");
        }
        return "jdbc:postgresql://127.0.0.1:" + port + "/postgres";
    }
}
