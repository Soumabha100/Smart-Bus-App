package com.smartbus.admin.cli;

import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminAuthService;
import com.smartbus.admin.auth.AdminRole;
import org.flywaydb.core.Flyway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;

/**
 * Automatic idempotent startup setup for simple local workstation launches:
 * 1. Ensures admin_ops schema (V100-V101) is up to date when the connected user holds DDL privileges.
 * 2. Syncs any local developer credentials supplied in gitignored .env.admin.local env vars
 *    (ADMIN_OWNER_* / ADMIN_EDITOR_*), avoiding hardcoded passwords while letting teammates sign in cleanly.
 */
@Component
@Order(1)
public class LocalAdminAutoBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(LocalAdminAutoBootstrap.class);
    private static final int MIN_LOCAL_PASSWORD_CHARS = 8;
    private static final int MAX_BCRYPT_BYTES = 72;

    private final DataSource dataSource;
    private final NamedParameterJdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final AdminAuditService auditService;
    private final Environment env;

    public LocalAdminAutoBootstrap(
        DataSource dataSource,
        NamedParameterJdbcTemplate jdbc,
        PasswordEncoder passwordEncoder,
        AdminAuditService auditService,
        Environment env
    ) {
        this.dataSource = dataSource;
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
        this.env = env;
    }

    @Override
    public void run(ApplicationArguments args) {
        if ("true".equalsIgnoreCase(System.getProperty("admin.cli.mode"))) {
            return;
        }
        boolean isTestProfile = Arrays.stream(env.getActiveProfiles())
            .anyMatch("local-admin-test"::equalsIgnoreCase);
        if (isTestProfile) {
            return;
        }

        ensureAdminSchemaReady();
        syncEnvUser("ADMIN_OWNER", AdminRole.OWNER);
        syncEnvUser("ADMIN_EDITOR", AdminRole.EDITOR);
    }

    private void ensureAdminSchemaReady() {
        try {
            Flyway.configure()
                .dataSource(dataSource)
                .schemas("admin_ops")
                .defaultSchema("admin_ops")
                .table("admin_flyway_schema_history")
                .locations("classpath:db/admin-migration")
                .baselineOnMigrate(true)
                .load()
                .migrate();
        } catch (Exception ex) {
            // Least-privilege runtime role cannot run DDL; check if admin_ops.admin_users already exists cleanly
            Boolean exists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'admin_ops' AND table_name = 'admin_users')",
                Map.of(),
                Boolean.class
            );
            if (!Boolean.TRUE.equals(exists)) {
                throw new IllegalStateException(
                    "admin_ops tables do not exist yet and current DB role could not migrate them. Run migrate once with DB owner credentials.",
                    ex
                );
            }
            log.debug("Using existing admin_ops schema (least-privilege runtime role)");
        }
    }

    private void syncEnvUser(String prefix, AdminRole role) {
        String rawUser = env.getProperty(prefix + "_USERNAME", "").trim();
        String rawPass = env.getProperty(prefix + "_PASSWORD", "");
        String display = env.getProperty(prefix + "_DISPLAY_NAME", "").trim();

        if (rawUser.isEmpty() || rawPass.isBlank() || rawPass.startsWith("replace_with_")) {
            return;
        }

        String username = AdminAuthService.normalizeUsername(rawUser);
        if (!username.matches("^[a-z0-9][a-z0-9._-]{2,63}$")) {
            log.warn("Ignoring {}_USERNAME '{}': must match ^[a-z0-9][a-z0-9._-]{{2,63}}$", prefix, rawUser);
            return;
        }
        if (rawPass.length() < MIN_LOCAL_PASSWORD_CHARS) {
            throw new IllegalStateException(
                prefix + "_PASSWORD must be at least " + MIN_LOCAL_PASSWORD_CHARS + " characters."
            );
        }
        if (rawPass.getBytes(StandardCharsets.UTF_8).length > MAX_BCRYPT_BYTES) {
            throw new IllegalStateException(
                prefix + "_PASSWORD exceeds maximum BCrypt limit of " + MAX_BCRYPT_BYTES + " UTF-8 bytes."
            );
        }

        String effectiveDisplay = display.isEmpty() ? username : display;
        var existing = jdbc.queryForList(
            "SELECT id, password_hash, role, display_name FROM admin_ops.admin_users WHERE username = :u",
            Map.of("u", username)
        );

        if (existing.isEmpty()) {
            UUID id = UUID.randomUUID();
            String hash = passwordEncoder.encode(rawPass);
            jdbc.update(
                """
                INSERT INTO admin_ops.admin_users (id, username, display_name, role, password_hash, active)
                VALUES (:id, :u, :d, :r, :h, TRUE)
                """,
                new MapSqlParameterSource()
                    .addValue("id", id)
                    .addValue("u", username)
                    .addValue("d", effectiveDisplay)
                    .addValue("r", role.name())
                    .addValue("h", hash)
            );
            auditService.recordAuthEvent(UUID.randomUUID().toString(), id, username, "LOCAL_CONFIG_SYNC", "SUCCESS", "Created " + role);
            log.info("Provisioned local admin '{}' ({})", username, role);
        } else {
            var row = existing.getFirst();
            UUID id = UUID.fromString(String.valueOf(row.get("id")));
            String currentHash = String.valueOf(row.get("password_hash"));
            String currentRole = String.valueOf(row.get("role"));
            String currentDisplay = String.valueOf(row.get("display_name"));

            boolean passwordChanged = !passwordEncoder.matches(rawPass, currentHash);
            boolean metaChanged = !role.name().equals(currentRole) || !effectiveDisplay.equals(currentDisplay);
            if (passwordChanged || metaChanged) {
                String nextHash = passwordChanged ? passwordEncoder.encode(rawPass) : currentHash;
                jdbc.update(
                    """
                    UPDATE admin_ops.admin_users
                    SET password_hash = :h, role = :r, display_name = :d, active = TRUE, failed_attempts = 0, updated_at = CURRENT_TIMESTAMP
                    WHERE id = :id
                    """,
                    new MapSqlParameterSource()
                        .addValue("id", id)
                        .addValue("h", nextHash)
                        .addValue("r", role.name())
                        .addValue("d", effectiveDisplay)
                );
                auditService.recordAuthEvent(UUID.randomUUID().toString(), id, username, "LOCAL_CONFIG_SYNC", "SUCCESS", "Updated " + role);
                log.info("Synchronized local admin '{}' ({})", username, role);
            }
        }
    }
}
