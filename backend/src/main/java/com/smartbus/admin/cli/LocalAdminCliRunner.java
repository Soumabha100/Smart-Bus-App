package com.smartbus.admin.cli;

import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminAuthService;
import com.smartbus.admin.auth.AdminRole;
import org.flywaydb.core.Flyway;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.io.BufferedReader;
import java.io.Console;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Non-web local CLI runner for private admin Flyway migrations and operator/owner lifecycle:
 * Supported commands: migrate, create-user, reset-password, set-role, disable-user, enable-user, revoke-sessions, list-users
 */
@Component
public class LocalAdminCliRunner implements ApplicationRunner {

    private static final int MIN_PASSWORD_CHARS = 15;
    private static final int MAX_BCRYPT_BYTES = 72;

    private final DataSource dataSource;
    private final NamedParameterJdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final AdminAuditService auditService;

    public LocalAdminCliRunner(
        DataSource dataSource,
        NamedParameterJdbcTemplate jdbc,
        PasswordEncoder passwordEncoder,
        AdminAuditService auditService
    ) {
        this.dataSource = dataSource;
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        if (!"true".equalsIgnoreCase(System.getProperty("admin.cli.mode"))) {
            return;
        }
        List<String> nonOption = args.getNonOptionArgs();
        String cmd = nonOption.isEmpty() ? "" : nonOption.getFirst();
        if (cmd.isEmpty() && args.containsOption("cli")) {
            cmd = args.getOptionValues("cli").getFirst();
        }

        switch (cmd) {
            case "migrate" -> runAdminMigrations();
            case "create-user" -> createUser(args);
            case "reset-password" -> resetPassword(args);
            case "set-role" -> setRole(args);
            case "disable-user" -> toggleUser(args, false);
            case "enable-user" -> toggleUser(args, true);
            case "revoke-sessions" -> revokeSessions(args);
            case "list-users" -> listUsers();
            default -> throw new IllegalArgumentException(
                "Unknown CLI command '" + cmd + "'. Valid: migrate, create-user, reset-password, set-role, disable-user, enable-user, revoke-sessions, list-users"
            );
        }
    }

    public void runAdminMigrations() {
        Flyway flyway = Flyway.configure()
            .dataSource(dataSource)
            .schemas("admin_ops")
            .defaultSchema("admin_ops")
            .table("admin_flyway_schema_history")
            .locations("classpath:db/admin-migration")
            .baselineOnMigrate(true)
            .load();
        var result = flyway.migrate();
        System.out.println("Applied admin_ops migrations count=" + result.migrationsExecuted + " target=" + result.targetSchemaVersion);
    }

    private void createUser(ApplicationArguments args) throws Exception {
        String rawUser = promptOrOption(args, "username", "Enter username (lowercase alphanumeric/underscore/dot): ");
        String username = validateUsername(rawUser);
        String displayName = promptOrOption(args, "display-name", "Enter full display name: ").trim();
        if (displayName.isEmpty()) {
            throw new IllegalArgumentException("Display name is required.");
        }
        String roleStr = promptOrOption(args, "role", "Enter role (OWNER or EDITOR): ").trim().toUpperCase();
        AdminRole role = AdminRole.valueOf(roleStr);

        Integer existing = jdbc.queryForObject(
            "SELECT COUNT(*) FROM admin_ops.admin_users WHERE username = :u",
            Map.of("u", username),
            Integer.class
        );
        if (existing != null && existing > 0) {
            throw new IllegalStateException("Administrator username '" + username + "' already exists.");
        }

        char[] password = promptHiddenPasswordWithConfirm();
        String hash = encodeValidatedPassword(password);
        Arrays.fill(password, '\0');

        UUID id = UUID.randomUUID();
        jdbc.update(
            """
            INSERT INTO admin_ops.admin_users (id, username, display_name, role, password_hash, active)
            VALUES (:id, :username, :displayName, :role, :hash, TRUE)
            """,
            new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("username", username)
                .addValue("displayName", displayName)
                .addValue("role", role.name())
                .addValue("hash", hash)
        );
        auditService.recordAuthEvent(UUID.randomUUID().toString(), id, username, "CLI_CREATE_USER", "SUCCESS", "role=" + role.name());
        System.out.println("Created admin user '" + username + "' with role " + role.name() + " (id=" + id + ")");
    }

