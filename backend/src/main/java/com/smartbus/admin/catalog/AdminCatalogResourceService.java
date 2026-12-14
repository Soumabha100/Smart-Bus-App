package com.smartbus.admin.catalog;

import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminAuthService;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.catalog.AdminCatalogDtos.DeleteImpactItem;
import com.smartbus.admin.catalog.AdminCatalogDtos.DeleteImpactResponse;
import com.smartbus.admin.catalog.AdminCatalogDtos.PagedResourceResponse;
import com.smartbus.admin.catalog.AdminCatalogDtos.ResourceRecordResponse;
import com.smartbus.admin.customfields.AdminCustomFieldService;
import com.smartbus.admin.revision.RevisionService;
import com.smartbus.admin.web.AdminExceptionHandler.AdminValidationException;
import com.smartbus.admin.web.AdminExceptionHandler.BlockedOperationException;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Time;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Shared validated domain service backing all 7 catalog screens and Table Explorer.
 * Enforces identical validation, revision checks, custom field storage, relationship links,
 * and safe dependency-checked deletion across every admin entry point.
 */
@Service
public class AdminCatalogResourceService {

    private static final int MAX_PAGE_SIZE = 50;
    private static final Set<String> VALID_SERVICE_TYPES = Set.of("Government", "Private");
    private static final Set<String> VALID_VERIFICATION_STATUSES = Set.of("VERIFIED", "PARTIAL", "DIRECTORY_ONLY", "UNVERIFIED");

    private final NamedParameterJdbcTemplate jdbc;
    private final AdminCatalogValidator validator;
    private final RevisionService revisionService;
    private final AdminAuditService auditService;
    private final AdminCustomFieldService customFieldService;
    private final AdminAuthService authService;

    public AdminCatalogResourceService(
        NamedParameterJdbcTemplate jdbc,
        AdminCatalogValidator validator,
        RevisionService revisionService,
        AdminAuditService auditService,
        AdminCustomFieldService customFieldService,
        AdminAuthService authService
    ) {
        this.jdbc = jdbc;
        this.validator = validator;
        this.revisionService = revisionService;
        this.auditService = auditService;
        this.customFieldService = customFieldService;
        this.authService = authService;
    }

    @Transactional(readOnly = true)
    public PagedResourceResponse listPaged(
        CatalogResource resource,
        String q,
        String filterServiceType,
        Boolean filterIsAc,
        String filterDistrict,
        String filterRouteId,
        String filterStopId,
        String filterCityId,
        String filterOperatorId,
        String sortBy,
        String sortDir,
        int page,
        int size
    ) {
        int safeSize = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
        int safePage = Math.max(0, page);
        String normQ = q == null ? "" : q.trim().toLowerCase();
        String svcType = filterServiceType == null ? "" : filterServiceType.trim().toLowerCase();
        String district = filterDistrict == null ? "" : filterDistrict.trim().toLowerCase();
        String routeId = filterRouteId == null ? "" : filterRouteId.trim();
        String stopId = filterStopId == null ? "" : filterStopId.trim();
        String cityId = filterCityId == null ? "" : filterCityId.trim();
        String opId = filterOperatorId == null ? "" : filterOperatorId.trim();
        boolean desc = "desc".equalsIgnoreCase(sortDir);
        String dirSql = desc ? "DESC" : "ASC";
        String sortCol = resource.resolveSortColumn(sortBy);

        MapSqlParameterSource params = new MapSqlParameterSource()
            .addValue("q", normQ)
            .addValue("svcType", svcType)
            .addValue("hasAc", filterIsAc != null)
            .addValue("acVal", Boolean.TRUE.equals(filterIsAc))
            .addValue("district", district)
            .addValue("routeId", routeId)
            .addValue("stopId", stopId)
            .addValue("cityId", cityId)
            .addValue("opId", opId)
            .addValue("limit", safeSize)
            .addValue("offset", (long) safePage * safeSize);

        return switch (resource) {
            case BUS_OPERATORS -> queryOperators(params, sortCol, dirSql, safePage, safeSize);
            case BUS_STOPS -> queryStops(params, sortCol, dirSql, safePage, safeSize);
            case BUS_CITIES -> queryCities(params, sortCol, dirSql, safePage, safeSize);
            case BUS_STOP_CITIES -> queryStopCities(params, sortCol, dirSql, safePage, safeSize);
            case BUS_ROUTES -> queryRoutes(params, sortCol, dirSql, safePage, safeSize);
            case BUS_ROUTE_STOPS -> queryRouteStops(params, sortCol, dirSql, safePage, safeSize);
            case BUS_SERVICES -> queryServices(params, sortCol, dirSql, safePage, safeSize);
        };
    }

    @Transactional(readOnly = true)
    public ResourceRecordResponse getDetail(CatalogResource resource, String key) {
        Map<String, Object> data = fetchRecordMap(resource, key);
        if (data == null) {
            throw new ResourceNotFoundException(resource.getDisplayName() + " record '" + key + "' not found.");
        }
        long revision = revisionService.currentRevision(resource.getResourceName(), key);
        Map<String, Object> customValues = resource.isCompositeKey() || resource == CatalogResource.BUS_ROUTE_STOPS
            ? Map.of()
            : customFieldService.loadCustomValues(resource.getResourceName(), key);
        Map<String, List<Map<String, Object>>> relationships = loadRecordRelationships(resource, key, data);
        return new ResourceRecordResponse(resource.getResourceName(), key, revision, data, customValues, relationships);
    }

    @Transactional
    public ResourceRecordResponse createRecord(
        CatalogResource resource,
        Map<String, Object> payload,
        AdminPrincipal actor,
        String correlationId
    ) {
        String key = switch (resource) {
            case BUS_OPERATORS -> createOperator(payload);
            case BUS_STOPS -> createStop(payload);
            case BUS_CITIES -> createCity(payload);
            case BUS_STOP_CITIES -> createStopCity(payload);
            case BUS_ROUTES -> createRoute(payload);
            case BUS_ROUTE_STOPS -> createRouteStop(payload);
            case BUS_SERVICES -> throw new AdminValidationException(
                "Use /api/v1/admin/services/compose to create Bus Services cleanly with operator/route links.",
                Map.of("resource", "Use Bus Service composer.")
            );
        };

        @SuppressWarnings("unchecked")
        Map<String, Object> customFields = payload.get("customFields") instanceof Map<?, ?> m
            ? (Map<String, Object>) m
            : Map.of();
        if (!resource.isCompositeKey() && resource != CatalogResource.BUS_ROUTE_STOPS) {
            customFieldService.saveCustomValues(resource.getResourceName(), key, customFields, true);
        }

        revisionService.initializeRevision(resource.getResourceName(), key, actor.username());
        ResourceRecordResponse created = getDetail(resource, key);
        auditService.recordCatalogMutation(correlationId, actor, resource.getResourceName(), key, "CREATE", null, created.data(), "Created record");
        return created;
    }

