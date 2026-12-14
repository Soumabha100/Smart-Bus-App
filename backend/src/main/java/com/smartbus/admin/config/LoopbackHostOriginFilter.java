package com.smartbus.admin.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.InetAddress;
import java.util.List;
import java.util.Set;

/**
 * First-line network boundary filter for local admin HTTP listener:
 * 1. Rejects non-loopback peer IP addresses.
 * 2. Rejects any reverse-proxy forwarding headers (X-Forwarded-*, Forwarded, X-Real-IP).
 * 3. Validates exact Host authority (including expected port).
 * 4. Validates exact Origin on unsafe browser requests.
 */
@Component
public class LoopbackHostOriginFilter extends OncePerRequestFilter {

    private static final List<String> FORWARDED_HEADERS = List.of(
        "X-Forwarded-For",
        "X-Forwarded-Host",
        "X-Forwarded-Proto",
        "X-Forwarded-Port",
        "Forwarded",
        "X-Real-IP"
    );

    private static final Set<String> UNSAFE_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");

    private final Environment env;

    public LoopbackHostOriginFilter(Environment env) {
        this.env = env;
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        if (!isLoopbackPeer(request.getRemoteAddr())) {
            reject(response, "Non-loopback client peer rejected");
            return;
        }

        for (String header : FORWARDED_HEADERS) {
            if (request.getHeader(header) != null) {
                reject(response, "Forwarded proxy requests are prohibited for local admin");
                return;
            }
        }

        int port = resolveServerPort(request);
        String expectedAuthority = buildExpectedHostAuthority(port);
        String hostHeader = request.getHeader("Host");
        if (hostHeader == null || !hostHeader.equalsIgnoreCase(expectedAuthority)) {
            reject(response, "Unexpected Host authority");
            return;
        }

        boolean sslEnabled = Boolean.parseBoolean(env.getProperty("server.ssl.enabled", "false"));
        String expectedOrigin = (sslEnabled ? "https://" : "http://") + expectedAuthority;

        if (UNSAFE_METHODS.contains(request.getMethod())) {
            String origin = request.getHeader("Origin");
            if (origin == null || !origin.equalsIgnoreCase(expectedOrigin)) {
                reject(response, "Missing or untrusted Origin header");
                return;
            }
        } else {
            String origin = request.getHeader("Origin");
            if (origin != null && !origin.equalsIgnoreCase(expectedOrigin)) {
                reject(response, "Cross-origin read rejected");
                return;
            }
        }

        applySecurityHeaders(response, request.getRequestURI());
        filterChain.doFilter(request, response);
    }

    private boolean isLoopbackPeer(String remoteAddr) {
        if (remoteAddr == null || remoteAddr.isBlank()) {
            return false;
        }
        try {
            return InetAddress.getByName(remoteAddr).isLoopbackAddress();
        } catch (Exception ex) {
            return false;
        }
    }

    private int resolveServerPort(HttpServletRequest request) {
        String propPort = env.getProperty("server.port", "8443");
        try {
            int parsed = Integer.parseInt(propPort);
            return parsed > 0 ? parsed : request.getLocalPort();
        } catch (NumberFormatException ex) {
            return request.getLocalPort();
        }
    }

    private String buildExpectedHostAuthority(int port) {
        String address = env.getProperty("server.address", "127.0.0.1").trim();
        if (address.contains(":") && !address.startsWith("[")) {
            return "[" + address + "]:" + port;
        }
        return address + ":" + port;
    }

    private void applySecurityHeaders(HttpServletResponse response, String uri) {
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        );
        if (uri != null && uri.startsWith("/api/")) {
            response.setHeader("Cache-Control", "no-store, max-age=0");
            response.setHeader("Pragma", "no-cache");
        }
    }

    private void reject(HttpServletResponse response, String reason) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(
            "{\"status\":403,\"error\":\"Forbidden\",\"message\":\"" + reason + "\"}"
        );
    }
}
