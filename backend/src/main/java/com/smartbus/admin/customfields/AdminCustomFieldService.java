package com.smartbus.admin.customfields;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.revision.RevisionService;
import com.smartbus.admin.web.AdminExceptionHandler.AdminValidationException;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Date;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Admin-only custom field definition lifecycle + typed per-resource FK persistence.
 * Completely invisible to public passenger APIs and schemas.
 */
@Service
public class AdminCustomFieldService {

    public static final Set<String> SUPPORTED_TYPES = Set.of(
        "TEXT", "NOTES", "INTEGER", "DECIMAL", "DATE", "BOOLEAN", "SELECT"
    );

    private record TypedValueTable(String tableName, String fkColumn) {}

    private static final Map<String, TypedValueTable> RESOURCE_VALUE_TABLES = Map.of(
        "bus_operators", new TypedValueTable("admin_ops.operator_custom_values", "operator_id"),
        "bus_stops", new TypedValueTable("admin_ops.stop_custom_values", "stop_id"),
        "bus_cities", new TypedValueTable("admin_ops.city_custom_values", "city_id"),
        "bus_routes", new TypedValueTable("admin_ops.route_custom_values", "route_id"),
        "bus_services", new TypedValueTable("admin_ops.service_custom_values", "route_id")
    );

    public record CustomFieldDefinitionDto(
        String id,
        String resourceType,
        String fieldKey,
        String label,
        String helpText,
        String fieldType,
        List<String> options,
        int displayOrder,
        boolean requiredOnEntry,
        boolean active,
        long revision,
        long usageCount,
        long missingCount
    ) {}

    public record CreateFieldDefinitionRequest(
        String resourceType,
        String fieldKey,
        String label,
        String helpText,
        String fieldType,
        List<String> options,
        int displayOrder,
        boolean requiredOnEntry
    ) {}

    public record UpdateFieldDefinitionRequest(
        Long expectedRevision,
        String label,
        String helpText,
        String fieldType,
        List<String> options,
        int displayOrder,
        boolean requiredOnEntry,
        boolean active
    ) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final RevisionService revisionService;
    private final AdminAuditService auditService;

    public AdminCustomFieldService(
        NamedParameterJdbcTemplate jdbc,
        ObjectMapper objectMapper,
        RevisionService revisionService,
        AdminAuditService auditService
    ) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.revisionService = revisionService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public List<CustomFieldDefinitionDto> listDefinitions(String resourceTypeFilter) {
        String filter = resourceTypeFilter == null ? "" : resourceTypeFilter.trim().toLowerCase();
        var rows = jdbc.query(
            """
            SELECT id, resource_type, field_key, label, help_text, field_type,
                   options_json::text AS options_json, display_order, required_on_entry, active, revision
            FROM admin_ops.custom_field_definitions
            WHERE (:filter = '' OR LOWER(resource_type) = :filter)
            ORDER BY resource_type ASC, display_order ASC, label ASC
            """,
            Map.of("filter", filter),
            (rs, idx) -> {
                String resType = rs.getString("resource_type");
                UUID defId = UUID.fromString(rs.getString("id"));
                long usage = countUsage(resType, defId);
                long totalParentRows = countParentRows(resType);
                long missing = Math.max(0L, totalParentRows - usage);
                return new CustomFieldDefinitionDto(
                    defId.toString(),
                    resType,
                    rs.getString("field_key"),
                    rs.getString("label"),
                    rs.getString("help_text"),
                    rs.getString("field_type"),
                    parseOptions(rs.getString("options_json")),
                    rs.getInt("display_order"),
                    rs.getBoolean("required_on_entry"),
                    rs.getBoolean("active"),
                    rs.getLong("revision"),
                    usage,
                    missing
                );
            }
        );
        return rows;
    }