    @Transactional
    public ResourceRecordResponse updateRecord(
        CatalogResource resource,
        String key,
        Long expectedRevision,
        Map<String, Object> payload,
        AdminPrincipal actor,
        String correlationId
    ) {
        Map<String, Object> before = fetchRecordMap(resource, key);
        if (before == null) {
            throw new ResourceNotFoundException(resource.getDisplayName() + " record '" + key + "' not found.");
        }

        revisionService.verifyAndBump(resource.getResourceName(), key, expectedRevision, actor.username(), before);

        switch (resource) {
            case BUS_OPERATORS -> updateOperator(key, payload);
            case BUS_STOPS -> updateStop(key, payload);
            case BUS_CITIES -> updateCity(key, payload);
            case BUS_STOP_CITIES -> throw new BlockedOperationException("Composite stop-city links cannot edit PKs in place; unlink and add the intended mapping.");
            case BUS_ROUTES -> updateRoute(key, payload);
            case BUS_ROUTE_STOPS -> updateRouteStop(key, payload);
            case BUS_SERVICES -> updateServiceDirect(key, payload);
        }

        @SuppressWarnings("unchecked")
        Map<String, Object> customFields = payload.get("customFields") instanceof Map<?, ?> m
            ? (Map<String, Object>) m
            : null;
        if (customFields != null && !resource.isCompositeKey() && resource != CatalogResource.BUS_ROUTE_STOPS) {
            customFieldService.saveCustomValues(resource.getResourceName(), key, customFields, false);
        }

        ResourceRecordResponse updated = getDetail(resource, key);
        auditService.recordCatalogMutation(correlationId, actor, resource.getResourceName(), key, "UPDATE", before, updated.data(), "Updated record");
        return updated;
    }

    @Transactional(readOnly = true)
    public DeleteImpactResponse previewDeleteImpact(CatalogResource resource, String key) {
        Map<String, Object> row = fetchRecordMap(resource, key);
        if (row == null) {
            throw new ResourceNotFoundException(resource.getDisplayName() + " record '" + key + "' not found.");
        }
        long revision = revisionService.currentRevision(resource.getResourceName(), key);
        List<DeleteImpactItem> impacts = new ArrayList<>();
        boolean eligible = true;
        String blockReason = null;
        String displayName = key;

        switch (resource) {
            case BUS_OPERATORS -> {
                displayName = String.valueOf(row.get("operator_name"));
                long svcCount = countByParam("SELECT COUNT(*) FROM public.bus_services WHERE operator_id = :k", key);
                if (svcCount > 0) {
                    eligible = false;
                    blockReason = svcCount + " bus service(s) depend on this operator. Reassign or remove those services first.";
                }
                impacts.add(new DeleteImpactItem("bus_services", svcCount, svcCount > 0 ? "BLOCKS_DELETE" : "NONE", "Services referencing this operator"));
            }
            case BUS_STOPS -> {
                displayName = String.valueOf(row.get("stop_name"));
                long origRoutes = countByParam("SELECT COUNT(*) FROM public.bus_routes WHERE origin_stop_id = :k", key);
                long destRoutes = countByParam("SELECT COUNT(*) FROM public.bus_routes WHERE destination_stop_id = :k", key);
                long pathVisits = countByParam("SELECT COUNT(*) FROM public.bus_route_stops WHERE stop_id = :k", key);
                long cityLinks = countByParam("SELECT COUNT(*) FROM public.bus_stop_cities WHERE stop_id = :k", key);
                if (origRoutes + destRoutes + pathVisits > 0) {
                    eligible = false;
                    blockReason = "Stop is referenced by active routes or route stop sequences. Remove/reassign route references first.";
                }
                impacts.add(new DeleteImpactItem("bus_routes (origin)", origRoutes, origRoutes > 0 ? "BLOCKS_DELETE" : "NONE", "Routes starting at this stop"));
                impacts.add(new DeleteImpactItem("bus_routes (destination)", destRoutes, destRoutes > 0 ? "BLOCKS_DELETE" : "NONE", "Routes terminating at this stop"));
                impacts.add(new DeleteImpactItem("bus_route_stops", pathVisits, pathVisits > 0 ? "BLOCKS_DELETE" : "NONE", "Route paths visiting this stop"));
                impacts.add(new DeleteImpactItem("bus_stop_cities", cityLinks, cityLinks > 0 ? "CASCADES" : "NONE", "Stop-city links detached if deleted"));
            }
            case BUS_CITIES -> {
                displayName = String.valueOf(row.get("city_name"));
                long mapped = countByParam("SELECT COUNT(*) FROM public.bus_stop_cities WHERE city_id = :k", key);
                impacts.add(new DeleteImpactItem("bus_stop_cities", mapped, mapped > 0 ? "CASCADES" : "NONE", "Stop-city links removed cleanly (stops preserved)"));
            }
            case BUS_STOP_CITIES -> {
                displayName = row.get("stop_id") + " ↔ " + row.get("city_id");
                impacts.add(new DeleteImpactItem("bus_stop_cities", 1, "UNLINKS", "Removes stop-to-city link only; stops and cities stay intact"));
            }
            case BUS_ROUTES -> {
                displayName = row.get("public_route_number") + " (" + row.get("direction") + ")";
                long svcCount = countByParam("SELECT COUNT(*) FROM public.bus_services WHERE route_id = :k", key);
                long visitCount = countByParam("SELECT COUNT(*) FROM public.bus_route_stops WHERE route_id = :k", key);
                if (svcCount > 0) {
                    eligible = false;
                    blockReason = "A Bus Service is still attached to this route. Remove the Bus Service first before deleting the route.";
                }
                impacts.add(new DeleteImpactItem("bus_services", svcCount, svcCount > 0 ? "BLOCKS_DELETE" : "NONE", "Attached bookable service"));
                impacts.add(new DeleteImpactItem("bus_route_stops", visitCount, visitCount > 0 ? "CASCADES" : "NONE", "Ordered stop visits on this route (physical bus stops preserved)"));
            }
            case BUS_ROUTE_STOPS -> {
                displayName = row.get("route_id") + " #" + row.get("stop_sequence");
                impacts.add(new DeleteImpactItem("bus_route_stops", 1, "UNLINKS", "Unlinks this stop visit only; parent route and bus stop remain intact"));
            }
            case BUS_SERVICES -> {
                displayName = String.valueOf(row.get("published_bus_name"));
                impacts.add(new DeleteImpactItem("bus_services", 1, "DELETES_ROW", "Removes scheduled service row; shared operator, route, and stops remain intact"));
            }
        }

        return new DeleteImpactResponse(
            resource.getResourceName(), key, displayName, eligible, blockReason, revision, impacts
        );
    }

