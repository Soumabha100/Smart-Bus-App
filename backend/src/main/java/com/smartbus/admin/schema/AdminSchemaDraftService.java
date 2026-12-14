package com.smartbus.admin.schema;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminAuthService;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.web.AdminExceptionHandler.AdminValidationException;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reviewed Schema Change Designer for OWNERS.
 * Generates versioned Flyway migration SQL drafts and tracks real DB verification against information_schema.
 * Never executes arbitrary DDL at runtime from the web server.
 */
@Service
public class AdminSchemaDraftService {

    public static final Set<String> ALLOWLISTED_CATALOG_TABLES = Set.of(
        "bus_operators", "bus_stops", "bus_cities", "bus_stop_cities",
        "bus_routes", "bus_route_stops", "bus_services"
    );

    public static final Set<String> SUPPORTED_OPERATIONS = Set.of(
        "ADD_NULLABLE_COLUMN", "ADD_FOREIGN_KEY", "NEW_CATALOG_TABLE", "STAGED_RENAME_PLAN"
    );

    public static final Set<String> ALLOWLISTED_TYPES = Set.of(
        "VARCHAR(64)", "VARCHAR(160)", "TEXT", "INTEGER", "NUMERIC(10,2)", "BOOLEAN", "DATE", "TIMESTAMPTZ"
    );

    private static final Set<String> RESERVED_SQL_WORDS = Set.of(
        "select", "from", "where", "table", "column", "user", "order", "group",
        "limit", "offset", "index", "primary", "foreign", "key", "constraint",
        "alter", "drop", "create", "grant", "revoke", "default", "check", "null", "true", "false"
    );

    private static final Pattern FLYWAY_VERSION_PATTERN = Pattern.compile("V(\\d+)__.*\\.sql$");

    public record CreateSchemaDraftRequest(
        String targetTable,
        String operationType,
        String identifier,
        String dataType,
        String referenceTable,
        String referenceColumn
    ) {}

    public record SchemaImpactDto(
        String suggestedFlywayVersion,
        boolean collidesWithExistingTableOrColumn,
        List<String> affectedJpaOrJdbcWarnings,
        List<String> rollbackAndGrantChecklist
    ) {}

    public record SchemaDraftDto(
        String id,
        String targetTable,
        String operationType,
        String identifier,
        String dataType,
        String referenceTable,
        String referenceColumn,
        String migrationFilename,
        String sqlPreview,
        SchemaImpactDto impact,
        String status,
        String createdBy,
        String verifiedAt,
        String createdAt
    ) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final AdminAuthService authService;
    private final AdminAuditService auditService;

    public AdminSchemaDraftService(
        NamedParameterJdbcTemplate jdbc,
        ObjectMapper objectMapper,
        AdminAuthService authService,
        AdminAuditService auditService
    ) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.authService = authService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public List<SchemaDraftDto> listDrafts() {
        return jdbc.query(
            """
            SELECT id, target_table, operation_type, identifier, data_type,
                   reference_table, reference_column, migration_filename, sql_preview,
                   impact_json::text AS impact_json, status, created_by,
                   TO_CHAR(verified_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS verified_utc,
                   TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_utc
            FROM admin_ops.schema_change_drafts
            ORDER BY created_at DESC
            """,
            Map.of(),
            (rs, idx) -> mapRow(rs)
        );
    }

    @Transactional(readOnly = true)
    public SchemaDraftDto getDraft(String idRaw) {
        UUID id = parseUuid(idRaw);
        var rows = jdbc.query(
            """
            SELECT id, target_table, operation_type, identifier, data_type,
                   reference_table, reference_column, migration_filename, sql_preview,
                   impact_json::text AS impact_json, status, created_by,
                   TO_CHAR(verified_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS verified_utc,
                   TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_utc
            FROM admin_ops.schema_change_drafts
            WHERE id = :id
            """,
            Map.of("id", id),
            (rs, idx) -> mapRow(rs)
        );
        if (rows.isEmpty()) {
            throw new ResourceNotFoundException("Schema draft not found.");
        }
        return rows.getFirst();
    }

