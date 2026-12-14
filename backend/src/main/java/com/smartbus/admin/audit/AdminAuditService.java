package com.smartbus.admin.audit;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.config.LocalAdminProperties;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class AdminAuditService {

    public record AuditEventDto(
        long id,
        String correlationId,
        String actorUsername,
        String installationId,
        String eventType,
        String resourceType,
        String resourceKey,
        String action,
        Object beforeSnapshot,
        Object afterSnapshot,
        String changeReason,
        String outcome,
        String createdAt
    ) {}

    public record PagedAuditResponse(
        List<AuditEventDto> items,
        int page,
        int size,
        long totalElements,
        int totalPages
    ) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final LocalAdminProperties props;

    public AdminAuditService(
        NamedParameterJdbcTemplate jdbc,
        ObjectMapper objectMapper,
        LocalAdminProperties props
    ) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.props = props;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordAuthEvent(
        String correlationId,
        UUID actorUserId,
        String actorUsername,
        String action,
        String outcome,
        String note
    ) {
        insertEvent(
            correlationId, actorUserId, actorUsername,
            "AUTH", "admin_sessions", actorUsername, action,
            null, null, note, outcome
        );
    }

    public void recordCatalogMutation(
        String correlationId,
        AdminPrincipal actor,
        String resourceType,
        String resourceKey,
        String action,
        Object beforeSnapshot,
        Object afterSnapshot,
        String changeReason
    ) {
        insertEvent(
            correlationId,
            actor != null ? actor.userId() : null,
            actor != null ? actor.username() : "system",
            "CATALOG",
            resourceType,
            resourceKey,
            action,
            beforeSnapshot,
            afterSnapshot,
            changeReason,
            "SUCCESS"
        );
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordConflictOrDenial(
        String correlationId,
        AdminPrincipal actor,
        String eventType,
        String resourceType,
        String resourceKey,
        String action,
        String reason
    ) {
        insertEvent(
            correlationId,
            actor != null ? actor.userId() : null,
            actor != null ? actor.username() : "anonymous",
            eventType,
            resourceType,
            resourceKey,
            action,
            null,
            null,
            reason,
            "REJECTED"
        );
    }

    @Transactional(readOnly = true)
    public PagedAuditResponse listEvents(
        String actorUsername,
        String resourceType,
        String dateIso,
        int page,
        int size
    ) {
        int safeSize = Math.max(1, Math.min(size, 100));
        int safePage = Math.max(0, page);
        String actor = actorUsername == null ? "" : actorUsername.trim().toLowerCase();
        String resource = resourceType == null ? "" : resourceType.trim().toLowerCase();
        String date = dateIso == null ? "" : dateIso.trim();

        MapSqlParameterSource params = new MapSqlParameterSource()
            .addValue("actor", actor)
            .addValue("resource", resource)
            .addValue("dateStr", date)
            .addValue("limit", safeSize)
            .addValue("offset", (long) safePage * safeSize);

        String where = """
            WHERE (:actor = '' OR LOWER(COALESCE(actor_username, '')) = :actor)
              AND (:resource = '' OR LOWER(COALESCE(resource_type, '')) = :resource)
              AND (:dateStr = '' OR TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') = :dateStr)
            """;

        Long total = jdbc.queryForObject(
            "SELECT COUNT(*) FROM admin_ops.admin_audit_events " + where,
            params,
            Long.class
        );
        long totalElements = total != null ? total : 0L;

        List<AuditEventDto> items = jdbc.query(
            """
            SELECT id, correlation_id, actor_username, installation_id, event_type,
                   resource_type, resource_key, action, before_snapshot::text AS before_json,
                   after_snapshot::text AS after_json, change_reason, outcome,
                   TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_utc
            FROM admin_ops.admin_audit_events
            """ + where + " ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset",
            params,
            (rs, idx) -> new AuditEventDto(
                rs.getLong("id"),
                rs.getString("correlation_id"),
                rs.getString("actor_username"),
                rs.getString("installation_id"),
                rs.getString("event_type"),
                rs.getString("resource_type"),
                rs.getString("resource_key"),
                rs.getString("action"),
                parseJsonSafe(rs.getString("before_json")),
                parseJsonSafe(rs.getString("after_json")),
                rs.getString("change_reason"),
                rs.getString("outcome"),
                rs.getString("created_utc")
            )
        );

        int totalPages = (int) Math.ceil(totalElements / (double) safeSize);
        return new PagedAuditResponse(items, safePage, safeSize, totalElements, totalPages);
    }

    private void insertEvent(
        String correlationId,
        UUID actorUserId,
        String actorUsername,
        String eventType,
        String resourceType,
        String resourceKey,
        String action,
        Object beforeSnapshot,
        Object afterSnapshot,
        String reason,
        String outcome
    ) {
        jdbc.update(
            """
            INSERT INTO admin_ops.admin_audit_events (
                correlation_id, actor_user_id, actor_username, installation_id,
                event_type, resource_type, resource_key, action,
                before_snapshot, after_snapshot, change_reason, outcome
            )
            VALUES (
                :corr, :uid, :uname, :inst,
                :evt, :resType, :resKey, :action,
                CAST(:beforeJson AS JSONB), CAST(:afterJson AS JSONB), :reason, :outcome
            )
            """,
            new MapSqlParameterSource()
                .addValue("corr", correlationId != null ? correlationId : UUID.randomUUID().toString())
                .addValue("uid", actorUserId)
                .addValue("uname", actorUsername)
                .addValue("inst", props.getInstallationId())
                .addValue("evt", eventType)
                .addValue("resType", resourceType)
                .addValue("resKey", resourceKey)
                .addValue("action", action)
                .addValue("beforeJson", toJsonSafe(beforeSnapshot))
                .addValue("afterJson", toJsonSafe(afterSnapshot))
                .addValue("reason", reason)
                .addValue("outcome", outcome)
        );
    }

    private String toJsonSafe(Object obj) {
        if (obj == null) return null;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception ex) {
            return "{\"note\":\"serialization-fallback\"}";
        }
    }

    private Object parseJsonSafe(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return objectMapper.readValue(raw, Map.class);
        } catch (Exception ex) {
            return raw;
        }
    }
}