    @Transactional
    public CustomFieldDefinitionDto createDefinition(
        CreateFieldDefinitionRequest req,
        AdminPrincipal actor,
        String correlationId
    ) {
        Map<String, String> errors = new LinkedHashMap<>();
        String resType = req.resourceType() == null ? "" : req.resourceType().trim().toLowerCase();
        if (!RESOURCE_VALUE_TABLES.containsKey(resType)) {
            errors.put("resourceType", "Unsupported resource for custom fields.");
        }
        String key = req.fieldKey() == null ? "" : req.fieldKey().trim().toLowerCase();
        if (!key.matches("^[a-z][a-z0-9_]{1,62}$")) {
            errors.put("fieldKey", "Field key must start with a lowercase letter and use only lowercase letters, digits, and underscores.");
        }
        if (req.label() == null || req.label().isBlank() || req.label().length() > 120) {
            errors.put("label", "Label is required (max 120 characters).");
        }
        String ftype = req.fieldType() == null ? "" : req.fieldType().trim().toUpperCase();
        if (!SUPPORTED_TYPES.contains(ftype)) {
            errors.put("fieldType", "Unsupported custom field type.");
        }
        if ("SELECT".equals(ftype) && (req.options() == null || req.options().isEmpty())) {
            errors.put("options", "Select fields require at least one option.");
        }
        if (!errors.isEmpty()) {
            throw new AdminValidationException("Invalid custom field definition.", errors);
        }

        Integer dup = jdbc.queryForObject(
            "SELECT COUNT(*) FROM admin_ops.custom_field_definitions WHERE resource_type = :r AND field_key = :k",
            Map.of("r", resType, "k", key),
            Integer.class
        );
        if (dup != null && dup > 0) {
            errors.put("fieldKey", "Field key '" + key + "' already exists on " + resType + ".");
            throw new AdminValidationException("Duplicate field key.", errors);
        }

        UUID id = UUID.randomUUID();
        String optionsJson = writeOptionsJson(req.options());
        jdbc.update(
            """
            INSERT INTO admin_ops.custom_field_definitions
                (id, resource_type, field_key, label, help_text, field_type, options_json, display_order, required_on_entry, active, revision, created_by)
            VALUES
                (:id, :res, :key, :label, :help, :ftype, CAST(:opt AS JSONB), :ord, :reqEntry, TRUE, 1, :createdBy)
            """,
            new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("res", resType)
                .addValue("key", key)
                .addValue("label", req.label().trim())
                .addValue("help", req.helpText() != null ? req.helpText().trim() : null)
                .addValue("ftype", ftype)
                .addValue("opt", optionsJson)
                .addValue("ord", req.displayOrder())
                .addValue("reqEntry", req.requiredOnEntry())
                .addValue("createdBy", actor.username())
        );

        revisionService.initializeRevision("custom_field_definitions", id.toString(), actor.username());
        auditService.recordCatalogMutation(correlationId, actor, "custom_field_definitions", id.toString(), "CREATE", null, req, "Created custom field " + key);
        return getDefinitionById(id);
    }