    @Transactional
    public SchemaDraftDto createDraft(
        CreateSchemaDraftRequest req,
        AdminPrincipal actor,
        String reauthToken,
        String correlationId
    ) {
        authService.verifyAndConsumeReauthToken(actor, reauthToken, "SCHEMA_DRAFT", "create");

        Map<String, String> errors = new LinkedHashMap<>();
        String op = req.operationType() == null ? "" : req.operationType().trim().toUpperCase(Locale.ROOT);
        if (!SUPPORTED_OPERATIONS.contains(op)) {
            errors.put("operationType", "Unsupported schema operation.");
        }
        String target = req.targetTable() == null ? "" : req.targetTable().trim().toLowerCase(Locale.ROOT);
        if ("NEW_CATALOG_TABLE".equals(op)) {
            validateIdentifier("targetTable", target, errors);
        } else if (!ALLOWLISTED_CATALOG_TABLES.contains(target)) {
            errors.put("targetTable", "Target table must be an allowlisted public catalog table.");
        }

        String ident = req.identifier() == null ? "" : req.identifier().trim().toLowerCase(Locale.ROOT);
        validateIdentifier("identifier", ident, errors);

        String dtype = req.dataType() == null ? null : req.dataType().trim().toUpperCase(Locale.ROOT);
        if ("ADD_NULLABLE_COLUMN".equals(op) && (dtype == null || !ALLOWLISTED_TYPES.contains(dtype))) {
            errors.put("dataType", "Data type must be from the reviewed allowlist: " + String.join(", ", ALLOWLISTED_TYPES));
        }

        String refTable = req.referenceTable() == null ? null : req.referenceTable().trim().toLowerCase(Locale.ROOT);
        String refColumn = req.referenceColumn() == null ? null : req.referenceColumn().trim().toLowerCase(Locale.ROOT);
        if ("ADD_FOREIGN_KEY".equals(op)) {
            if (refTable == null || !ALLOWLISTED_CATALOG_TABLES.contains(refTable)) {
                errors.put("referenceTable", "Reference table must be an allowlisted catalog table.");
            }
            if (refColumn == null) {
                errors.put("referenceColumn", "Reference primary key column is required.");
            } else {
                validateIdentifier("referenceColumn", refColumn, errors);
            }
        }

        if (!errors.isEmpty()) {
            throw new AdminValidationException("Invalid schema draft specification.", errors);
        }

        boolean collision = checkCollision(op, target, ident);
        if (collision && !"STAGED_RENAME_PLAN".equals(op)) {
            errors.put("identifier", "Column or table already exists in PostgreSQL public schema.");
            throw new AdminValidationException("Schema identifier collision detected.", errors);
        }

        int nextVer = computeNextFlywayVersion();
        String verLabel = "V" + nextVer;
        String safeSlug = (op.toLowerCase(Locale.ROOT) + "_" + target + "_" + ident)
            .replaceAll("[^a-z0-9_]", "_")
            .replaceAll("_+", "_");
        if (safeSlug.length() > 90) {
            safeSlug = safeSlug.substring(0, 90);
        }
        String filename = verLabel + "__" + safeSlug + ".sql";

        String sqlPreview = buildSqlPreview(verLabel, op, target, ident, dtype, refTable, refColumn);
        SchemaImpactDto impact = buildImpact(verLabel, op, target, ident, collision);

        UUID id = UUID.randomUUID();
        String impactJson;
        try {
            impactJson = objectMapper.writeValueAsString(impact);
        } catch (Exception ex) {
            impactJson = "{}";
        }

        jdbc.update(
            """
            INSERT INTO admin_ops.schema_change_drafts
                (id, target_table, operation_type, identifier, data_type, reference_table, reference_column,
                 migration_filename, sql_preview, impact_json, status, created_by)
            VALUES
                (:id, :target, :op, :ident, :dtype, :refTbl, :refCol,
                 :filename, :sqlPreview, CAST(:impact AS JSONB), 'DRAFT', :actor)
            """,
            new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("target", target)
                .addValue("op", op)
                .addValue("ident", ident)
                .addValue("dtype", dtype)
                .addValue("refTbl", refTable)
                .addValue("refCol", refColumn)
                .addValue("filename", filename)
                .addValue("sqlPreview", sqlPreview)
                .addValue("impact", impactJson)
                .addValue("actor", actor.username())
        );

        SchemaDraftDto created = getDraft(id.toString());
        auditService.recordCatalogMutation(
            correlationId, actor, "schema_change_drafts", id.toString(),
            "CREATE", null, created, "Created Flyway schema draft " + filename
        );
        return created;
    }

    @Transactional
    public SchemaDraftDto exportDraft(String idRaw, AdminPrincipal actor, String correlationId) {
        SchemaDraftDto existing = getDraft(idRaw);
        UUID id = UUID.fromString(existing.id());
        if ("DRAFT".equals(existing.status())) {
            jdbc.update(
                "UPDATE admin_ops.schema_change_drafts SET status = 'EXPORTED' WHERE id = :id",
                Map.of("id", id)
            );
            auditService.recordCatalogMutation(
                correlationId, actor, "schema_change_drafts", id.toString(),
                "EXPORT", existing, Map.of("status", "EXPORTED", "filename", existing.migrationFilename()),
                "Exported migration draft " + existing.migrationFilename()
            );
        }
        return getDraft(id.toString());
    }

