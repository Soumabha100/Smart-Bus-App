package com.smartbus.admin.catalog;

import com.smartbus.admin.catalog.AdminCatalogDtos.ColumnMetadataDto;
import com.smartbus.admin.catalog.AdminCatalogDtos.ResourceMetadataDto;
import com.smartbus.admin.catalog.AdminCatalogDtos.TableRelationshipDto;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Inspects verified PostgreSQL catalog metadata exclusively for the closed CatalogResource allowlist.
 * Never exposes users, saved travellers, AI history, migration history, or admin_ops tables.
 */
@Service
@Transactional(readOnly = true)
public class AdminMetadataService {

    private static final Set<String> NON_EDITABLE_COLUMNS = Set.of("id", "created_at");
    private static final Map<CatalogResource, Set<String>> PK_COLUMNS = Map.of(
        CatalogResource.BUS_OPERATORS, Set.of("operator_id"),
        CatalogResource.BUS_STOPS, Set.of("stop_id"),
        CatalogResource.BUS_CITIES, Set.of("city_id"),
        CatalogResource.BUS_STOP_CITIES, Set.of("stop_id", "city_id"),
        CatalogResource.BUS_ROUTES, Set.of("route_id"),
        CatalogResource.BUS_ROUTE_STOPS, Set.of("id"),
        CatalogResource.BUS_SERVICES, Set.of("route_id")
    );

    private final NamedParameterJdbcTemplate jdbc;

    public AdminMetadataService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<ResourceMetadataDto> listAllMetadata() {
        return Arrays.stream(CatalogResource.values())
            .map(this::getMetadata)
            .toList();
    }

    public ResourceMetadataDto getMetadata(CatalogResource resource) {
        String table = resource.getTableName();
        Long countVal = jdbc.queryForObject(
            "SELECT COUNT(*) FROM public." + table,
            Map.of(),
            Long.class
        );
        long rowCount = countVal != null ? countVal : 0L;

        List<TableRelationshipDto> relationships = loadRelationships(table);
        Map<String, TableRelationshipDto> outgoingByCol = relationships.stream()
            .filter(r -> "OUTGOING".equals(r.direction()))
            .collect(java.util.stream.Collectors.toMap(
                TableRelationshipDto::fromColumn, r -> r, (a, b) -> a
            ));

        Set<String> pkCols = PK_COLUMNS.getOrDefault(resource, Set.of());

        List<ColumnMetadataDto> columns = jdbc.query(
            """
            SELECT column_name, data_type, is_nullable, column_default
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = :table
            ORDER BY ordinal_position ASC
            """,
            Map.of("table", table),
            (rs, idx) -> {
                String col = rs.getString("column_name");
                boolean isPk = pkCols.contains(col);
                boolean editable = !NON_EDITABLE_COLUMNS.contains(col) && !(isPk && resource != CatalogResource.BUS_STOP_CITIES);
                TableRelationshipDto fk = outgoingByCol.get(col);
                return new ColumnMetadataDto(
                    col,
                    rs.getString("data_type"),
                    "YES".equalsIgnoreCase(rs.getString("is_nullable")),
                    rs.getString("column_default"),
                    isPk,
                    editable,
                    fk != null ? fk.toTable() : null,
                    fk != null ? fk.toColumn() : null
                );
            }
        );

        return new ResourceMetadataDto(
            resource.getResourceName(),
            table,
            resource.getDisplayName(),
            resource.isCompositeKey(),
            rowCount,
            columns,
            relationships
        );
    }

    private List<TableRelationshipDto> loadRelationships(String table) {
        return jdbc.query(
            """
            SELECT con.conname AS constraint_name,
                   src.relname AS from_table,
                   att_src.attname AS from_column,
                   tgt.relname AS to_table,
                   att_tgt.attname AS to_column,
                   CASE con.confdeltype
                       WHEN 'c' THEN 'CASCADE'
                       WHEN 'n' THEN 'SET NULL'
                       WHEN 'd' THEN 'SET DEFAULT'
                       WHEN 'r' THEN 'RESTRICT'
                       ELSE 'NO ACTION'
                   END AS delete_rule
            FROM pg_constraint con
            JOIN pg_class src ON src.oid = con.conrelid
            JOIN pg_namespace nsp_src ON nsp_src.oid = src.relnamespace
            JOIN pg_class tgt ON tgt.oid = con.confrelid
            JOIN pg_namespace nsp_tgt ON nsp_tgt.oid = tgt.relnamespace
            JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS u(src_att, tgt_att, ord) ON true
            JOIN pg_attribute att_src ON att_src.attrelid = src.oid AND att_src.attnum = u.src_att
            JOIN pg_attribute att_tgt ON att_tgt.attrelid = tgt.oid AND att_tgt.attnum = u.tgt_att
            WHERE con.contype = 'f'
              AND nsp_src.nspname = 'public'
              AND nsp_tgt.nspname = 'public'
              AND (src.relname = :table OR tgt.relname = :table)
            ORDER BY con.conname ASC, u.ord ASC
            """,
            Map.of("table", table),
            (rs, idx) -> {
                String fromTbl = rs.getString("from_table");
                String dir = table.equals(fromTbl) ? "OUTGOING" : "INCOMING";
                return new TableRelationshipDto(
                    rs.getString("constraint_name"),
                    fromTbl,
                    rs.getString("from_column"),
                    rs.getString("to_table"),
                    rs.getString("to_column"),
                    rs.getString("delete_rule"),
                    dir
                );
            }
        );
    }
}
