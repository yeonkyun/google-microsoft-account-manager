package com.example.orbit;

import java.time.InstantSource;

import com.example.orbit.operator.OperatorAccount;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;
import org.springframework.context.annotation.Bean;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class OrbitApplication {
    public static void main(String[] args) {
        if (args.length == 1 && args[0].equals("create-operator")) {
            try (var app = SpringApplication.run(OrbitApplication.class, "--spring.main.web-application-type=none")) {
                app.getBean(OperatorAccount.class).provision(System.console());
            }
        } else {
            SpringApplication.run(OrbitApplication.class, args);
        }
    }

    @Bean
    InstantSource systemTime() {
        return InstantSource.system();
    }
}