    @Transactional
    public SchemaDraftDto verifyInDatabase(
        String idRaw,
        AdminPrincipal actor,
        String reauthToken,
        String correlationId
    ) {
        SchemaDraftDto existing = getDraft(idRaw);
        authService.verifyAndConsumeReauthToken(actor, reauthToken, "SCHEMA_DRAFT", existing.id());

        boolean present = switch (existing.operationType()) {
            case "NEW_CATALOG_TABLE" -> tableExists(existing.targetTable());
            case "ADD_NULLABLE_COLUMN" -> columnExists(existing.targetTable(), existing.identifier());
            case "ADD_FOREIGN_KEY" -> constraintExists(existing.targetTable(), existing.identifier());
            case "STAGED_RENAME_PLAN" -> columnExists(existing.targetTable(), existing.identifier());
            default -> false;
        };

        if (!present) {
            throw new AdminValidationException(
                "Target schema object has not been applied to PostgreSQL yet. Run the exported Flyway migration via the migrator role before marking VERIFIED_IN_DB.",
                Map.of("status", "Target '" + existing.targetTable() + "." + existing.identifier() + "' not found in information_schema.")
            );
        }

        jdbc.update(
            """
            UPDATE admin_ops.schema_change_drafts
            SET status = 'VERIFIED_IN_DB', verified_at = CURRENT_TIMESTAMP
            WHERE id = :id
            """,
            Map.of("id", UUID.fromString(existing.id()))
        );
        SchemaDraftDto verified = getDraft(existing.id());
        auditService.recordCatalogMutation(
            correlationId, actor, "schema_change_drafts", existing.id(),
            "VERIFY_IN_DB", existing, verified, "Verified schema migration in information_schema"
        );
        return verified;
    }

    private void validateIdentifier(String fieldName, String value, Map<String, String> errors) {
        if (value == null || !value.matches("^[a-z][a-z0-9_]{1,62}$")) {
            errors.put(fieldName, "Must start with a lowercase letter and use only lowercase letters, digits, and underscores (2-63 chars).");
            return;
        }
        if (RESERVED_SQL_WORDS.contains(value)) {
            errors.put(fieldName, "Identifier '" + value + "' is a reserved SQL keyword.");
        }
    }

    private boolean checkCollision(String op, String targetTable, String identifier) {
        if ("NEW_CATALOG_TABLE".equals(op)) {
            return tableExists(targetTable);
        }
        if ("ADD_FOREIGN_KEY".equals(op)) {
            return constraintExists(targetTable, identifier);
        }
        return columnExists(targetTable, identifier);
    }

    private boolean tableExists(String table) {
        Integer cnt = jdbc.queryForObject(
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = :t",
            Map.of("t", table),
            Integer.class
        );
        return cnt != null && cnt > 0;
    }

    private boolean columnExists(String table, String column) {
        Integer cnt = jdbc.queryForObject(
            "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = :t AND column_name = :c",
            Map.of("t", table, "c", column),
            Integer.class
        );
        return cnt != null && cnt > 0;
    }

    private boolean constraintExists(String table, String constraintName) {
        Integer cnt = jdbc.queryForObject(
            "SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = 'public' AND table_name = :t AND constraint_name = :c",
            Map.of("t", table, "c", constraintName),
            Integer.class
        );
        return cnt != null && cnt > 0;
    }

