package com.smartbus.admin.auth;

import com.smartbus.admin.config.LocalAdminProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin/auth")
public class AdminAuthController {

    public record AdminLoginRequest(
        @NotBlank(message = "Username is required") @Size(max = 64) String username,
        @NotBlank(message = "Password is required") @Size(max = 128) String password
    ) {}

    public record AdminSessionUserDto(
        String userId,
        String username,
        String displayName,
        AdminRole role,
        String installationId,
        String dbTargetLabel,
        String dbTargetMode,
        Instant sessionExpiresAt
    ) {}

    public record AdminReauthRequest(
        @NotBlank(message = "Password is required") String password,
        @NotBlank(message = "Action scope is required") String actionScope,
        @NotBlank(message = "Target key is required") String targetKey
    ) {}

    public record AdminReauthResponse(String reauthToken, Instant expiresAt) {}

    private final AdminAuthService authService;
    private final LocalAdminProperties props;
    private final Environment env;

    public AdminAuthController(
        AdminAuthService authService,
        LocalAdminProperties props,
        Environment env
    ) {
        this.authService = authService;
        this.props = props;
        this.env = env;
    }

    @GetMapping("/csrf")
    public ResponseEntity<Map<String, String>> csrf(CsrfToken csrfToken) {
        return ResponseEntity.ok(Map.of(
            "headerName", csrfToken.getHeaderName(),
            "token", csrfToken.getToken()
        ));
    }

    @PostMapping("/login")
    public ResponseEntity<AdminSessionUserDto> login(
        @Valid @RequestBody AdminLoginRequest request,
        HttpServletRequest httpRequest
    ) {
        String correlationId = String.valueOf(httpRequest.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        AdminAuthService.LoginOutcome outcome = authService.login(
            request.username(),
            request.password(),
            correlationId
        );

        boolean sslEnabled = Boolean.parseBoolean(env.getProperty("server.ssl.enabled", "false"));
        ResponseCookie cookie = ResponseCookie.from(AdminJwtProvider.resolveCookieName(sslEnabled), outcome.token().compactJwt())
            .httpOnly(true)
            .secure(sslEnabled)
            .sameSite("Strict")
            .path("/")
            .maxAge(props.getTokenExpirationSeconds())
            .build();

        AdminPrincipal p = outcome.principal();
        AdminSessionUserDto body = new AdminSessionUserDto(
            p.userId().toString(),
            p.username(),
            p.displayName(),
            p.role(),
            p.installationId(),
            outcome.targetLabel(),
            outcome.targetMode(),
            outcome.token().expiresAt()
        );

        return ResponseEntity.ok()
            .header(HttpHeaders.SET_COOKIE, cookie.toString())
            .body(body);
    }

    @GetMapping("/me")
    public ResponseEntity<AdminSessionUserDto> me(@AuthenticationPrincipal AdminPrincipal principal) {
        return ResponseEntity.ok(new AdminSessionUserDto(
            principal.userId().toString(),
            principal.username(),
            principal.displayName(),
            principal.role(),
            principal.installationId(),
            props.getDb().resolvedSafeTargetLabel(),
            props.getDb().getTargetMode(),
            null
        ));
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, String>> logout(
        @AuthenticationPrincipal AdminPrincipal principal,
        HttpServletRequest httpRequest,
        CsrfToken newToken
    ) {
        String correlationId = String.valueOf(httpRequest.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        authService.logout(principal, correlationId);

        boolean sslEnabled = Boolean.parseBoolean(env.getProperty("server.ssl.enabled", "false"));
        ResponseCookie clearCookie = ResponseCookie.from(AdminJwtProvider.resolveCookieName(sslEnabled), "")
            .httpOnly(true)
            .secure(sslEnabled)
            .sameSite("Strict")
            .path("/")
            .maxAge(0)
            .build();

        return ResponseEntity.ok()
            .header(HttpHeaders.SET_COOKIE, clearCookie.toString())
            .body(Map.of(
                "status", "signed_out",
                "csrfToken", newToken != null ? newToken.getToken() : ""
            ));
    }

    @PostMapping("/reauth")
    public ResponseEntity<AdminReauthResponse> reauth(
        @AuthenticationPrincipal AdminPrincipal principal,
        @Valid @RequestBody AdminReauthRequest request,
        HttpServletRequest httpRequest
    ) {
        String correlationId = String.valueOf(httpRequest.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        AdminAuthService.ReauthResult res = authService.issueReauthToken(
            principal,
            request.password(),
            request.actionScope().trim(),
            request.targetKey().trim(),
            correlationId
        );
        return ResponseEntity.ok(new AdminReauthResponse(res.reauthToken(), res.expiresAt()));
    }
}
