package com.smartbus.admin.config;

import com.smartbus.admin.auth.AdminAuthenticationFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;

/**
 * Isolated Spring Security filter chain strictly for One Go Bus Admin.
 * Enforces SPA CSRF on cookie-authenticated mutations (including login/logout),
 * disables CORS, and rejects unauthenticated requests cleanly with JSON 401/403.
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class AdminSecurityConfig {

    private final LoopbackHostOriginFilter loopbackHostOriginFilter;
    private final AdminAuthenticationFilter adminAuthenticationFilter;
    private final Environment env;

    public AdminSecurityConfig(
        LoopbackHostOriginFilter loopbackHostOriginFilter,
        AdminAuthenticationFilter adminAuthenticationFilter,
        Environment env
    ) {
        this.loopbackHostOriginFilter = loopbackHostOriginFilter;
        this.adminAuthenticationFilter = adminAuthenticationFilter;
        this.env = env;
    }

    @Bean
    public SecurityFilterChain adminFilterChain(HttpSecurity http) throws Exception {
        boolean sslEnabled = Boolean.parseBoolean(env.getProperty("server.ssl.enabled", "false"));
        CookieCsrfTokenRepository csrfRepo = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepo.setCookiePath("/");
        csrfRepo.setCookieCustomizer(cookie -> cookie.sameSite("Strict").secure(sslEnabled));

        CsrfTokenRequestAttributeHandler requestHandler = new CsrfTokenRequestAttributeHandler();
        requestHandler.setCsrfRequestAttributeName(null);

        http
            .cors(AbstractHttpConfigurer::disable)
            .csrf(csrf -> csrf
                .csrfTokenRepository(csrfRepo)
                .csrfTokenRequestHandler(requestHandler)
            )
            .sessionManagement(session ->
                session.sessionCreationPolicy(SessionCreationPolicy.STATELESS)
            )
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((req, res, authEx) -> {
                    res.setStatus(HttpStatus.UNAUTHORIZED.value());
                    res.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    res.getWriter().write(
                        "{\"status\":401,\"error\":\"Unauthorized\",\"message\":\"Authentication required\"}"
                    );
                })
                .accessDeniedHandler((req, res, deniedEx) -> {
                    res.setStatus(HttpStatus.FORBIDDEN.value());
                    res.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    res.getWriter().write(
                        "{\"status\":403,\"error\":\"Forbidden\",\"message\":\"Insufficient permissions or invalid CSRF token\"}"
                    );
                })
            )
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.GET, "/admin", "/admin/", "/admin/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/admin/auth/csrf").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/admin/auth/login").permitAll()
                .requestMatchers("/api/v1/admin/**").authenticated()
                .anyRequest().denyAll()
            )
            .addFilterBefore(loopbackHostOriginFilter, CsrfFilter.class)
            .addFilterBefore(adminAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }
}