    private void resetPassword(ApplicationArguments args) throws Exception {
        String username = validateUsername(promptOrOption(args, "username", "Username to reset password: "));
        UUID userId = requireUserId(username);

        char[] password = promptHiddenPasswordWithConfirm();
        String hash = encodeValidatedPassword(password);
        Arrays.fill(password, '\0');

        jdbc.update(
            """
            UPDATE admin_ops.admin_users
            SET password_hash = :hash, failed_attempts = 0, updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
            """,
            Map.of("id", userId, "hash", hash)
        );
        int revoked = revokeAllUserSessions(userId, "PASSWORD_RESET");
        auditService.recordAuthEvent(UUID.randomUUID().toString(), userId, username, "CLI_RESET_PASSWORD", "SUCCESS", "revokedSessions=" + revoked);
        System.out.println("Password reset complete for '" + username + "'. Revoked active sessions: " + revoked);
    }

    private void setRole(ApplicationArguments args) throws Exception {
        String username = validateUsername(promptOrOption(args, "username", "Username: "));
        String roleStr = promptOrOption(args, "role", "New role (OWNER or EDITOR): ").trim().toUpperCase();
        AdminRole newRole = AdminRole.valueOf(roleStr);
        UUID userId = requireUserId(username);

        if (newRole != AdminRole.OWNER) {
            ensureNotLastActiveOwner(userId);
        }

        jdbc.update(
            "UPDATE admin_ops.admin_users SET role = :role, updated_at = CURRENT_TIMESTAMP WHERE id = :id",
            Map.of("id", userId, "role", newRole.name())
        );
        int revoked = revokeAllUserSessions(userId, "ROLE_CHANGED");
        auditService.recordAuthEvent(UUID.randomUUID().toString(), userId, username, "CLI_SET_ROLE", "SUCCESS", "newRole=" + newRole.name());
        System.out.println("Updated '" + username + "' role to " + newRole.name() + ". Revoked sessions: " + revoked);
    }

    private void toggleUser(ApplicationArguments args, boolean enable) throws Exception {
        String username = validateUsername(promptOrOption(args, "username", "Username: "));
        UUID userId = requireUserId(username);
        if (!enable) {
            ensureNotLastActiveOwner(userId);
        }

        jdbc.update(
            "UPDATE admin_ops.admin_users SET active = :active, updated_at = CURRENT_TIMESTAMP WHERE id = :id",
            Map.of("id", userId, "active", enable)
        );
        int revoked = enable ? 0 : revokeAllUserSessions(userId, "ACCOUNT_DISABLED");
        auditService.recordAuthEvent(UUID.randomUUID().toString(), userId, username, enable ? "CLI_ENABLE_USER" : "CLI_DISABLE_USER", "SUCCESS", "revoked=" + revoked);
        System.out.println((enable ? "Enabled" : "Disabled") + " admin account '" + username + "'. Revoked sessions: " + revoked);
    }

    private void revokeSessions(ApplicationArguments args) throws Exception {
        String username = validateUsername(promptOrOption(args, "username", "Username (or 'ALL'): "));
        if ("all".equals(username)) {
            int count = jdbc.update(
                "UPDATE admin_ops.admin_sessions SET revoked_at = CURRENT_TIMESTAMP, revocation_reason = 'CLI_REVOKE_ALL' WHERE revoked_at IS NULL",
                Map.of()
            );
            auditService.recordAuthEvent(UUID.randomUUID().toString(), null, "ALL", "CLI_REVOKE_ALL_SESSIONS", "SUCCESS", "count=" + count);
            System.out.println("Revoked all active sessions across instances: " + count);
            return;
        }
        UUID userId = requireUserId(username);
        int count = revokeAllUserSessions(userId, "CLI_REVOKE");
        auditService.recordAuthEvent(UUID.randomUUID().toString(), userId, username, "CLI_REVOKE_SESSIONS", "SUCCESS", "count=" + count);
        System.out.println("Revoked active sessions for '" + username + "': " + count);
    }