    @Transactional
    public void deleteRecord(
        CatalogResource resource,
        String key,
        Long expectedRevision,
        String reauthToken,
        String changeReason,
        AdminPrincipal actor,
        String correlationId
    ) {
        authService.verifyAndConsumeReauthToken(
            actor, reauthToken, "DELETE:" + resource.getResourceName(), key
        );

        Map<String, Object> before = fetchRecordMap(resource, key);
        if (before == null) {
            throw new ResourceNotFoundException(resource.getDisplayName() + " record '" + key + "' not found.");
        }

        DeleteImpactResponse impact = previewDeleteImpact(resource, key);
        if (!impact.eligibleForDelete()) {
            auditService.recordConflictOrDenial(
                correlationId, actor, "DELETE_BLOCKED", resource.getResourceName(), key, "DELETE", impact.blockReason()
            );
            throw new BlockedOperationException(impact.blockReason());
        }

        revisionService.verifyAndBump(resource.getResourceName(), key, expectedRevision, actor.username(), before);

        switch (resource) {
            case BUS_OPERATORS -> jdbc.update("DELETE FROM public.bus_operators WHERE operator_id = :k", Map.of("k", key));
            case BUS_STOPS -> jdbc.update("DELETE FROM public.bus_stops WHERE stop_id = :k", Map.of("k", key));
            case BUS_CITIES -> jdbc.update("DELETE FROM public.bus_cities WHERE city_id = :k", Map.of("k", key));
            case BUS_STOP_CITIES -> {
                String[] parts = parseCompositeStopCity(key);
                jdbc.update(
                    "DELETE FROM public.bus_stop_cities WHERE stop_id = :sid AND city_id = :cid",
                    Map.of("sid", parts[0], "cid", parts[1])
                );
            }
            case BUS_ROUTES -> jdbc.update("DELETE FROM public.bus_routes WHERE route_id = :k", Map.of("k", key));
            case BUS_ROUTE_STOPS -> jdbc.update("DELETE FROM public.bus_route_stops WHERE id = :id", Map.of("id", Long.parseLong(key)));
            case BUS_SERVICES -> jdbc.update("DELETE FROM public.bus_services WHERE route_id = :k", Map.of("k", key));
        }

        revisionService.removeRevision(resource.getResourceName(), key);
        auditService.recordCatalogMutation(
            correlationId, actor, resource.getResourceName(), key, "DELETE",
            before, null, changeReason != null && !changeReason.isBlank() ? changeReason.trim() : "Owner verified delete"
        );
    }

    // === Query implementations per resource (explicit columns + safe tie-breakers) ===

    private PagedResourceResponse queryOperators(MapSqlParameterSource params, String sortCol, String dirSql, int page, int size) {
        String where = """
            WHERE (:q = '' OR LOWER(o.operator_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.operator_name) LIKE CONCAT('%', :q, '%'))
              AND (:svcType = '' OR LOWER(o.service_type) = :svcType)
            """;
        long total = countWhere("SELECT COUNT(*) FROM public.bus_operators o " + where, params);
        List<Map<String, Object>> items = jdbc.queryForList(
            """
            SELECT o.operator_id, o.operator_name, o.service_type, o.created_at,
                   (SELECT COUNT(*) FROM public.bus_services s WHERE s.operator_id = o.operator_id) AS service_count
            FROM public.bus_operators o
            """ + where + " ORDER BY o." + sortCol + " " + dirSql + ", o.operator_id ASC LIMIT :limit OFFSET :offset",
            params
        );
        return paged(CatalogResource.BUS_OPERATORS, items, page, size, total);
    }

    private PagedResourceResponse queryStops(MapSqlParameterSource params, String sortCol, String dirSql, int page, int size) {
        String where = """
            WHERE (:q = '' OR LOWER(s.stop_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(s.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(s.locality) LIKE CONCAT('%', :q, '%')
                   OR LOWER(s.district) LIKE CONCAT('%', :q, '%'))
              AND (:district = '' OR LOWER(s.district) = :district)
            """;
        long total = countWhere("SELECT COUNT(*) FROM public.bus_stops s " + where, params);
        List<Map<String, Object>> items = jdbc.queryForList(
            """
            SELECT s.stop_id, s.stop_name, s.locality, s.district, s.state, s.latitude, s.longitude, s.created_at,
                   (SELECT COUNT(*) FROM public.bus_stop_cities sc WHERE sc.stop_id = s.stop_id) AS city_count,
                   COALESCE((
                       SELECT STRING_AGG(bc.city_name, ', ' ORDER BY bc.city_name)
                       FROM public.bus_stop_cities sc
                       JOIN public.bus_cities bc ON bc.city_id = sc.city_id
                       WHERE sc.stop_id = s.stop_id
                   ), '') AS mapped_city_names
            FROM public.bus_stops s
            """ + where + " ORDER BY s." + sortCol + " " + dirSql + ", s.stop_id ASC LIMIT :limit OFFSET :offset",
            params
        );
        return paged(CatalogResource.BUS_STOPS, items, page, size, total);
    }

    private PagedResourceResponse queryCities(MapSqlParameterSource params, String sortCol, String dirSql, int page, int size) {
        String where = """
            WHERE (:q = '' OR LOWER(c.city_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(c.city_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(c.district) LIKE CONCAT('%', :q, '%'))
              AND (:district = '' OR LOWER(c.district) = :district)
            """;
        long total = countWhere("SELECT COUNT(*) FROM public.bus_cities c " + where, params);
        List<Map<String, Object>> items = jdbc.queryForList(
            """
            SELECT c.city_id, c.city_name, c.district, c.state,
                   (SELECT COUNT(*) FROM public.bus_stop_cities sc WHERE sc.city_id = c.city_id) AS stop_count
            FROM public.bus_cities c
            """ + where + " ORDER BY c." + sortCol + " " + dirSql + ", c.city_id ASC LIMIT :limit OFFSET :offset",
            params
        );
        return paged(CatalogResource.BUS_CITIES, items, page, size, total);
    }

