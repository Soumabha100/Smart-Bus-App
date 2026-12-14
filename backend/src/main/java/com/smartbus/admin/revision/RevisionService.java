package com.smartbus.admin.revision;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.Map;

/**
 * Atomic optimistic revision tracking across developer sessions in admin_ops.catalog_revisions.
 * Guarantees two developers editing the same resource concurrently receive 409 Conflict instead
 * of silently overwriting committed data.
 */
@Service
public class RevisionService {

    private final NamedParameterJdbcTemplate jdbc;

    public RevisionService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public long currentRevision(String resourceType, String resourceKey) {
        var rows = jdbc.queryForList(
            """
            SELECT revision FROM admin_ops.catalog_revisions
            WHERE resource_type = :type AND resource_key = :key
            """,
            Map.of("type", resourceType, "key", resourceKey)
        );
        if (rows.isEmpty()) {
            return 1L;
        }
        return ((Number) rows.getFirst().get("revision")).longValue();
    }

    public long initializeRevision(String resourceType, String resourceKey, String actorUsername) {
        jdbc.update(
            """
            INSERT INTO admin_ops.catalog_revisions (resource_type, resource_key, revision, updated_by)
            VALUES (:type, :key, 1, :actor)
            ON CONFLICT (resource_type, resource_key) DO UPDATE
            SET revision = admin_ops.catalog_revisions.revision + 1,
                updated_by = EXCLUDED.updated_by,
                updated_at = CURRENT_TIMESTAMP
            """,
            new MapSqlParameterSource()
                .addValue("type", resourceType)
                .addValue("key", resourceKey)
                .addValue("actor", actorUsername)
        );
        return currentRevision(resourceType, resourceKey);
    }

    public long verifyAndBump(
        String resourceType,
        String resourceKey,
        Long expectedRevision,
        String actorUsername,
        Object currentServerSnapshot
    ) {
        if (expectedRevision == null || expectedRevision < 1) {
            throw new ConflictException(
                "A revision precondition is required to modify " + resourceType + " (" + resourceKey + ").",
                currentRevision(resourceType, resourceKey),
                currentServerSnapshot
            );
        }

        // Seed revision=1 lazily if legacy seeded row has no revision row yet
        jdbc.update(
            """
            INSERT INTO admin_ops.catalog_revisions (resource_type, resource_key, revision, updated_by)
            VALUES (:type, :key, 1, 'seed')
            ON CONFLICT (resource_type, resource_key) DO NOTHING
            """,
            Map.of("type", resourceType, "key", resourceKey)
        );

        int updated = jdbc.update(
            """
            UPDATE admin_ops.catalog_revisions
            SET revision = revision + 1,
                updated_by = :actor,
                updated_at = CURRENT_TIMESTAMP
            WHERE resource_type = :type
              AND resource_key = :key
              AND revision = :expected
            """,
            new MapSqlParameterSource()
                .addValue("type", resourceType)
                .addValue("key", resourceKey)
                .addValue("expected", expectedRevision)
                .addValue("actor", actorUsername)
        );

        if (updated != 1) {
            long actualRev = currentRevision(resourceType, resourceKey);
            throw new ConflictException(
                "This record was updated by another session (expected revision " + expectedRevision
                    + ", current revision " + actualRev + "). Reload and review before saving.",
                actualRev,
                currentServerSnapshot
            );
        }

        return expectedRevision + 1;
    }

    public void removeRevision(String resourceType, String resourceKey) {
        jdbc.update(
            "DELETE FROM admin_ops.catalog_revisions WHERE resource_type = :type AND resource_key = :key",
            Map.of("type", resourceType, "key", resourceKey)
        );
    }

    public static class ConflictException extends RuntimeException {
        private final long currentRevision;
        private final transient Object currentState;

        public ConflictException(String message, long currentRevision, Object currentState) {
            super(message);
            this.currentRevision = currentRevision;
            this.currentState = currentState;
        }

        public long getCurrentRevision() {
            return currentRevision;
        }

        public Object getCurrentState() {
            return currentState;
        }
    }
}