    private void listUsers() {
        var rows = jdbc.queryForList(
            "SELECT username, display_name, role, active, last_login_at FROM admin_ops.admin_users ORDER BY created_at ASC",
            Map.of()
        );
        System.out.println("Registered admin users (" + rows.size() + "):");
        for (var r : rows) {
            System.out.printf(" - %-20s | %-6s | active=%-5s | %s%n",
                r.get("username"), r.get("role"), r.get("active"), r.get("display_name"));
        }
    }

    private int revokeAllUserSessions(UUID userId, String reason) {
        return jdbc.update(
            """
            UPDATE admin_ops.admin_sessions
            SET revoked_at = CURRENT_TIMESTAMP, revocation_reason = :reason
            WHERE admin_user_id = :uid AND revoked_at IS NULL
            """,
            Map.of("uid", userId, "reason", reason)
        );
    }

    private UUID requireUserId(String username) {
        var rows = jdbc.queryForList("SELECT id FROM admin_ops.admin_users WHERE username = :u", Map.of("u", username));
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Unknown admin username: " + username);
        }
        return UUID.fromString(String.valueOf(rows.getFirst().get("id")));
    }

    private void ensureNotLastActiveOwner(UUID targetUserId) {
        Integer otherOwners = jdbc.queryForObject(
            """
            SELECT COUNT(*) FROM admin_ops.admin_users
            WHERE role = 'OWNER' AND active = TRUE AND id <> :id
            """,
            Map.of("id", targetUserId),
            Integer.class
        );
        if (otherOwners == null || otherOwners == 0) {
            throw new IllegalStateException("Cannot demote or disable the last active OWNER account.");
        }
    }

    public String encodeValidatedPassword(char[] rawChars) {
        if (rawChars == null || rawChars.length < MIN_PASSWORD_CHARS) {
            throw new IllegalArgumentException(
                "Admin password/passphrase must be at least " + MIN_PASSWORD_CHARS + " characters."
            );
        }
        String str = new String(rawChars);
        if (str.getBytes(StandardCharsets.UTF_8).length > MAX_BCRYPT_BYTES) {
            throw new IllegalArgumentException(
                "Password exceeds maximum BCrypt input limit of " + MAX_BCRYPT_BYTES + " UTF-8 bytes."
            );
        }
        return passwordEncoder.encode(str);
    }

    private String validateUsername(String raw) {
        String norm = AdminAuthService.normalizeUsername(raw);
        if (!norm.matches("^[a-z0-9][a-z0-9._-]{2,63}$")) {
            throw new IllegalArgumentException(
                "Username must be 3-64 characters using lowercase letters, digits, dots, underscores, or hyphens."
            );
        }
        return norm;
    }

    private String promptOrOption(ApplicationArguments args, String optName, String prompt) throws Exception {
        if (args.containsOption(optName)) {
            return args.getOptionValues(optName).getFirst();
        }
        Console console = System.console();
        if (console != null) {
            String line = console.readLine("%s", prompt);
            return line == null ? "" : line;
        }
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        System.out.print(prompt);
        String line = reader.readLine();
        return line == null ? "" : line;
    }

    private char[] promptHiddenPasswordWithConfirm() throws Exception {
        Console console = System.console();
        if (console != null) {
            char[] p1 = console.readPassword("Enter password (min %d chars, max %d UTF-8 bytes): ", MIN_PASSWORD_CHARS, MAX_BCRYPT_BYTES);
            char[] p2 = console.readPassword("Confirm password: ");
            if (p1 == null || p2 == null || !Arrays.equals(p1, p2)) {
                if (p1 != null) Arrays.fill(p1, '\0');
                if (p2 != null) Arrays.fill(p2, '\0');
                throw new IllegalArgumentException("Password confirmation did not match.");
            }
            Arrays.fill(p2, '\0');
            return p1;
        }
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        String l1 = reader.readLine();
        String l2 = reader.readLine();
        if (l1 == null || !l1.equals(l2)) {
            throw new IllegalArgumentException("Password confirmation did not match.");
        }
        return l1.toCharArray();
    }
}