    private PagedResourceResponse queryStopCities(MapSqlParameterSource params, String sortCol, String dirSql, int page, int size) {
        String where = """
            WHERE (:stopId = '' OR sc.stop_id = :stopId)
              AND (:cityId = '' OR sc.city_id = :cityId)
              AND (:q = '' OR LOWER(bs.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bc.city_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(sc.stop_id) LIKE CONCAT('%', :q, '%'))
            """;
        long total = countWhere(
            "SELECT COUNT(*) FROM public.bus_stop_cities sc JOIN public.bus_stops bs ON bs.stop_id = sc.stop_id JOIN public.bus_cities bc ON bc.city_id = sc.city_id " + where,
            params
        );
        List<Map<String, Object>> items = jdbc.queryForList(
            """
            SELECT sc.stop_id, bs.stop_name, bs.locality, bs.district,
                   sc.city_id, bc.city_name, bc.district AS city_district
            FROM public.bus_stop_cities sc
            JOIN public.bus_stops bs ON bs.stop_id = sc.stop_id
            JOIN public.bus_cities bc ON bc.city_id = sc.city_id
            """ + where + " ORDER BY sc." + sortCol + " " + dirSql + ", sc.stop_id ASC, sc.city_id ASC LIMIT :limit OFFSET :offset",
            params
        );
        return paged(CatalogResource.BUS_STOP_CITIES, items, page, size, total);
    }

    private PagedResourceResponse queryRoutes(MapSqlParameterSource params, String sortCol, String dirSql, int page, int size) {
        String where = """
            WHERE (:q = '' OR LOWER(r.route_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(r.public_route_number) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(r.via_summary, '')) LIKE CONCAT('%', :q, '%'))
              AND (:stopId = '' OR r.origin_stop_id = :stopId OR r.destination_stop_id = :stopId
                   OR EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id AND rs.stop_id = :stopId))
            """;
        long total = countWhere(
            "SELECT COUNT(*) FROM public.bus_routes r JOIN public.bus_stops o ON o.stop_id = r.origin_stop_id JOIN public.bus_stops d ON d.stop_id = r.destination_stop_id " + where,
            params
        );
        List<Map<String, Object>> items = jdbc.queryForList(
            """
            SELECT r.route_id, r.public_route_number, r.direction, r.service_category,
                   r.origin_stop_id, o.stop_name AS origin_stop_name,
                   r.destination_stop_id, d.stop_name AS destination_stop_name,
                   r.via_summary, r.source_id, r.verification_status, r.created_at,
                   EXISTS (SELECT 1 FROM public.bus_services s WHERE s.route_id = r.route_id) AS has_service,
                   (SELECT COUNT(*) FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id) AS stop_count
            FROM public.bus_routes r
            JOIN public.bus_stops o ON o.stop_id = r.origin_stop_id
            JOIN public.bus_stops d ON d.stop_id = r.destination_stop_id
            """ + where + " ORDER BY r." + sortCol + " " + dirSql + ", r.route_id ASC LIMIT :limit OFFSET :offset",
            params
        );
        return paged(CatalogResource.BUS_ROUTES, items, page, size, total);
    }

    private PagedResourceResponse queryRouteStops(MapSqlParameterSource params, String sortCol, String dirSql, int page, int size) {
        String where = """
            WHERE (:routeId = '' OR rs.route_id = :routeId)
              AND (:stopId = '' OR rs.stop_id = :stopId)
              AND (:q = '' OR LOWER(rs.route_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bs.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(br.public_route_number) LIKE CONCAT('%', :q, '%'))
            """;
        long total = countWhere(
            "SELECT COUNT(*) FROM public.bus_route_stops rs JOIN public.bus_stops bs ON bs.stop_id = rs.stop_id JOIN public.bus_routes br ON br.route_id = rs.route_id " + where,
            params
        );
        List<Map<String, Object>> items = jdbc.queryForList(
            """
            SELECT rs.id, rs.route_id, br.public_route_number, br.direction,
                   rs.stop_sequence, rs.stop_id, bs.stop_name, bs.locality, bs.district,
                   rs.pickup_allowed, rs.dropoff_allowed
            FROM public.bus_route_stops rs
            JOIN public.bus_stops bs ON bs.stop_id = rs.stop_id
            JOIN public.bus_routes br ON br.route_id = rs.route_id
            """ + where + " ORDER BY rs." + sortCol + " " + dirSql + ", rs.id ASC LIMIT :limit OFFSET :offset",
            params
        );
        return paged(CatalogResource.BUS_ROUTE_STOPS, items, page, size, total);
    }

    private PagedResourceResponse queryServices(MapSqlParameterSource params, String sortCol, String dirSql, int page, int size) {
        String where = """
            WHERE (:q = '' OR LOWER(s.route_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(s.published_bus_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(r.public_route_number) LIKE CONCAT('%', :q, '%')
                   OR LOWER(op.operator_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.stop_name) LIKE CONCAT('%', :q, '%'))
              AND (:opId = '' OR s.operator_id = :opId)
              AND (:svcType = '' OR LOWER(op.service_type) = :svcType)
              AND (:hasAc = FALSE OR s.is_ac = :acVal)
            """;
        long total = countWhere(
            """
            SELECT COUNT(*) FROM public.bus_services s
            JOIN public.bus_routes r ON r.route_id = s.route_id
            JOIN public.bus_operators op ON op.operator_id = s.operator_id
            JOIN public.bus_stops o ON o.stop_id = r.origin_stop_id
            JOIN public.bus_stops d ON d.stop_id = r.destination_stop_id
            """ + where,
            params
        );
        List<Map<String, Object>> items = jdbc.queryForList(
            """
            SELECT s.route_id, s.operator_id, op.operator_name, op.service_type,
                   r.public_route_number, r.direction, r.service_category,
                   o.stop_name AS origin_stop_name, d.stop_name AS destination_stop_name,
                   s.published_bus_name, s.coach_type, s.is_ac, s.seat_type, s.calendar_id,
                   TO_CHAR(s.first_departure, 'HH24:MI') AS first_departure,
                   TO_CHAR(s.last_departure, 'HH24:MI') AS last_departure,
                   s.frequency_min_minutes, s.typical_duration_minutes, s.min_fare_inr,
                   s.source_id, s.verification_status, s.created_at
            FROM public.bus_services s
            JOIN public.bus_routes r ON r.route_id = s.route_id
            JOIN public.bus_operators op ON op.operator_id = s.operator_id
            JOIN public.bus_stops o ON o.stop_id = r.origin_stop_id
            JOIN public.bus_stops d ON d.stop_id = r.destination_stop_id
            """ + where + " ORDER BY s." + sortCol + " " + dirSql + ", s.route_id ASC LIMIT :limit OFFSET :offset",
            params
        );
        return paged(CatalogResource.BUS_SERVICES, items, page, size, total);
    }

