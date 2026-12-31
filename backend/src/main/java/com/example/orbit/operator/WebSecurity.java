package com.example.orbit.operator;

import java.io.IOException;

import com.example.orbit.shared.ApiProblem;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import tools.jackson.databind.ObjectMapper;

import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.HEAD;
import static org.springframework.http.HttpMethod.POST;

@Configuration
@ConditionalOnWebApplication
class WebSecurity implements WebMvcConfigurer {
    private static final String[] PAGES = {
            "/", "/login", "/menu", "/search", "/tasks", "/quotes", "/cash", "/activity", "/guide", "/profiles",
            "/settings", "/settings/reminders", "/settings/renewal-message", "/settings/channels", "/settings/platforms",
            "/accounts", "/accounts/{id:[\\w-]+}", "/accounts/{id:[\\w-]+}/edit",
            "/buyers", "/buyers/{id:[\\w-]+}", "/groups", "/groups/{id:[\\w-]+}",
            "/plans", "/plans/new", "/plans/{id:[\\w-]+}/edit",
            "/subscriptions", "/subscriptions/{id:[\\w-]+}", "/subscriptions/{id:[\\w-]+}/edit"
    };
    private static final String[] FILES = {"/*.*", "/assets/**"};
    private final ObjectMapper json;

    WebSecurity(ObjectMapper json) {
        this.json = json;
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        for (String page : PAGES) {
            registry.addViewController(page).setViewName("forward:/index.html");
        }
    }

    @Bean
    HttpSessionSecurityContextRepository sessions() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, HttpSessionSecurityContextRepository sessions) {
        return http.authorizeHttpRequests(auth -> auth
                        .requestMatchers(GET, PAGES).permitAll()
                        .requestMatchers(HEAD, PAGES).permitAll()
                        .requestMatchers(GET, FILES).permitAll()
                        .requestMatchers(HEAD, FILES).permitAll()
                        .requestMatchers(GET, "/api/v1/csrf", "/api/v1/session").permitAll()
                        .requestMatchers(POST, "/api/v1/session/login", "/api/v1/session/verify").permitAll()
                        .anyRequest().authenticated())
                .securityContext(context -> context.securityContextRepository(sessions))
                .logout(logout -> logout.logoutUrl("/api/v1/session/logout").deleteCookies("JSESSIONID")
                        .logoutSuccessHandler((req, res, auth) -> res.setStatus(HttpServletResponse.SC_NO_CONTENT)))
                .requestCache(cache -> cache.disable())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((req, res, ex) ->
                                reject(res, HttpStatus.UNAUTHORIZED, "AUTH_REQUIRED", "운영자 로그인이 필요합니다."))
                        .accessDeniedHandler((req, res, ex) -> {
                            if (ex instanceof CsrfException) {
                                reject(res, HttpStatus.FORBIDDEN, "CSRF_INVALID", "요청 유효성을 확인할 수 없습니다.");
                            } else {
                                reject(res, HttpStatus.FORBIDDEN, "ACCESS_DENIED", "접근 권한이 없습니다.");
                            }
                        }))
                .build();
    }

    private void reject(HttpServletResponse response, HttpStatus status, String code, String detail) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        json.writeValue(response.getOutputStream(), new ApiProblem(status, code, detail).body());
    }
}
