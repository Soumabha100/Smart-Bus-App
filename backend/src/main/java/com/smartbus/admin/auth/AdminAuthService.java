package com.smartbus.admin.auth;

import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.config.LocalAdminProperties;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class AdminAuthService {

    public record LoginOutcome(
        AdminPrincipal principal,
        AdminJwtProvider.IssuedAdminToken token,
        String targetLabel,
        String targetMode
    ) {}

    private record AdminUserRow(
        UUID id,
        String username,
        String displayName,
        AdminRole role,
        String passwordHash,
        boolean active
    ) {}

    public record ReauthResult(String reauthToken, Instant expiresAt) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final AdminJwtProvider jwtProvider;
    private final LoginRateLimiter rateLimiter;
    private final AdminAuditService auditService;
    private final LocalAdminProperties props;

    public AdminAuthService(
        NamedParameterJdbcTemplate jdbc,
        PasswordEncoder passwordEncoder,
        AdminJwtProvider jwtProvider,
        LoginRateLimiter rateLimiter,
        AdminAuditService auditService,
        LocalAdminProperties props
    ) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.jwtProvider = jwtProvider;
        this.rateLimiter = rateLimiter;
        this.auditService = auditService;
        this.props = props;
    }

    @Transactional
    public LoginOutcome login(String rawUsername, String rawPassword, String correlationId) {
        String username = normalizeUsername(rawUsername);
        if (username.isEmpty() || rawPassword == null || rawPassword.isEmpty()) {
            throw new BadAdminCredentialsException();
        }
        if (rawPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            // Reject overlong secrets deterministically instead of trusting silent truncation
            auditService.recordAuthEvent(correlationId, null, username, "LOGIN", "DENIED", "Password exceeded 72 UTF-8 bytes");
            throw new BadAdminCredentialsException();
        }

        rateLimiter.checkAllowed(username);

        var rows = jdbc.query(
            """
            SELECT id, username, display_name, role, password_hash, active
            FROM admin_ops.admin_users
            WHERE username = :username
            """,
            Map.of("username", username),
            (rs, rowNum) -> new AdminUserRow(
                UUID.fromString(rs.getString("id")),
                rs.getString("username"),
                rs.getString("display_name"),
                AdminRole.valueOf(rs.getString("role")),
                rs.getString("password_hash"),
                rs.getBoolean("active")
            )
        );

        if (rows.isEmpty()) {
            rateLimiter.recordFailure(username);
            auditService.recordAuthEvent(correlationId, null, username, "LOGIN", "FAILURE", "Unknown username");
            throw new BadAdminCredentialsException();
        }

        AdminUserRow user = rows.getFirst();
        boolean active = user.active();
        String passwordHash = user.passwordHash();
        UUID userId = user.id();

        if (!active || !passwordEncoder.matches(rawPassword, passwordHash)) {
            rateLimiter.recordFailure(username);
            jdbc.update(
                "UPDATE admin_ops.admin_users SET failed_attempts = failed_attempts + 1, updated_at = CURRENT_TIMESTAMP WHERE id = :id",
                Map.of("id", userId)
            );
            auditService.recordAuthEvent(correlationId, userId, username, "LOGIN", "FAILURE", active ? "Bad credentials" : "Inactive account");
            throw new BadAdminCredentialsException();
        }

        rateLimiter.recordSuccess(username);
        AdminRole role = user.role();
        String displayName = user.displayName();
        AdminJwtProvider.IssuedAdminToken issued = jwtProvider.issueToken(userId, username, role);

        jdbc.update(
            """
            UPDATE admin_ops.admin_users
            SET failed_attempts = 0, last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
            """,
            Map.of("id", userId)
        );

        jdbc.update(
            """
            INSERT INTO admin_ops.admin_sessions (jti_digest, admin_user_id, installation_id, issued_at, expires_at)
            VALUES (:jtiDigest, :userId, :inst, :issuedAt, :expiresAt)
            """,
            new MapSqlParameterSource()
                .addValue("jtiDigest", issued.jtiDigest())
                .addValue("userId", userId)
                .addValue("inst", props.getInstallationId())
                .addValue("issuedAt", Timestamp.from(issued.issuedAt()))
                .addValue("expiresAt", Timestamp.from(issued.expiresAt()))
        );

        auditService.recordAuthEvent(correlationId, userId, username, "LOGIN", "SUCCESS", "Session issued");

        AdminPrincipal principal = new AdminPrincipal(
            userId, username, displayName, role, issued.jtiDigest(), props.getInstallationId()
        );
        return new LoginOutcome(
            principal,
            issued,
            props.getDb().resolvedSafeTargetLabel(),
            props.getDb().getTargetMode()
        );
    }

    @Transactional(readOnly = true)
    public Optional<AdminPrincipal> verifyActiveSession(AdminJwtProvider.ParsedAdminClaims claims) {
        var rows = jdbc.query(
            """
            SELECT u.id, u.username, u.display_name, u.role, u.active,
                   s.installation_id, s.expires_at, s.revoked_at
            FROM admin_ops.admin_sessions s
            JOIN admin_ops.admin_users u ON u.id = s.admin_user_id
            WHERE s.jti_digest = :jtiDigest
              AND u.id = :userId
            """,
            Map.of("jtiDigest", claims.jtiDigest(), "userId", claims.userId()),
            (rs, idx) -> {
                boolean active = rs.getBoolean("active");
                Timestamp revoked = rs.getTimestamp("revoked_at");
                Timestamp expires = rs.getTimestamp("expires_at");
                String dbInst = rs.getString("installation_id");
                AdminRole dbRole = AdminRole.valueOf(rs.getString("role"));
                if (!active || revoked != null || expires == null || expires.toInstant().isBefore(Instant.now())) {
                    return null;
                }
                if (!props.getInstallationId().equals(dbInst) || dbRole != claims.role()) {
                    return null;
                }
                return new AdminPrincipal(
                    UUID.fromString(rs.getString("id")),
                    rs.getString("username"),
                    rs.getString("display_name"),
                    dbRole,
                    claims.jtiDigest(),
                    dbInst
                );
            }
        );
        if (rows.isEmpty() || rows.getFirst() == null) {
            return Optional.empty();
        }
        return Optional.of(rows.getFirst());
    }

    @Transactional
    public void logout(AdminPrincipal principal, String correlationId) {
        if (principal == null) return;
        jdbc.update(
            """
            UPDATE admin_ops.admin_sessions
            SET revoked_at = CURRENT_TIMESTAMP, revocation_reason = 'LOGOUT'
            WHERE jti_digest = :jtiDigest AND revoked_at IS NULL
            """,
            Map.of("jtiDigest", principal.jtiDigest())
        );
        jdbc.update(
            "DELETE FROM admin_ops.admin_reauth_tokens WHERE session_jti_digest = :jtiDigest",
            Map.of("jtiDigest", principal.jtiDigest())
        );
        auditService.recordAuthEvent(
            correlationId, principal.userId(), principal.username(), "LOGOUT", "SUCCESS", "Session revoked"
        );
    }

    @Transactional
    public ReauthResult issueReauthToken(
        AdminPrincipal principal,
        String rawPassword,
        String actionScope,
        String targetKey,
        String correlationId
    ) {
        if (rawPassword == null || rawPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BadAdminCredentialsException();
        }
        rateLimiter.checkAllowed(principal.username());

        var rows = jdbc.queryForList(
            "SELECT password_hash, active FROM admin_ops.admin_users WHERE id = :id",
            Map.of("id", principal.userId())
        );
        if (rows.isEmpty()) {
            throw new BadAdminCredentialsException();
        }
        boolean active = (Boolean) rows.getFirst().get("active");
        String hash = (String) rows.getFirst().get("password_hash");
        if (!active || !passwordEncoder.matches(rawPassword, hash)) {
            rateLimiter.recordFailure(principal.username());
            auditService.recordAuthEvent(
                correlationId, principal.userId(), principal.username(), "REAUTH_" + actionScope, "FAILURE", targetKey
            );
            throw new BadAdminCredentialsException();
        }
        rateLimiter.recordSuccess(principal.username());

        String rawToken = UUID.randomUUID().toString();
        String digest = AdminJwtProvider.sha256Hex(rawToken);
        Instant expiresAt = Instant.now().plusSeconds(Math.max(60, props.getReauthTtlSeconds()));

        jdbc.update(
            """
            INSERT INTO admin_ops.admin_reauth_tokens
                (token_digest, admin_user_id, session_jti_digest, action_scope, target_key, expires_at)
            VALUES (:digest, :userId, :jtiDigest, :scope, :targetKey, :expiresAt)
            """,
            new MapSqlParameterSource()
                .addValue("digest", digest)
                .addValue("userId", principal.userId())
                .addValue("jtiDigest", principal.jtiDigest())
                .addValue("scope", actionScope)
                .addValue("targetKey", targetKey)
                .addValue("expiresAt", Timestamp.from(expiresAt))
        );

        auditService.recordAuthEvent(
            correlationId, principal.userId(), principal.username(), "REAUTH_" + actionScope, "SUCCESS", targetKey
        );
        return new ReauthResult(rawToken, expiresAt);
    }

    @Transactional
    public void verifyAndConsumeReauthToken(
        AdminPrincipal principal,
        String rawReauthToken,
        String expectedScope,
        String expectedTargetKey
    ) {
        if (rawReauthToken == null || rawReauthToken.isBlank()) {
            throw new ReauthRequiredException("Recent password verification is required for this sensitive action.");
        }
        String digest = AdminJwtProvider.sha256Hex(rawReauthToken.trim());
        int updated = jdbc.update(
            """
            UPDATE admin_ops.admin_reauth_tokens
            SET consumed_at = CURRENT_TIMESTAMP
            WHERE token_digest = :digest
              AND admin_user_id = :userId
              AND session_jti_digest = :jtiDigest
              AND action_scope = :scope
              AND target_key = :targetKey
              AND consumed_at IS NULL
              AND expires_at > CURRENT_TIMESTAMP
            """,
            new MapSqlParameterSource()
                .addValue("digest", digest)
                .addValue("userId", principal.userId())
                .addValue("jtiDigest", principal.jtiDigest())
                .addValue("scope", expectedScope)
                .addValue("targetKey", expectedTargetKey)
        );
        if (updated != 1) {
            throw new ReauthRequiredException("Password verification expired or does not match the intended operation.");
        }
    }

    public static String normalizeUsername(String username) {
        return username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    }

    public static class BadAdminCredentialsException extends RuntimeException {
        public BadAdminCredentialsException() {
            super("Invalid username or password");
        }
    }

    public static class ReauthRequiredException extends RuntimeException {
        public ReauthRequiredException(String message) {
            super(message);
        }
    }
}
