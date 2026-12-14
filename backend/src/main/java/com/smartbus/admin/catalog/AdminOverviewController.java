package com.smartbus.admin.catalog;

import com.smartbus.admin.catalog.AdminCatalogDtos.OverviewCountsDto;
import com.smartbus.admin.catalog.AdminCatalogDtos.OverviewResponse;
import com.smartbus.admin.catalog.AdminCatalogDtos.RecentActivityItem;
import com.smartbus.admin.config.LocalAdminProperties;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin/overview")
public class AdminOverviewController {

    private final NamedParameterJdbcTemplate jdbc;
    private final LocalAdminProperties props;

    public AdminOverviewController(NamedParameterJdbcTemplate jdbc, LocalAdminProperties props) {
        this.jdbc = jdbc;
        this.props = props;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<OverviewResponse> getOverview() {
        OverviewCountsDto counts = new OverviewCountsDto(
            countQuery("SELECT COUNT(*) FROM public.bus_operators"),
            countQuery("SELECT COUNT(*) FROM public.bus_stops"),
            countQuery("SELECT COUNT(*) FROM public.bus_cities"),
            countQuery("SELECT COUNT(*) FROM public.bus_stop_cities"),
            countQuery("SELECT COUNT(*) FROM public.bus_routes"),
            countQuery("SELECT COUNT(*) FROM public.bus_services"),
            countQuery("SELECT COUNT(*) FROM public.bus_route_stops"),
            countQuery("""
                SELECT COUNT(*) FROM public.bus_routes r
                WHERE NOT EXISTS (SELECT 1 FROM public.bus_services s WHERE s.route_id = r.route_id)
                """),
            countQuery("""
                SELECT COUNT(*) FROM public.bus_routes r
                WHERE NOT EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
                """),
            countQuery("""
                SELECT COUNT(*) FROM public.bus_stops bs
                WHERE NOT EXISTS (SELECT 1 FROM public.bus_stop_cities sc WHERE sc.stop_id = bs.stop_id)
                """)
        );

        List<RecentActivityItem> recent = jdbc.query(
            """
            SELECT id, actor_username, resource_type, resource_key, action, outcome,
                   TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_utc
            FROM admin_ops.admin_audit_events
            ORDER BY created_at DESC, id DESC
            LIMIT 12
            """,
            Map.of(),
            (rs, idx) -> new RecentActivityItem(
                rs.getLong("id"),
                rs.getString("actor_username"),
                rs.getString("resource_type"),
                rs.getString("resource_key"),
                rs.getString("action"),
                rs.getString("outcome"),
                rs.getString("created_utc")
            )
        );

        return ResponseEntity.ok(new OverviewResponse(
            props.getDb().resolvedSafeTargetLabel(),
            props.getDb().getTargetMode(),
            counts,
            recent
        ));
    }

    private long countQuery(String sql) {
        Long cnt = jdbc.queryForObject(sql, Map.of(), Long.class);
        return cnt != null ? cnt : 0L;
    }
}