    // === Single record detail loaders & relationships ===

    private Map<String, Object> fetchRecordMap(CatalogResource resource, String key) {
        List<Map<String, Object>> rows = switch (resource) {
            case BUS_OPERATORS -> jdbc.queryForList(
                "SELECT operator_id, operator_name, service_type, created_at FROM public.bus_operators WHERE operator_id = :k",
                Map.of("k", key)
            );
            case BUS_STOPS -> jdbc.queryForList(
                "SELECT stop_id, stop_name, locality, district, state, latitude, longitude, created_at FROM public.bus_stops WHERE stop_id = :k",
                Map.of("k", key)
            );
            case BUS_CITIES -> jdbc.queryForList(
                "SELECT city_id, city_name, district, state FROM public.bus_cities WHERE city_id = :k",
                Map.of("k", key)
            );
            case BUS_STOP_CITIES -> {
                String[] parts = parseCompositeStopCity(key);
                yield jdbc.queryForList(
                    "SELECT stop_id, city_id FROM public.bus_stop_cities WHERE stop_id = :sid AND city_id = :cid",
                    Map.of("sid", parts[0], "cid", parts[1])
                );
            }
            case BUS_ROUTES -> jdbc.queryForList(
                """
                SELECT r.route_id, r.public_route_number, r.direction, r.service_category,
                       r.origin_stop_id, r.destination_stop_id, r.via_summary, r.source_id, r.verification_status, r.created_at
                FROM public.bus_routes r WHERE r.route_id = :k
                """,
                Map.of("k", key)
            );
            case BUS_ROUTE_STOPS -> {
                Long idVal = parsePositiveLongOrNull(key);
                if (idVal == null) yield List.of();
                yield jdbc.queryForList(
                    "SELECT id, route_id, stop_sequence, stop_id, pickup_allowed, dropoff_allowed FROM public.bus_route_stops WHERE id = :id",
                    Map.of("id", idVal)
                );
            }
            case BUS_SERVICES -> jdbc.queryForList(
                """
                SELECT s.route_id, s.operator_id, s.published_bus_name, s.coach_type, s.is_ac, s.seat_type,
                       s.calendar_id, TO_CHAR(s.first_departure, 'HH24:MI') AS first_departure,
                       TO_CHAR(s.last_departure, 'HH24:MI') AS last_departure,
                       s.frequency_min_minutes, s.typical_duration_minutes, s.min_fare_inr,
                       s.source_id, s.verification_status, s.created_at
                FROM public.bus_services s WHERE s.route_id = :k
                """,
                Map.of("k", key)
            );
        };
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private Map<String, List<Map<String, Object>>> loadRecordRelationships(
        CatalogResource resource,
        String key,
        Map<String, Object> data
    ) {
        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        switch (resource) {
            case BUS_OPERATORS -> rels.put("services", jdbc.queryForList(
                """
                SELECT s.route_id, s.published_bus_name, r.public_route_number, r.direction, s.min_fare_inr
                FROM public.bus_services s JOIN public.bus_routes r ON r.route_id = s.route_id
                WHERE s.operator_id = :k ORDER BY s.published_bus_name ASC
                """,
                Map.of("k", key)
            ));
            case BUS_STOPS -> {
                rels.put("cities", jdbc.queryForList(
                    """
                    SELECT c.city_id, c.city_name, c.district
                    FROM public.bus_stop_cities sc JOIN public.bus_cities c ON c.city_id = sc.city_id
                    WHERE sc.stop_id = :k ORDER BY c.city_name ASC
                    """,
                    Map.of("k", key)
                ));
                rels.put("routes", jdbc.queryForList(
                    """
                    SELECT DISTINCT r.route_id, r.public_route_number, r.direction, r.service_category
                    FROM public.bus_routes r
                    WHERE r.origin_stop_id = :k OR r.destination_stop_id = :k
                       OR EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id AND rs.stop_id = :k)
                    ORDER BY r.public_route_number ASC
                    """,
                    Map.of("k", key)
                ));
            }
            case BUS_CITIES -> rels.put("stops", jdbc.queryForList(
                """
                SELECT bs.stop_id, bs.stop_name, bs.locality, bs.district, bs.state, bs.latitude, bs.longitude
                FROM public.bus_stop_cities sc JOIN public.bus_stops bs ON bs.stop_id = sc.stop_id
                WHERE sc.city_id = :k ORDER BY bs.stop_name ASC
                """,
                Map.of("k", key)
            ));
            case BUS_ROUTES -> {
                rels.put("stops", jdbc.queryForList(
                    """
                    SELECT rs.id, rs.stop_sequence, rs.stop_id, bs.stop_name, bs.locality, bs.district,
                           rs.pickup_allowed, rs.dropoff_allowed
                    FROM public.bus_route_stops rs JOIN public.bus_stops bs ON bs.stop_id = rs.stop_id
                    WHERE rs.route_id = :k ORDER BY rs.stop_sequence ASC
                    """,
                    Map.of("k", key)
                ));
                rels.put("services", jdbc.queryForList(
                    """
                    SELECT s.route_id, s.published_bus_name, op.operator_id, op.operator_name, s.min_fare_inr
                    FROM public.bus_services s JOIN public.bus_operators op ON op.operator_id = s.operator_id
                    WHERE s.route_id = :k
                    """,
                    Map.of("k", key)
                ));
                rels.put("oppositeDirections", jdbc.queryForList(
                    """
                    SELECT route_id, public_route_number, direction
                    FROM public.bus_routes
                    WHERE LOWER(public_route_number) = LOWER(:num) AND route_id <> :k
                    ORDER BY direction ASC
                    """,
                    Map.of("num", String.valueOf(data.get("public_route_number")), "k", key)
                ));
            }
            case BUS_SERVICES -> {
                rels.put("operator", jdbc.queryForList(
                    "SELECT operator_id, operator_name, service_type FROM public.bus_operators WHERE operator_id = :op",
                    Map.of("op", String.valueOf(data.get("operator_id")))
                ));
                rels.put("route", jdbc.queryForList(
                    """
                    SELECT route_id, public_route_number, direction, service_category,
                           origin_stop_id, destination_stop_id, via_summary, verification_status
                    FROM public.bus_routes WHERE route_id = :k
                    """,
                    Map.of("k", key)
                ));
                rels.put("stops", jdbc.queryForList(
                    """
                    SELECT rs.id, rs.stop_sequence, rs.stop_id, bs.stop_name, bs.locality, bs.district,
                           rs.pickup_allowed, rs.dropoff_allowed
                    FROM public.bus_route_stops rs JOIN public.bus_stops bs ON bs.stop_id = rs.stop_id
                    WHERE rs.route_id = :k ORDER BY rs.stop_sequence ASC
                    """,
                    Map.of("k", key)
                ));
            }
            default -> {}
        }
        return rels;
    }

    // === Individual CRUD helpers ===

    private String createOperator(Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String name = str(p.get("operator_name"));
        String type = str(p.get("service_type"));
        validator.requireText(name, "operator_name", 200, err);
        if (!VALID_SERVICE_TYPES.contains(type)) err.put("service_type", "Must be Government or Private.");
        if (!err.isEmpty()) throw new AdminValidationException("Invalid operator.", err);

        String id = validator.allocateCollisionSafeId("OP_", str(p.get("operator_id")).isEmpty() ? name : str(p.get("operator_id")), 64);
        jdbc.update(
            "INSERT INTO public.bus_operators (operator_id, operator_name, service_type) VALUES (:id, :name, :type)",
            Map.of("id", id, "name", name, "type", type)
        );
        return id;
    }

    private void updateOperator(String key, Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String name = str(p.get("operator_name"));
        String type = str(p.get("service_type"));
        validator.requireText(name, "operator_name", 200, err);
        if (!VALID_SERVICE_TYPES.contains(type)) err.put("service_type", "Must be Government or Private.");
        if (!err.isEmpty()) throw new AdminValidationException("Invalid operator.", err);
        jdbc.update(
            "UPDATE public.bus_operators SET operator_name = :name, service_type = :type WHERE operator_id = :id",
            Map.of("id", key, "name", name, "type", type)
        );
    }

    private String createStop(Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String name = str(p.get("stop_name"));
        String loc = str(p.get("locality"));
        String dist = str(p.get("district"));
        String state = str(p.get("state")).isEmpty() ? "West Bengal" : str(p.get("state"));
        BigDecimal lat = decimal(p.get("latitude"));
        BigDecimal lng = decimal(p.get("longitude"));
        validator.requireText(name, "stop_name", 160, err);
        validator.requireText(loc, "locality", 160, err);
        validator.requireText(dist, "district", 120, err);
        validator.validateCoordinates(lat, lng, "", err);
        if (!err.isEmpty()) throw new AdminValidationException("Invalid stop.", err);

        String id = validator.allocateCollisionSafeId("STP_", str(p.get("stop_id")).isEmpty() ? name : str(p.get("stop_id")), 80);
        jdbc.update(
            """
            INSERT INTO public.bus_stops (stop_id, stop_name, locality, district, state, latitude, longitude)
            VALUES (:id, :name, :loc, :dist, :state, :lat, :lng)
            """,
            new MapSqlParameterSource()
                .addValue("id", id).addValue("name", name).addValue("loc", loc)
                .addValue("dist", dist).addValue("state", state).addValue("lat", lat).addValue("lng", lng)
        );
        return id;
    }

    private void updateStop(String key, Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String name = str(p.get("stop_name"));
        String loc = str(p.get("locality"));
        String dist = str(p.get("district"));
        String state = str(p.get("state")).isEmpty() ? "West Bengal" : str(p.get("state"));
        BigDecimal lat = decimal(p.get("latitude"));
        BigDecimal lng = decimal(p.get("longitude"));
        validator.requireText(name, "stop_name", 160, err);
        validator.requireText(loc, "locality", 160, err);
        validator.requireText(dist, "district", 120, err);
        validator.validateCoordinates(lat, lng, "", err);
        if (!err.isEmpty()) throw new AdminValidationException("Invalid stop.", err);

        jdbc.update(
            """
            UPDATE public.bus_stops
            SET stop_name = :name, locality = :loc, district = :dist, state = :state, latitude = :lat, longitude = :lng
            WHERE stop_id = :id
            """,
            new MapSqlParameterSource()
                .addValue("id", key).addValue("name", name).addValue("loc", loc)
                .addValue("dist", dist).addValue("state", state).addValue("lat", lat).addValue("lng", lng)
        );
    }

    private String createCity(Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String name = str(p.get("city_name"));
        String dist = str(p.get("district"));
        String state = str(p.get("state")).isEmpty() ? "West Bengal" : str(p.get("state"));
        validator.requireText(name, "city_name", 120, err);
        validator.requireText(dist, "district", 120, err);
        if (!err.isEmpty()) throw new AdminValidationException("Invalid city.", err);

        Integer existingCity = jdbc.queryForObject(
            """
            SELECT COUNT(*) FROM public.bus_cities
            WHERE LOWER(TRIM(city_name)) = LOWER(TRIM(:name))
              AND LOWER(TRIM(district)) = LOWER(TRIM(:dist))
            """,
            Map.of("name", name, "dist", dist),
            Integer.class
        );
        if (existingCity != null && existingCity > 0) {
            throw new BlockedOperationException("City '" + name + "' already exists in district '" + dist + "'.");
        }

        String id = validator.allocateCollisionSafeId("CITY_", str(p.get("city_id")).isEmpty() ? name : str(p.get("city_id")), 64);
        jdbc.update(
            "INSERT INTO public.bus_cities (city_id, city_name, district, state) VALUES (:id, :name, :dist, :state)",
            Map.of("id", id, "name", name, "dist", dist, "state", state)
        );
        return id;
    }

    private void updateCity(String key, Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String name = str(p.get("city_name"));
        String dist = str(p.get("district"));
        String state = str(p.get("state")).isEmpty() ? "West Bengal" : str(p.get("state"));
        validator.requireText(name, "city_name", 120, err);
        validator.requireText(dist, "district", 120, err);
        if (!err.isEmpty()) throw new AdminValidationException("Invalid city.", err);

        Integer existingCity = jdbc.queryForObject(
            """
            SELECT COUNT(*) FROM public.bus_cities
            WHERE LOWER(TRIM(city_name)) = LOWER(TRIM(:name))
              AND LOWER(TRIM(district)) = LOWER(TRIM(:dist))
              AND city_id <> :id
            """,
            Map.of("id", key, "name", name, "dist", dist),
            Integer.class
        );
        if (existingCity != null && existingCity > 0) {
            throw new BlockedOperationException("Another canonical city named '" + name + "' already exists in district '" + dist + "'.");
        }

        jdbc.update(
            "UPDATE public.bus_cities SET city_name = :name, district = :dist, state = :state WHERE city_id = :id",
            Map.of("id", key, "name", name, "dist", dist, "state", state)
        );
    }

    private String createStopCity(Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String stopId = str(p.get("stop_id"));
        String cityId = str(p.get("city_id"));
        validator.requireText(stopId, "stop_id", 80, err);
        validator.requireText(cityId, "city_id", 64, err);
        if (!err.isEmpty()) throw new AdminValidationException("Invalid stop-city mapping.", err);

        if (countByParam("SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :k", stopId) == 0) {
            err.put("stop_id", "Stop not found.");
        }
        if (countByParam("SELECT COUNT(*) FROM public.bus_cities WHERE city_id = :k", cityId) == 0) {
            err.put("city_id", "City not found.");
        }
        if (!err.isEmpty()) throw new AdminValidationException("Invalid references.", err);

        int inserted = jdbc.update(
            """
            INSERT INTO public.bus_stop_cities (stop_id, city_id)
            VALUES (:s, :c)
            ON CONFLICT (stop_id, city_id) DO NOTHING
            """,
            Map.of("s", stopId, "c", cityId)
        );
        if (inserted == 0) {
            throw new BlockedOperationException("Stop-city mapping already exists.");
        }
        return encodeCompositeStopCity(stopId, cityId);
    }

    private String createRoute(Map<String, Object> p) {
        Map<String, String> err = validateRoutePayload(p);
        if (!err.isEmpty()) throw new AdminValidationException("Invalid route.", err);

        String num = str(p.get("public_route_number"));
        String dir = str(p.get("direction")).toUpperCase();
        String id = validator.allocateCollisionSafeId("RT_", str(p.get("route_id")).isEmpty() ? num + "_" + dir : str(p.get("route_id")), 80);

        jdbc.update(
            """
            INSERT INTO public.bus_routes (
                route_id, public_route_number, direction, service_category,
                origin_stop_id, destination_stop_id, via_summary, source_id, verification_status
            )
            VALUES (:id, :num, :dir, :cat, :orig, :dest, :via, :src, :ver)
            """,
            new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("num", num)
                .addValue("dir", dir)
                .addValue("cat", str(p.get("service_category")))
                .addValue("orig", str(p.get("origin_stop_id")))
                .addValue("dest", str(p.get("destination_stop_id")))
                .addValue("via", emptyToNull(p.get("via_summary")))
                .addValue("src", emptyToNull(p.get("source_id")))
                .addValue("ver", str(p.get("verification_status")))
        );
        return id;
    }

    private void updateRoute(String key, Map<String, Object> p) {
        Map<String, String> err = validateRoutePayload(p);
        if (!err.isEmpty()) throw new AdminValidationException("Invalid route.", err);

        jdbc.update(
            """
            UPDATE public.bus_routes
            SET public_route_number = :num, direction = :dir, service_category = :cat,
                origin_stop_id = :orig, destination_stop_id = :dest,
                via_summary = :via, source_id = :src, verification_status = :ver
            WHERE route_id = :id
            """,
            new MapSqlParameterSource()
                .addValue("id", key)
                .addValue("num", str(p.get("public_route_number")))
                .addValue("dir", str(p.get("direction")).toUpperCase())
                .addValue("cat", str(p.get("service_category")))
                .addValue("orig", str(p.get("origin_stop_id")))
                .addValue("dest", str(p.get("destination_stop_id")))
                .addValue("via", emptyToNull(p.get("via_summary")))
                .addValue("src", emptyToNull(p.get("source_id")))
                .addValue("ver", str(p.get("verification_status")))
        );
    }

    private String createRouteStop(Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String routeId = str(p.get("route_id"));
        String stopId = str(p.get("stop_id"));
        Integer seq = intOrNull(p.get("stop_sequence"));
        validator.requireText(routeId, "route_id", 80, err);
        validator.requireText(stopId, "stop_id", 80, err);
        if (seq == null || seq < 1) err.put("stop_sequence", "Stop sequence must be >= 1.");
        if (!err.isEmpty()) throw new AdminValidationException("Invalid route stop.", err);

        if (countByParam("SELECT COUNT(*) FROM public.bus_routes WHERE route_id = :k", routeId) == 0) {
            throw new AdminValidationException("Route not found.", Map.of("route_id", "Unknown route_id."));
        }
        if (countByParam("SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :k", stopId) == 0) {
            throw new AdminValidationException("Stop not found.", Map.of("stop_id", "Unknown stop_id."));
        }

        Long insertedId = jdbc.queryForObject(
            """
            INSERT INTO public.bus_route_stops (route_id, stop_sequence, stop_id, pickup_allowed, dropoff_allowed)
            VALUES (:rid, :seq, :sid, :pickup, :dropoff)
            RETURNING id
            """,
            new MapSqlParameterSource()
                .addValue("rid", routeId)
                .addValue("seq", seq)
                .addValue("sid", stopId)
                .addValue("pickup", bool(p.get("pickup_allowed"), true))
                .addValue("dropoff", bool(p.get("dropoff_allowed"), true)),
            Long.class
        );
        return String.valueOf(insertedId);
    }

    private void updateRouteStop(String key, Map<String, Object> p) {
        Long id = parsePositiveLongOrNull(key);
        if (id == null) throw new ResourceNotFoundException("Invalid route stop ID.");
        Map<String, String> err = new LinkedHashMap<>();
        String stopId = str(p.get("stop_id"));
        Integer seq = intOrNull(p.get("stop_sequence"));
        validator.requireText(stopId, "stop_id", 80, err);
        if (seq == null || seq < 1) err.put("stop_sequence", "Stop sequence must be >= 1.");
        if (!err.isEmpty()) throw new AdminValidationException("Invalid route stop.", err);

        jdbc.update(
            """
            UPDATE public.bus_route_stops
            SET stop_id = :sid, stop_sequence = :seq, pickup_allowed = :pickup, dropoff_allowed = :dropoff
            WHERE id = :id
            """,
            new MapSqlParameterSource()
                .addValue("id", id)
                .addValue("sid", stopId)
                .addValue("seq", seq)
                .addValue("pickup", bool(p.get("pickup_allowed"), true))
                .addValue("dropoff", bool(p.get("dropoff_allowed"), true))
        );
    }

    private void updateServiceDirect(String routeId, Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        String opId = str(p.get("operator_id"));
        String name = str(p.get("published_bus_name"));
        String coach = str(p.get("coach_type"));
        String seatType = str(p.get("seat_type"));
        String calId = str(p.get("calendar_id"));
        LocalTime firstDep = validator.parseLocalTime(str(p.get("first_departure")), "first_departure", err);
        LocalTime lastDep = validator.parseLocalTime(str(p.get("last_departure")), "last_departure", err);
        Integer freq = intOrNull(p.get("frequency_min_minutes"));
        Integer dur = intOrNull(p.get("typical_duration_minutes"));
        Integer fare = intOrNull(p.get("min_fare_inr"));
        String ver = str(p.get("verification_status"));

        validator.requireText(opId, "operator_id", 64, err);
        validator.requireText(name, "published_bus_name", 220, err);
        validator.requireText(coach, "coach_type", 120, err);
        validator.requireText(seatType, "seat_type", 32, err);
        validator.requireText(calId, "calendar_id", 32, err);
        if (freq == null || freq <= 0) err.put("frequency_min_minutes", "Frequency must be > 0.");
        if (dur == null || dur <= 0) err.put("typical_duration_minutes", "Duration must be > 0.");
        if (fare == null || fare < 0) err.put("min_fare_inr", "Fare must be >= 0.");
        if (!VALID_VERIFICATION_STATUSES.contains(ver)) err.put("verification_status", "Invalid verification status.");
        if (countByParam("SELECT COUNT(*) FROM public.bus_operators WHERE operator_id = :k", opId) == 0) {
            err.put("operator_id", "Operator not found.");
        }
        if (!err.isEmpty()) throw new AdminValidationException("Invalid bus service.", err);

        jdbc.update(
            """
            UPDATE public.bus_services
            SET operator_id = :opId, published_bus_name = :name, coach_type = :coach,
                is_ac = :isAc, seat_type = :seatType, calendar_id = :calId,
                first_departure = :firstDep, last_departure = :lastDep,
                frequency_min_minutes = :freq, typical_duration_minutes = :dur,
                min_fare_inr = :fare, source_id = :src, verification_status = :ver
            WHERE route_id = :id
            """,
            new MapSqlParameterSource()
                .addValue("id", routeId)
                .addValue("opId", opId)
                .addValue("name", name)
                .addValue("coach", coach)
                .addValue("isAc", bool(p.get("is_ac"), false))
                .addValue("seatType", seatType)
                .addValue("calId", calId)
                .addValue("firstDep", Time.valueOf(firstDep))
                .addValue("lastDep", Time.valueOf(lastDep))
                .addValue("freq", freq)
                .addValue("dur", dur)
                .addValue("fare", fare)
                .addValue("src", emptyToNull(p.get("source_id")))
                .addValue("ver", ver)
        );
    }

    private Map<String, String> validateRoutePayload(Map<String, Object> p) {
        Map<String, String> err = new LinkedHashMap<>();
        validator.requireText(str(p.get("public_route_number")), "public_route_number", 64, err);
        validator.requireText(str(p.get("direction")), "direction", 16, err);
        validator.requireText(str(p.get("service_category")), "service_category", 80, err);
        String orig = str(p.get("origin_stop_id"));
        String dest = str(p.get("destination_stop_id"));
        validator.requireText(orig, "origin_stop_id", 80, err);
        validator.requireText(dest, "destination_stop_id", 80, err);
        if (!VALID_VERIFICATION_STATUSES.contains(str(p.get("verification_status")))) {
            err.put("verification_status", "Invalid verification status.");
        }
        if (!orig.isEmpty() && countByParam("SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :k", orig) == 0) {
            err.put("origin_stop_id", "Origin stop not found.");
        }
        if (!dest.isEmpty() && countByParam("SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :k", dest) == 0) {
            err.put("destination_stop_id", "Destination stop not found.");
        }
        return err;
    }

    // === Composite Tuple Encoding + Shared Utilities ===

    public static String encodeCompositeStopCity(String stopId, String cityId) {
        return java.util.Base64.getUrlEncoder().withoutPadding()
            .encodeToString((stopId + "\u0000" + cityId).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    public static String[] parseCompositeStopCity(String encoded) {
        if (encoded == null || encoded.isBlank()) {
            throw new ResourceNotFoundException("Composite stop-city key is required.");
        }
        try {
            String decoded = new String(
                java.util.Base64.getUrlDecoder().decode(encoded),
                java.nio.charset.StandardCharsets.UTF_8
            );
            int idx = decoded.indexOf('\u0000');
            if (idx <= 0 || idx >= decoded.length() - 1) {
                throw new IllegalArgumentException("Malformed composite key");
            }
            return new String[]{decoded.substring(0, idx), decoded.substring(idx + 1)};
        } catch (Exception ex) {
            throw new ResourceNotFoundException("Invalid composite stop-city key.");
        }
    }

    private PagedResourceResponse paged(
        CatalogResource resource,
        List<Map<String, Object>> items,
        int page,
        int size,
        long total
    ) {
        int pages = (int) Math.ceil(total / (double) size);
        return new PagedResourceResponse(resource.getResourceName(), items, page, size, total, pages);
    }

    private long countWhere(String sql, MapSqlParameterSource params) {
        Long cnt = jdbc.queryForObject(sql, params, Long.class);
        return cnt != null ? cnt : 0L;
    }

    private long countByParam(String sql, String key) {
        Long cnt = jdbc.queryForObject(sql, Map.of("k", key), Long.class);
        return cnt != null ? cnt : 0L;
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private String emptyToNull(Object o) {
        String s = str(o);
        return s.isEmpty() ? null : s;
    }

    private Integer intOrNull(Object o) {
        if (o == null) return null;
        if (o instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(o).trim());
        } catch (Exception ex) {
            return null;
        }
    }

    private BigDecimal decimal(Object o) {
        if (o == null) return null;
        if (o instanceof BigDecimal bd) return bd;
        try {
            return new BigDecimal(String.valueOf(o).trim());
        } catch (Exception ex) {
            return null;
        }
    }

    private boolean bool(Object o, boolean fallback) {
        if (o == null) return fallback;
        if (o instanceof Boolean b) return b;
        return Boolean.parseBoolean(String.valueOf(o).trim());
    }

    private Long parsePositiveLongOrNull(String s) {
        try {
            long val = Long.parseLong(s);
            return val > 0 ? val : null;
        } catch (Exception ex) {
            return null;
        }
    }
}
