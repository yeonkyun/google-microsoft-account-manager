package com.example.orbit.operator;

import java.security.Principal;
import java.util.List;

import com.example.orbit.operator.Authenticator.Challenge;
import com.example.orbit.shared.ApiProblem;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnWebApplication
@RequestMapping("/api/v1")
class SessionController {
    record Token(String token) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Session(String state, String name, Authenticator.Setup setup) {}
    record Login(@NotBlank @Size(max = 254) String email, @NotBlank @Size(max = 128) String password) {}
    record Verification(@NotNull @Pattern(regexp = "[0-9]{6}") String code) {}

    record Confirm(@NotNull @Pattern(regexp = "erase|export") String action,
                   @NotBlank @Size(max = 255) String target, @NotBlank @Size(max = 128) String password) {}
    record Confirmed(boolean confirmed) {}

    private static final Session ACTIVE = new Session("active", "운영자", null);
    private final Confirmation confirmation;
    private final OperatorAccount account;
    private final Authenticator authenticator;
    private final HttpSessionSecurityContextRepository sessions;

    SessionController(OperatorAccount account, Authenticator authenticator, Confirmation confirmation,
                      HttpSessionSecurityContextRepository sessions) {
        this.confirmation = confirmation;
        this.account = account;
        this.authenticator = authenticator;
        this.sessions = sessions;
    }

    @GetMapping("/csrf")
    Token csrf(CsrfToken token) {
        return new Token(token.getToken());
    }

    @GetMapping("/session")
    Session session(Principal principal, HttpServletRequest request) throws Exception {
        if (principal != null) return ACTIVE;
        var session = request.getSession(false);
        var challenge = session == null ? null : (Challenge) session.getAttribute("challenge");
        if (authenticator.current(challenge)) return new Session("verify", null, authenticator.setup(challenge));
        if (challenge != null) session.invalidate();
        return new Session("anonymous", null, null);
    }

    @PostMapping("/session/confirm")
    Confirmed confirm(@Valid @RequestBody Confirm input) {
        confirmation.issue(input.action(), input.target(), input.password());
        return new Confirmed(true);
    }

    @PostMapping("/session/login")
    Session login(@Valid @RequestBody Login login, HttpServletRequest request) throws Exception {
        if (!account.matches(login.email(), login.password())) {
            throw new ApiProblem(HttpStatus.UNAUTHORIZED, "LOGIN_FAILED", "이메일과 비밀번호를 확인하세요.");
        }
        var challenge = authenticator.begin();
        request.getSession().invalidate();
        request.getSession().setAttribute("challenge", challenge);
        return new Session("verify", null, authenticator.setup(challenge));
    }

    @PostMapping("/session/verify")
    Session verify(@Valid @RequestBody Verification input, HttpSession session,
                   HttpServletRequest request, HttpServletResponse response) throws Exception {
        var challenge = (Challenge) session.getAttribute("challenge");
        if (!authenticator.current(challenge)) {
            if (challenge != null) session.invalidate();
            throw new ApiProblem(HttpStatus.UNAUTHORIZED, "SESSION_EXPIRED", "인증 시간이 지났습니다. 다시 로그인해 주세요.");
        }
        if (!authenticator.verify(challenge, input.code())) {
            throw new ApiProblem(HttpStatus.UNAUTHORIZED, "CODE_INVALID", "인증 앱에서 새 코드를 확인하세요.");
        }
        session.invalidate();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(challenge.operatorId(), null, List.of()));
        SecurityContextHolder.setContext(context);
        sessions.saveContext(context, request, response);
        return ACTIVE;
    }
}
