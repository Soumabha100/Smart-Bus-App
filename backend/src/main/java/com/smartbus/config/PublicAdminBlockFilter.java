package com.smartbus.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Reserves /admin and /api/v1/admin on the public backend and rejects every request
 * with a plain 404 before any authentication, SPA fallback, or controller executes.
 */
@Component
public class PublicAdminBlockFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        String uri = request.getRequestURI();
        if (isReservedAdminPath(uri)) {
            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
            response.setContentType("application/json");
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write(
                "{\"status\":404,\"error\":\"Not Found\",\"message\":\"Requested resource was not found\"}"
            );
            return;
        }
        filterChain.doFilter(request, response);
    }

    private boolean isReservedAdminPath(String uri) {
        if (uri == null) {
            return false;
        }
        return uri.equals("/admin")
            || uri.startsWith("/admin/")
            || uri.equals("/api/v1/admin")
            || uri.startsWith("/api/v1/admin/");
    }
}
