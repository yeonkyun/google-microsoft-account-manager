package com.example.orbit;

import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;

final class TestDatabase {
    static ConfigurableApplicationContext start() {
        return SpringApplication.run(OrbitApplication.class, "--server.port=0",
                "--spring.datasource.url=" + url(System.getenv("ORBIT_TEST_PORT")));
    }

    static String url(String port) {
        if (port == null || !port.matches("[0-9]{1,5}")) {
            throw new IllegalStateException("격리된 PostgreSQL에서 테스트하려면 ./check.sh를 실행하세요.");
        }
        return "jdbc:postgresql://127.0.0.1:" + port + "/postgres";
    }
}
