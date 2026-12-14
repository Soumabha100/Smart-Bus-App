package com.smartbus.admin.web;

import com.smartbus.common.exception.ResourceNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseBody;

import java.util.List;
import java.util.Set;

/**
 * Serves the isolated compiled One Go Bus Admin SPA exclusively from classpath:/admin-static/.
 * Validates allowed SPA paths and strictly refuses to serve HTML fallback for unknown /api/ paths.
 */
@Controller
public class AdminSpaController {

    private static final List<String> ALLOWED_SPA_PREFIXES = List.of(
        "/admin",
        "/admin/login",
        "/admin/services",
        "/admin/operators",
        "/admin/routes",
        "/admin/stops",
        "/admin/cities",
        "/admin/tables",
        "/admin/checks",
        "/admin/fields",
        "/admin/schema",
        "/admin/activity"
    );

    private static final Set<String> EXACT_ROOTS = Set.of("/admin", "/admin/");

    @GetMapping({"/admin", "/admin/"})
    public ResponseEntity<Resource> serveRootSpa() {
        return serveAdminHtml();
    }

    @GetMapping("/admin/assets/**")
    @ResponseBody
    public ResponseEntity<Resource> serveAsset(HttpServletRequest request) {
        String uri = request.getRequestURI();
        String relPath = uri.substring("/admin/".length());
        if (relPath.contains("..") || relPath.contains("\\")) {
            throw new ResourceNotFoundException("Asset not found");
        }
        Resource resource = new ClassPathResource("admin-static/" + relPath);
        if (!resource.exists() || !resource.isReadable()) {
            throw new ResourceNotFoundException("Asset not found");
        }

        MediaType type = resolveMediaType(relPath);
        return ResponseEntity.ok()
            .contentType(type)
            .header(HttpHeaders.CACHE_CONTROL, "public, max-age=31536000, immutable")
            .body(resource);
    }

    @GetMapping("/admin/{*rest}")
    public ResponseEntity<Resource> serveSpaRoute(HttpServletRequest request) {
        String uri = request.getRequestURI();
        if (uri == null || uri.startsWith("/api/") || uri.contains("..")) {
            throw new ResourceNotFoundException("Requested admin resource not found");
        }
        if (uri.equals("/admin/favicon.svg")) {
            Resource svg = new ClassPathResource("admin-static/favicon.svg");
            if (svg.exists()) {
                return ResponseEntity.ok().contentType(MediaType.valueOf("image/svg+xml")).body(svg);
            }
            throw new ResourceNotFoundException("Asset not found");
        }
        if (uri.contains(".")) {
            throw new ResourceNotFoundException("Requested asset not found");
        }
        if (EXACT_ROOTS.contains(uri) || ALLOWED_SPA_PREFIXES.stream().anyMatch(uri::startsWith)) {
            return serveAdminHtml();
        }
        throw new ResourceNotFoundException("Unknown admin UI route: " + uri);
    }

    private ResponseEntity<Resource> serveAdminHtml() {
        Resource index = new ClassPathResource("admin-static/index.html");
        if (!index.exists()) {
            index = new ClassPathResource("admin-static/admin.html");
        }
        if (!index.exists()) {
            throw new ResourceNotFoundException(
                "Admin UI bundle missing. Build with: npm --prefix frontend run build:admin"
            );
        }
        return ResponseEntity.ok()
            .contentType(MediaType.TEXT_HTML)
            .header(HttpHeaders.CACHE_CONTROL, "no-store, max-age=0")
            .body(index);
    }

    private MediaType resolveMediaType(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) {
            return MediaType.valueOf("application/javascript");
        }
        if (lower.endsWith(".css")) {
            return MediaType.valueOf("text/css");
        }
        if (lower.endsWith(".svg")) {
            return MediaType.valueOf("image/svg+xml");
        }
        if (lower.endsWith(".webp")) {
            return MediaType.valueOf("image/webp");
        }
        if (lower.endsWith(".png")) {
            return MediaType.IMAGE_PNG;
        }
        if (lower.endsWith(".woff2")) {
            return MediaType.valueOf("font/woff2");
        }
        return MediaType.APPLICATION_OCTET_STREAM;
    }
}
