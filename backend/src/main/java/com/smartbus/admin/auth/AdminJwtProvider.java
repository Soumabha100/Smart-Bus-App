package com.smartbus.admin.auth;

import com.smartbus.admin.config.LocalAdminProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Date;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Issues and verifies strictly scoped short-lived admin HS256 JWTs.
 * Distinct issuer, audience, token type, installation binding, and SHA-256 JTI digest.
 */
@Component
public class AdminJwtProvider {

    public static final String ISSUER = "one-go-bus-local-admin";
    public static final String AUDIENCE = "one-go-bus-admin-console";
    public static final String TOKEN_TYPE = "admin+jwt";
    public static final String COOKIE_NAME = "__Host-onego_admin";
    public static final String LOCAL_HTTP_COOKIE_NAME = "onego_admin_local";

    public static String resolveCookieName(boolean sslEnabled) {
        return sslEnabled ? COOKIE_NAME : LOCAL_HTTP_COOKIE_NAME;
    }

    private final LocalAdminProperties props;

    public AdminJwtProvider(LocalAdminProperties props) {
        this.props = props;
    }

    public record IssuedAdminToken(
        String compactJwt,
        String jti,
        String jtiDigest,
        Instant issuedAt,
        Instant expiresAt
    ) {}

    public record ParsedAdminClaims(
        UUID userId,
        String username,
        AdminRole role,
        String jtiDigest,
        String installationId,
        Instant expiresAt
    ) {}

    public IssuedAdminToken issueToken(UUID userId, String username, AdminRole role) {
        Instant now = Instant.now();
        Instant expiresAt = now.plusSeconds(Math.max(60, props.getTokenExpirationSeconds()));
        String jti = UUID.randomUUID().toString();
        String jtiDigest = sha256Hex(jti);

        String jwt = Jwts.builder()
            .header().type(TOKEN_TYPE).and()
            .id(jti)
            .issuer(ISSUER)
            .audience().add(AUDIENCE).and()
            .subject(username)
            .claim("uid", userId.toString())
            .claim("role", role.name())
            .claim("typ", TOKEN_TYPE)
            .claim("inst", props.getInstallationId())
            .issuedAt(Date.from(now))
            .notBefore(Date.from(now.minusSeconds(10)))
            .expiration(Date.from(expiresAt))
            .signWith(signingKey(), Jwts.SIG.HS256)
            .compact();

        return new IssuedAdminToken(jwt, jti, jtiDigest, now, expiresAt);
    }

    public ParsedAdminClaims parseAndVerify(String token) {
        if (token == null || token.isBlank()) {
            throw new JwtException("Missing token");
        }
        var jws = Jwts.parser()
            .verifyWith(signingKey())
            .requireIssuer(ISSUER)
            .requireAudience(AUDIENCE)
            .require("typ", TOKEN_TYPE)
            .require("inst", props.getInstallationId())
            .clockSkewSeconds(15)
            .build()
            .parseSignedClaims(token);

        String alg = jws.getHeader().getAlgorithm();
        if (!"HS256".equals(alg)) {
            throw new JwtException("Unexpected JWT algorithm: " + alg);
        }

        Claims claims = jws.getPayload();
        String jti = claims.getId();
        String subject = claims.getSubject();
        String uid = claims.get("uid", String.class);
        String roleStr = claims.get("role", String.class);
        if (jti == null || jti.isBlank() || subject == null || uid == null || roleStr == null) {
            throw new JwtException("Required admin JWT claims absent");
        }

        return new ParsedAdminClaims(
            UUID.fromString(uid),
            subject,
            AdminRole.valueOf(roleStr),
            sha256Hex(jti),
            claims.get("inst", String.class),
            claims.getExpiration().toInstant()
        );
    }

    public static String sha256Hex(String rawValue) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(rawValue.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private SecretKey signingKey() {
        String secret = props.getJwtSecret() == null ? "" : props.getJwtSecret().trim();
        byte[] keyBytes;
        try {
            keyBytes = Decoders.BASE64.decode(secret);
        } catch (IllegalArgumentException ex) {
            keyBytes = secret.getBytes(StandardCharsets.UTF_8);
        }
        return Keys.hmacShaKeyFor(keyBytes);
    }
}