    @Transactional
    public CustomFieldDefinitionDto updateDefinition(
        String idStr,
        UpdateFieldDefinitionRequest req,
        AdminPrincipal actor,
        String correlationId
    ) {
        UUID id = parseUuid(idStr);
        CustomFieldDefinitionDto current = getDefinitionById(id);
        revisionService.verifyAndBump("custom_field_definitions", id.toString(), req.expectedRevision(), actor.username(), current);

        String requestedType = req.fieldType() == null ? current.fieldType() : req.fieldType().trim().toUpperCase();
        if (!requestedType.equals(current.fieldType()) && current.usageCount() > 0) {
            throw new AdminValidationException(
                "Cannot change field type from " + current.fieldType() + " to " + requestedType
                    + " while " + current.usageCount() + " stored values exist without a conversion plan.",
                Map.of("fieldType", "Incompatible type change blocked while values exist.")
            );
        }

        Map<String, String> errors = new LinkedHashMap<>();
        if (req.label() == null || req.label().isBlank() || req.label().length() > 120) {
            errors.put("label", "Label is required (max 120 characters).");
        }
        if ("SELECT".equals(requestedType) && (req.options() == null || req.options().isEmpty())) {
            errors.put("options", "Select fields require at least one option.");
        }
        if (!errors.isEmpty()) {
            throw new AdminValidationException("Invalid custom field update.", errors);
        }

        jdbc.update(
            """
            UPDATE admin_ops.custom_field_definitions
            SET label = :label,
                help_text = :help,
                field_type = :ftype,
                options_json = CAST(:opt AS JSONB),
                display_order = :ord,
                required_on_entry = :reqEntry,
                active = :active,
                revision = revision + 1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
            """,
            new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("label", req.label().trim())
                .addValue("help", req.helpText() != null ? req.helpText().trim() : null)
                .addValue("ftype", requestedType)
                .addValue("opt", writeOptionsJson(req.options()))
                .addValue("ord", req.displayOrder())
                .addValue("reqEntry", req.requiredOnEntry())
                .addValue("active", req.active())
        );

        CustomFieldDefinitionDto updated = getDefinitionById(id);
        auditService.recordCatalogMutation(correlationId, actor, "custom_field_definitions", id.toString(), "UPDATE", current, updated, "Updated custom field definition");
        return updated;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> loadCustomValues(String resourceType, String entityId) {
        TypedValueTable tbl = RESOURCE_VALUE_TABLES.get(resourceType);
        if (tbl == null || entityId == null || entityId.isBlank()) {
            return Map.of();
        }
        String sql = """
            SELECT d.field_key, d.field_type,
                   v.val_text, v.val_integer, v.val_decimal, v.val_date, v.val_boolean
            FROM admin_ops.custom_field_definitions d
            LEFT JOIN %s v
              ON v.field_definition_id = d.id AND v.%s = :entityId
            WHERE d.resource_type = :resType AND d.active = TRUE
            ORDER BY d.display_order ASC, d.field_key ASC
            """.formatted(tbl.tableName(), tbl.fkColumn());

        Map<String, Object> result = new LinkedHashMap<>();
        jdbc.query(
            sql,
            Map.of("entityId", entityId, "resType", resourceType),
            rs -> {
                String key = rs.getString("field_key");
                String ftype = rs.getString("field_type");
                Object value = switch (ftype) {
                    case "INTEGER" -> rs.getObject("val_integer");
                    case "DECIMAL" -> rs.getBigDecimal("val_decimal");
                    case "DATE" -> rs.getDate("val_date") != null ? rs.getDate("val_date").toLocalDate().toString() : null;
                    case "BOOLEAN" -> rs.getObject("val_boolean");
                    default -> rs.getString("val_text");
                };
                result.put(key, value);
            }
        );
        return result;
    }

    @Transactional
    public void saveCustomValues(
        String resourceType,
        String entityId,
        Map<String, Object> incomingValues,
        boolean enforceRequired
    ) {
        TypedValueTable tbl = RESOURCE_VALUE_TABLES.get(resourceType);
        if (tbl == null || (incomingValues == null && !enforceRequired)) {
            return;
        }
        Map<String, Object> safeIncoming = incomingValues != null ? incomingValues : Map.of();
        List<CustomFieldDefinitionDto> defs = listDefinitions(resourceType).stream()
            .filter(CustomFieldDefinitionDto::active)
            .toList();

        Map<String, String> errors = new LinkedHashMap<>();
        for (CustomFieldDefinitionDto def : defs) {
            boolean provided = safeIncoming.containsKey(def.fieldKey());
            Object raw = safeIncoming.get(def.fieldKey());

            if (!provided && enforceRequired && def.requiredOnEntry()) {
                errors.put("customFields." + def.fieldKey(), def.label() + " is required.");
                continue;
            }
            if (!provided) {
                continue;
            }
            if (raw == null || (raw instanceof String s && s.isBlank())) {
                if (def.requiredOnEntry()) {
                    errors.put("customFields." + def.fieldKey(), def.label() + " is required.");
                    continue;
                }
                jdbc.update(
                    "DELETE FROM " + tbl.tableName() + " WHERE " + tbl.fkColumn() + " = :eid AND field_definition_id = :defId",
                    Map.of("eid", entityId, "defId", UUID.fromString(def.id()))
                );
                continue;
            }

            String valText = null;
            Long valInt = null;
            BigDecimal valDec = null;
            LocalDate valDate = null;
            Boolean valBool = null;

            try {
                switch (def.fieldType()) {
                    case "INTEGER" -> valInt = Long.parseLong(String.valueOf(raw).trim());
                    case "DECIMAL" -> valDec = new BigDecimal(String.valueOf(raw).trim());
                    case "DATE" -> valDate = LocalDate.parse(String.valueOf(raw).trim());
                    case "BOOLEAN" -> {
                        if (raw instanceof Boolean b) {
                            valBool = b;
                        } else {
                            String bs = String.valueOf(raw).trim().toLowerCase();
                            if (!"true".equals(bs) && !"false".equals(bs)) {
                                throw new IllegalArgumentException("Expected boolean");
                            }
                            valBool = Boolean.parseBoolean(bs);
                        }
                    }
                    case "SELECT" -> {
                        valText = String.valueOf(raw).trim();
                        if (def.options() != null && !def.options().contains(valText)) {
                            errors.put("customFields." + def.fieldKey(), "Must be one of " + def.options());
                            continue;
                        }
                    }
                    default -> valText = String.valueOf(raw);
                }
            } catch (Exception ex) {
                errors.put("customFields." + def.fieldKey(), "Invalid value for " + def.fieldType() + " field.");
                continue;
            }

            String upsertSql = """
                INSERT INTO %s (%s, field_definition_id, val_text, val_integer, val_decimal, val_date, val_boolean, updated_at)
                VALUES (:eid, :defId, :vText, :vInt, :vDec, :vDate, :vBool, CURRENT_TIMESTAMP)
                ON CONFLICT (%s, field_definition_id) DO UPDATE SET
                    val_text = EXCLUDED.val_text,
                    val_integer = EXCLUDED.val_integer,
                    val_decimal = EXCLUDED.val_decimal,
                    val_date = EXCLUDED.val_date,
                    val_boolean = EXCLUDED.val_boolean,
                    updated_at = CURRENT_TIMESTAMP
                """.formatted(tbl.tableName(), tbl.fkColumn(), tbl.fkColumn());

            jdbc.update(
                upsertSql,
                new MapSqlParameterSource()
                    .addValue("eid", entityId)
                    .addValue("defId", UUID.fromString(def.id()))
                    .addValue("vText", valText)
                    .addValue("vInt", valInt)
                    .addValue("vDec", valDec)
                    .addValue("vDate", valDate != null ? Date.valueOf(valDate) : null)
                    .addValue("vBool", valBool)
            );
        }

        if (!errors.isEmpty()) {
            throw new AdminValidationException("Custom field values failed validation.", errors);
        }
    }

    @Transactional(readOnly = true)
    public CustomFieldDefinitionDto getDefinitionById(UUID id) {
        var rows = jdbc.query(
            """
            SELECT id, resource_type, field_key, label, help_text, field_type,
                   options_json::text AS options_json, display_order, required_on_entry, active, revision
            FROM admin_ops.custom_field_definitions
            WHERE id = :id
            """,
            Map.of("id", id),
            (rs, idx) -> {
                String resType = rs.getString("resource_type");
                long usage = countUsage(resType, id);
                long total = countParentRows(resType);
                return new CustomFieldDefinitionDto(
                    id.toString(),
                    resType,
                    rs.getString("field_key"),
                    rs.getString("label"),
                    rs.getString("help_text"),
                    rs.getString("field_type"),
                    parseOptions(rs.getString("options_json")),
                    rs.getInt("display_order"),
                    rs.getBoolean("required_on_entry"),
                    rs.getBoolean("active"),
                    rs.getLong("revision"),
                    usage,
                    Math.max(0L, total - usage)
                );
            }
        );
        if (rows.isEmpty()) {
            throw new ResourceNotFoundException("Custom field definition not found.");
        }
        return rows.getFirst();
    }

    private long countUsage(String resourceType, UUID defId) {
        TypedValueTable tbl = RESOURCE_VALUE_TABLES.get(resourceType);
        if (tbl == null) return 0L;
        Long cnt = jdbc.queryForObject(
            "SELECT COUNT(*) FROM " + tbl.tableName() + " WHERE field_definition_id = :id",
            Map.of("id", defId),
            Long.class
        );
        return cnt != null ? cnt : 0L;
    }

    private long countParentRows(String resourceType) {
        if (!RESOURCE_VALUE_TABLES.containsKey(resourceType)) return 0L;
        Long cnt = jdbc.queryForObject("SELECT COUNT(*) FROM public." + resourceType, Map.of(), Long.class);
        return cnt != null ? cnt : 0L;
    }

    private UUID parseUuid(String raw) {
        try {
            return UUID.fromString(raw);
        } catch (Exception ex) {
            throw new ResourceNotFoundException("Invalid field definition ID.");
        }
    }

    private List<String> parseOptions(String rawJson) {
        if (rawJson == null || rawJson.isBlank()) return List.of();
        try {
            return objectMapper.readValue(rawJson, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of();
        }
    }

    private String writeOptionsJson(List<String> options) {
        if (options == null || options.isEmpty()) return null;
        try {
            return objectMapper.writeValueAsString(options.stream().map(String::trim).filter(s -> !s.isEmpty()).toList());
        } catch (Exception ex) {
            return "[]";
        }
    }
}
