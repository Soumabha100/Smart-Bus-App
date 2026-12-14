package com.smartbus.admin.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.env.Environment;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/**
 * Authenticates admin requests exclusively from the host-only __Host-onego_admin HttpOnly cookie.
 * Rejects header/query/passenger tokens cleanly and verifies active DB session state every request.
 */
@Component
public class AdminAuthenticationFilter extends OncePerRequestFilter {

    public static final String CORRELATION_ATTR = "adminCorrelationId";

    private final AdminJwtProvider jwtProvider;
    private final AdminAuthService authService;
    private final Environment env;

    public AdminAuthenticationFilter(AdminJwtProvider jwtProvider, AdminAuthService authService, Environment env) {
        this.jwtProvider = jwtProvider;
        this.authService = authService;
        this.env = env;
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        String correlationId = UUID.randomUUID().toString();
        request.setAttribute(CORRELATION_ATTR, correlationId);
        response.setHeader("X-Correlation-Id", correlationId);

        boolean sslEnabled = Boolean.parseBoolean(env.getProperty("server.ssl.enabled", "false"));
        String cookieJwt = extractCookie(request, AdminJwtProvider.resolveCookieName(sslEnabled));
        if (cookieJwt != null && !cookieJwt.isBlank()) {
            try {
                AdminJwtProvider.ParsedAdminClaims claims = jwtProvider.parseAndVerify(cookieJwt);
                authService.verifyActiveSession(claims).ifPresent(principal -> {
                    var authorities = List.of(
                        new SimpleGrantedAuthority("ROLE_" + principal.role().name())
                    );
                    var auth = new UsernamePasswordAuthenticationToken(principal, null, authorities);
                    SecurityContextHolder.getContext().setAuthentication(auth);
                });
            } catch (Exception ex) {
                SecurityContextHolder.clearContext();
            }
        }

        filterChain.doFilter(request, response);
    }

    private String extractCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }
}