    private int computeNextFlywayVersion() {
        int maxVersion = 9;
        try {
            Boolean hasHistory = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'flyway_schema_history')",
                Map.of(),
                Boolean.class
            );
            if (Boolean.TRUE.equals(hasHistory)) {
                List<String> versions = jdbc.queryForList(
                    "SELECT version FROM public.flyway_schema_history WHERE version IS NOT NULL",
                    Map.of(),
                    String.class
                );
                for (String v : versions) {
                    try {
                        int parsed = Integer.parseInt(v.trim());
                        if (parsed > maxVersion) maxVersion = parsed;
                    } catch (NumberFormatException ignored) {}
                }
            }
        } catch (Exception ignored) {}

        try {
            var resolver = new PathMatchingResourcePatternResolver();
            for (var res : resolver.getResources("classpath*:db/migration/V*__*.sql")) {
                String fname = res.getFilename();
                if (fname != null) {
                    Matcher m = FLYWAY_VERSION_PATTERN.matcher(fname);
                    if (m.find()) {
                        int v = Integer.parseInt(m.group(1));
                        if (v > maxVersion) maxVersion = v;
                    }
                }
            }
        } catch (Exception ignored) {}

        return maxVersion + 1;
    }

    private String buildSqlPreview(
        String version,
        String op,
        String target,
        String ident,
        String dtype,
        String refTable,
        String refColumn
    ) {
        return switch (op) {
            case "ADD_NULLABLE_COLUMN" -> """
                -- Reviewed Flyway Migration %s
                -- Add nullable column without rewriting existing rows or locking reads
                ALTER TABLE public.%s
                    ADD COLUMN IF NOT EXISTS %s %s NULL;
                """.formatted(version, target, ident, dtype);
            case "ADD_FOREIGN_KEY" -> """
                -- Reviewed Flyway Migration %s
                -- Validate constraint with NOT VALID first if public traffic is active
                ALTER TABLE public.%s
                    ADD CONSTRAINT %s FOREIGN KEY (%s_id) REFERENCES public.%s (%s);
                """.formatted(version, target, ident, refColumn, refTable, refColumn);
            case "NEW_CATALOG_TABLE" -> """
                -- Reviewed Flyway Migration %s
                -- New public catalog extension table with least-privilege runtime grants
                CREATE TABLE IF NOT EXISTS public.%s (
                    %s VARCHAR(64) PRIMARY KEY,
                    name VARCHAR(160) NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                GRANT SELECT ON public.%s TO smartbus_public_runtime;
                GRANT SELECT, INSERT, UPDATE, DELETE ON public.%s TO smartbus_admin_runtime;
                """.formatted(version, target, ident, target, target);
            case "STAGED_RENAME_PLAN" -> """
                -- Reviewed Multi-Release Staged Rename Plan (%s)
                -- Step 1 (this migration): add new column '%s' alongside legacy column, backfill rows, update JPA/JDBC readers to coalesce both.
                ALTER TABLE public.%s
                    ADD COLUMN IF NOT EXISTS %s TEXT NULL;
                -- Step 2 (future migration after app deploy): drop legacy column only when zero code readers remain.
                """.formatted(version, ident, target, ident);
            default -> "";
        };
    }

    private SchemaImpactDto buildImpact(
        String version,
        String op,
        String target,
        String ident,
        boolean collision
    ) {
        List<String> warnings = new ArrayList<>();
        warnings.add("Verify Hibernate ddl-auto=validate entity mappings if '" + target + "' has a matching JPA entity in com.smartbus.catalog.entity.");
        warnings.add("Verify AdminMetadataService / AdminCatalogValidator allowlists if the column should appear in the Admin UI.");
        if ("STAGED_RENAME_PLAN".equals(op)) {
            warnings.add("Never rename a live public column in-place in one release; deploy dual-read code before removing old columns.");
        }

        List<String> checklist = List.of(
            "Save SQL file under backend/src/main/resources/db/migration/",
            "Run Flyway migration with smartbus_migrator role on disposable/shared dev DB first",
            "Re-grant SELECT (public) and DML (admin) if a new table was created",
            "Run ./mvnw test and ./mvnw -Plocal-admin test after updating entity/metadata allowlists",
            "Click Verify in DB once applied to mark draft VERIFIED_IN_DB"
        );
        return new SchemaImpactDto(version, collision, warnings, checklist);
    }

    private SchemaDraftDto mapRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        SchemaImpactDto impact;
        try {
            impact = objectMapper.readValue(rs.getString("impact_json"), new TypeReference<>() {});
        } catch (Exception ex) {
            impact = new SchemaImpactDto("?", false, List.of(), List.of());
        }
        return new SchemaDraftDto(
            rs.getString("id"),
            rs.getString("target_table"),
            rs.getString("operation_type"),
            rs.getString("identifier"),
            rs.getString("data_type"),
            rs.getString("reference_table"),
            rs.getString("reference_column"),
            rs.getString("migration_filename"),
            rs.getString("sql_preview"),
            impact,
            rs.getString("status"),
            rs.getString("created_by"),
            rs.getString("verified_utc"),
            rs.getString("created_utc")
        );
    }

    private UUID parseUuid(String raw) {
        try {
            return UUID.fromString(raw);
        } catch (Exception ex) {
            throw new ResourceNotFoundException("Invalid schema draft ID.");
        }
    }
}
