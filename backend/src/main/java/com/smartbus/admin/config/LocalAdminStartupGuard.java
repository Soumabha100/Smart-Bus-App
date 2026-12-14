package com.smartbus.admin.config;

import io.jsonwebtoken.io.Decoders;
import jakarta.annotation.PostConstruct;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Fail-closed startup guard preventing One Go Bus Admin from ever booting under deployment
 * profiles, wildcard binds, insecure transport, weak/shared JWT keys, or unknown DB targets.
 */
@Component
public class LocalAdminStartupGuard {

    private static final Set<String> DISALLOWED_PROFILES = Set.of(
        "prod", "production", "staging", "stage", "render", "railway", "cloud", "docker", "k8s", "kubernetes"
    );
    private static final Set<String> PUBLIC_DEFAULT_KEY_FINGERPRINTS = Set.of(
        "404E635266556A586E3272357538782F413F4428472B4B6250645367566B5970",
        "replace_with_48_random_base64_bytes"
    );

    private final Environment env;
    private final LocalAdminProperties props;

    public LocalAdminStartupGuard(Environment env, LocalAdminProperties props) {
        this.env = env;
        this.props = props;
    }

    @PostConstruct
    public void validateConfiguration() {
        List<String> profiles = Arrays.stream(env.getActiveProfiles())
            .map(p -> p.toLowerCase(Locale.ROOT))
            .toList();

        boolean isCliMode = "true".equalsIgnoreCase(System.getProperty("admin.cli.mode"));

        if (!profiles.contains("local-admin")) {
            throw new IllegalStateException(
                "Refusing startup: local admin requires explicit Spring profile 'local-admin'."
            );
        }

        for (String profile : profiles) {
            if (DISALLOWED_PROFILES.contains(profile)) {
                throw new IllegalStateException(
                    "Refusing startup: deployment profile '" + profile + "' is prohibited for local admin."
                );
            }
        }

        if (!props.isEnabled()) {
            throw new IllegalStateException(
                "Refusing startup: admin.local.enabled must be explicitly set to true."
            );
        }

        if (!isCliMode) {
            validateLoopbackAndTls(profiles);
            validateJwtKey();
        }
        validateDatabaseTarget();
    }

    private void validateLoopbackAndTls(List<String> profiles) {
        String serverAddress = env.getProperty("server.address", "");
        if (serverAddress.isBlank() || "0.0.0.0".equals(serverAddress) || "::".equals(serverAddress)) {
            throw new IllegalStateException(
                "Refusing startup: admin listener must bind strictly to loopback (127.0.0.1 or ::1)."
            );
        }
        try {
            InetAddress addr = InetAddress.getByName(serverAddress);
            if (!addr.isLoopbackAddress()) {
                throw new IllegalStateException(
                    "Refusing startup: server.address '" + serverAddress + "' is not a loopback address."
                );
            }
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Invalid server.address for local admin listener.", ex);
        }

        if (Boolean.parseBoolean(env.getProperty("springdoc.swagger-ui.enabled", "false"))
            || Boolean.parseBoolean(env.getProperty("springdoc.api-docs.enabled", "false"))) {
            throw new IllegalStateException(
                "Refusing startup: public Swagger/OpenAPI endpoints must remain disabled on local admin."
            );
        }
    }

    private void validateJwtKey() {
        String secret = props.getJwtSecret() == null ? "" : props.getJwtSecret().trim();
        if (secret.isEmpty() || PUBLIC_DEFAULT_KEY_FINGERPRINTS.contains(secret)) {
            throw new IllegalStateException(
                "Refusing startup: a dedicated random admin.local.jwt-secret is required."
            );
        }
        String publicJwt = env.getProperty("security.jwt.secret", "");
        if (!publicJwt.isBlank() && secret.equals(publicJwt.trim())) {
            throw new IllegalStateException(
                "Refusing startup: admin.local.jwt-secret must never match public security.jwt.secret."
            );
        }
        byte[] decoded;
        try {
            decoded = Decoders.BASE64.decode(secret);
        } catch (IllegalArgumentException ex) {
            decoded = secret.getBytes(StandardCharsets.UTF_8);
        }
        if (decoded.length < 32) {
            throw new IllegalStateException(
                "Refusing startup: admin.local.jwt-secret must decode to at least 32 bytes for HS256."
            );
        }
    }

    private void validateDatabaseTarget() {
        String url = env.getProperty("spring.datasource.url", "");
        if (!url.startsWith("jdbc:postgresql://")) {
            throw new IllegalStateException("Refusing startup: unsupported admin datasource URL scheme.");
        }
        URI uri = URI.create(url.substring("jdbc:".length()));
        String host = uri.getHost() == null ? "" : uri.getHost();
        String path = uri.getPath() == null ? "" : uri.getPath();
        String dbName = path.startsWith("/") ? path.substring(1) : path;
        String query = uri.getQuery() == null ? "" : uri.getQuery();

        String expectedHost = props.getDb().getAllowedHost().trim();
        String expectedDb = props.getDb().getAllowedName().trim();
        String mode = props.getDb().getTargetMode().toUpperCase(Locale.ROOT);

        if (expectedHost.isEmpty() || expectedDb.isEmpty()) {
            throw new IllegalStateException("Refusing startup: explicit DB allowlist host/name missing.");
        }
        if (!host.equalsIgnoreCase(expectedHost) || !dbName.equals(expectedDb)) {
            throw new IllegalStateException(
                "Refusing startup: datasource target does not match allowlisted local/shared-dev database."
            );
        }

        if ("LOCAL_DISPOSABLE".equals(mode)) {
            if (!"127.0.0.1".equals(host) && !"localhost".equalsIgnoreCase(host) && !"::1".equals(host)) {
                throw new IllegalStateException(
                    "Refusing startup: LOCAL_DISPOSABLE target mode permits loopback hosts only."
                );
            }
        } else if ("NEON_SHARED_DEV".equals(mode)) {
            if (!query.contains("sslmode=verify-full")
                && !query.contains("sslmode=verify-ca")
                && !query.contains("sslmode=require")) {
                throw new IllegalStateException(
                    "Refusing startup: NEON_SHARED_DEV mode requires TLS (sslmode=verify-full, verify-ca, or require)."
                );
            }
            if (host.toLowerCase(Locale.ROOT).contains("prod")) {
                throw new IllegalStateException(
                    "Refusing startup: hostname appears to reference a production database."
                );
            }
        } else {
            throw new IllegalStateException(
                "Refusing startup: unsupported admin.local.db.target-mode '" + mode + "'."
            );
        }
    }
}
