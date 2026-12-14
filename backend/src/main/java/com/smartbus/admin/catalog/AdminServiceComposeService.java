package com.smartbus.admin.catalog;

import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.catalog.AdminCatalogDtos.ComposeServiceRequest;
import com.smartbus.admin.catalog.AdminCatalogDtos.ComposeServiceResult;
import com.smartbus.admin.catalog.AdminCatalogDtos.DuplicateCheckCandidate;
import com.smartbus.admin.catalog.AdminCatalogDtos.DuplicateCheckMatch;
import com.smartbus.admin.catalog.AdminCatalogDtos.DuplicateCheckRequest;
import com.smartbus.admin.catalog.AdminCatalogDtos.InlineStopDraft;
import com.smartbus.admin.catalog.AdminCatalogDtos.RouteStopInput;
import com.smartbus.admin.customfields.AdminCustomFieldService;
import com.smartbus.admin.revision.RevisionService;
import com.smartbus.admin.web.AdminExceptionHandler.AdminValidationException;
import com.smartbus.admin.web.AdminExceptionHandler.BlockedOperationException;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Time;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Transactional orchestrator for the guided "Add Bus" and "Edit Bus" flows,
 * plus safe two-phase route stop reordering under parent row locking.
 */
@Service
public class AdminServiceComposeService {

    private final NamedParameterJdbcTemplate jdbc;
    private final AdminCatalogValidator validator;
    private final RevisionService revisionService;
    private final AdminAuditService auditService;
    private final AdminCustomFieldService customFieldService;

    public AdminServiceComposeService(
        NamedParameterJdbcTemplate jdbc,
        AdminCatalogValidator validator,
        RevisionService revisionService,
        AdminAuditService auditService,
        AdminCustomFieldService customFieldService
    ) {
        this.jdbc = jdbc;
        this.validator = validator;
        this.revisionService = revisionService;
        this.auditService = auditService;
        this.customFieldService = customFieldService;
    }

    @Transactional(readOnly = true)
    public List<DuplicateCheckMatch> checkBulkDuplicates(DuplicateCheckRequest req) {
        if (req == null || req.candidates() == null || req.candidates().isEmpty()) {
            return List.of();
        }
        Set<String> normNames = new LinkedHashSet<>();
        Set<String> alnumNames = new LinkedHashSet<>();
        Set<String> normCodes = new LinkedHashSet<>();
        for (DuplicateCheckCandidate c : req.candidates()) {
            String nName = normalizeBusName(c.busName());
            if (!nName.isEmpty()) {
                normNames.add(nName);
                String alnum = normalizeAlnum(c.busName());
                if (!alnum.isEmpty()) alnumNames.add(alnum);
            }
            String nCode = normalizeTextLower(c.publicRouteNumber());
            if (!nCode.isEmpty()) normCodes.add(nCode);
        }
        if (normNames.isEmpty() && normCodes.isEmpty()) {
            return req.candidates().stream().map(c -> noMatch(c.rowIndex())).toList();
        }

        List<Map<String, Object>> candidatesRows = jdbc.queryForList(
            """
            SELECT s.route_id, s.published_bus_name, s.operator_id, o.operator_name,
                   s.coach_type, s.min_fare_inr,
                   SUBSTRING(s.first_departure::text FROM 1 FOR 5) AS first_departure,
                   SUBSTRING(s.last_departure::text FROM 1 FOR 5) AS last_departure,
                   s.frequency_min_minutes, s.typical_duration_minutes,
                   r.public_route_number, r.direction,
                   LOWER(TRIM(REGEXP_REPLACE(s.published_bus_name, '\\s+', ' ', 'g'))) AS norm_name,
                   REGEXP_REPLACE(LOWER(s.published_bus_name), '[^a-z0-9]+', '', 'g') AS alnum_name,
                   LOWER(TRIM(r.public_route_number)) AS norm_code
            FROM public.bus_services s
            JOIN public.bus_routes r ON r.route_id = s.route_id
            JOIN public.bus_operators o ON o.operator_id = s.operator_id
            WHERE (:hasNames AND LOWER(TRIM(REGEXP_REPLACE(s.published_bus_name, '\\s+', ' ', 'g'))) IN (:names))
               OR (:hasAlnum AND REGEXP_REPLACE(LOWER(s.published_bus_name), '[^a-z0-9]+', '', 'g') IN (:alnums))
               OR (:hasCodes AND LOWER(TRIM(r.public_route_number)) IN (:codes))
            ORDER BY s.created_at DESC, s.route_id ASC
            """,
            new MapSqlParameterSource()
                .addValue("hasNames", !normNames.isEmpty())
                .addValue("names", normNames.isEmpty() ? List.of("__none__") : new ArrayList<>(normNames))
                .addValue("hasAlnum", !alnumNames.isEmpty())
                .addValue("alnums", alnumNames.isEmpty() ? List.of("__none__") : new ArrayList<>(alnumNames))
                .addValue("hasCodes", !normCodes.isEmpty())
                .addValue("codes", normCodes.isEmpty() ? List.of("__none__") : new ArrayList<>(normCodes))
        );

        // Batch-load stop names for all matched route IDs in a single query
        Map<String, List<String>> stopsByRoute = new HashMap<>();
        if (!candidatesRows.isEmpty()) {
            List<String> matchedIds = candidatesRows.stream().map(r -> String.valueOf(r.get("route_id"))).distinct().toList();
            List<Map<String, Object>> stopRows = jdbc.queryForList(
                """
                SELECT rs.route_id, bs.stop_name
                FROM public.bus_route_stops rs
                JOIN public.bus_stops bs ON bs.stop_id = rs.stop_id
                WHERE rs.route_id IN (:rids)
                ORDER BY rs.route_id, rs.stop_sequence ASC
                """,
                Map.of("rids", matchedIds)
            );
            for (Map<String, Object> sr : stopRows) {
                String rid = String.valueOf(sr.get("route_id"));
                stopsByRoute.computeIfAbsent(rid, k -> new ArrayList<>()).add(String.valueOf(sr.get("stop_name")));
            }
        }

        List<DuplicateCheckMatch> results = new ArrayList<>();
        for (DuplicateCheckCandidate c : req.candidates()) {
            String nName = normalizeBusName(c.busName());
            String aName = normalizeAlnum(c.busName());
            String dir = c.direction() == null || c.direction().isBlank()
                ? "UP"
                : c.direction().trim().toUpperCase(Locale.ROOT);
            String nCode = normalizeTextLower(c.publicRouteNumber());

            Map<String, Object> best = null;
            String bestType = "NONE";

            for (Map<String, Object> row : candidatesRows) {
                String rowName = String.valueOf(row.get("norm_name"));
                String rowAlnum = String.valueOf(row.get("alnum_name"));
                String rowCode = String.valueOf(row.get("norm_code"));
                String rowDir = String.valueOf(row.get("direction")).trim().toUpperCase(Locale.ROOT);

                boolean sameBusName = (!nName.isEmpty() && rowName.equals(nName))
                    || (!aName.isEmpty() && rowAlnum.equals(aName));

                if (sameBusName && rowDir.equals(dir)) {
                    best = row;
                    bestType = "EXACT_NAME_DIRECTION";
                    break;
                }
                if (sameBusName && !"EXACT_NAME_DIRECTION".equals(bestType)) {
                    best = row;
                    bestType = "SAME_BUS_NAME";
                } else if (best == null && !nCode.isEmpty() && rowCode.equals(nCode) && rowDir.equals(dir)) {
                    best = row;
                    bestType = "SAME_ROUTE_NUMBER";
                }
            }

            if (best == null) {
                results.add(noMatch(c.rowIndex()));
            } else {
                String rid = String.valueOf(best.get("route_id"));
                results.add(new DuplicateCheckMatch(
                    c.rowIndex(),
                    true,
                    bestType,
                    rid,
                    String.valueOf(best.get("published_bus_name")),
                    String.valueOf(best.get("public_route_number")),
                    String.valueOf(best.get("direction")),
                    String.valueOf(best.get("operator_id")),
                    String.valueOf(best.get("operator_name")),
                    String.valueOf(best.get("coach_type")),
                    best.get("min_fare_inr") != null ? ((Number) best.get("min_fare_inr")).intValue() : null,
                    best.get("first_departure") != null ? String.valueOf(best.get("first_departure")) : null,
                    best.get("last_departure") != null ? String.valueOf(best.get("last_departure")) : null,
                    best.get("frequency_min_minutes") != null ? ((Number) best.get("frequency_min_minutes")).intValue() : null,
                    best.get("typical_duration_minutes") != null ? ((Number) best.get("typical_duration_minutes")).intValue() : null,
                    revisionService.currentRevision("bus_services", rid),
                    revisionService.currentRevision("bus_routes", rid),
                    stopsByRoute.getOrDefault(rid, List.of())
                ));
            }
        }
        return results;
    }

    @Transactional
    public ComposeServiceResult createServiceComposite(
        ComposeServiceRequest req,
        AdminPrincipal actor,
        String correlationId
    ) {
        validator.validateComposeService(req, false);

        // Enforce duplicate bus name + direction protection before creating operator/route/stops
        String targetDirection = req.routeDraft() != null ? req.routeDraft().direction() : null;
        ensureNoDuplicateBusService(req.publishedBusName(), targetDirection, req.existingRouteId(), null);

        // 1. Optional inline new stops created inside the same transaction
        Map<String, String> stopAliases = createInlineStopsIfPresent(req.inlineNewStops(), actor, correlationId);

        // 2. Resolve or create Operator
        String operatorId = resolveOrCreateOperator(req, actor, correlationId);

        // 3. Resolve or create / copy Route
        String routeId = resolveOrCreateRoute(req, stopAliases, actor, correlationId);

        // Check if a bus_services row already exists on this directional route (bus_services.route_id PK)
        Integer existingSvcCount = jdbc.queryForObject(
            "SELECT COUNT(*) FROM public.bus_services WHERE route_id = :rid",
            Map.of("rid", routeId),
            Integer.class
        );
        if (existingSvcCount != null && existingSvcCount > 0) {
            throw new BlockedOperationException(
                "Route '" + routeId + "' already has a linked Bus Service. Use 'Copy to new directional route' or edit the existing service."
            );
        }

        // 4. Optional path / ordered route stops update
        int stopCount = applyRouteStopsIfRequested(routeId, req, stopAliases, null, actor, correlationId, true);

        // 5. Insert Bus Service
        LocalTime firstDep = LocalTime.parse(req.firstDeparture().trim());
        LocalTime lastDep = LocalTime.parse(req.lastDeparture().trim());

        jdbc.update(
            """
            INSERT INTO public.bus_services (
                route_id, operator_id, published_bus_name, coach_type, is_ac, seat_type,
                calendar_id, first_departure, last_departure, frequency_min_minutes,
                typical_duration_minutes, min_fare_inr, source_id, verification_status
            )
            VALUES (
                :routeId, :operatorId, :busName, :coachType, :isAc, :seatType,
                :calId, :firstDep, :lastDep, :freq, :dur, :fare, :srcId, :verStatus
            )
            """,
            new MapSqlParameterSource()
                .addValue("routeId", routeId)
                .addValue("operatorId", operatorId)
                .addValue("busName", req.publishedBusName().trim())
                .addValue("coachType", req.coachType().trim())
                .addValue("isAc", req.isAc())
                .addValue("seatType", req.seatType().trim())
                .addValue("calId", req.calendarId().trim())
                .addValue("firstDep", Time.valueOf(firstDep))
                .addValue("lastDep", Time.valueOf(lastDep))
                .addValue("freq", req.frequencyMinMinutes())
                .addValue("dur", req.typicalDurationMinutes())
                .addValue("fare", req.minFareInr())
                .addValue("srcId", nullableTrim(req.sourceId()))
                .addValue("verStatus", req.verificationStatus().trim())
        );

        customFieldService.saveCustomValues("bus_services", routeId, req.customFields(), true);

        long serviceRev = revisionService.initializeRevision("bus_services", routeId, actor.username());
        long routeRev = revisionService.currentRevision("bus_routes", routeId);

        auditService.recordCatalogMutation(
            correlationId,
            actor,
            "bus_services",
            routeId,
            "COMPOSE_CREATE",
            null,
            Map.of(
                "routeId", routeId,
                "operatorId", operatorId,
                "publishedBusName", req.publishedBusName().trim(),
                "minFareInr", req.minFareInr(),
                "stopCount", stopCount
            ),
            "Add Bus guided save"
        );

        return new ComposeServiceResult(routeId, operatorId, serviceRev, routeRev, stopCount, "Bus service created");
    }

    @Transactional
    public ComposeServiceResult updateServiceComposite(
        String existingServiceRouteId,
        ComposeServiceRequest req,
        AdminPrincipal actor,
        String correlationId
    ) {
        validator.validateComposeService(req, true);

        Map<String, Object> beforeRow = loadServiceRow(existingServiceRouteId);
        if (beforeRow == null) {
            throw new ResourceNotFoundException("Bus service '" + existingServiceRouteId + "' not found.");
        }

        String targetDirection = req.routeDraft() != null ? req.routeDraft().direction() : null;
        ensureNoDuplicateBusService(req.publishedBusName(), targetDirection, existingServiceRouteId, existingServiceRouteId);

        long newServiceRev = revisionService.verifyAndBump(
            "bus_services",
            existingServiceRouteId,
            req.expectedServiceRevision(),
            actor.username(),
            beforeRow
        );

        Map<String, String> stopAliases = createInlineStopsIfPresent(req.inlineNewStops(), actor, correlationId);
        String operatorId = resolveOrCreateOperator(req, actor, correlationId);

        if (req.routeDraft() != null) {
            updateExistingRoute(existingServiceRouteId, req.routeDraft(), stopAliases, req.expectedRouteRevision(), actor, correlationId);
        }

        int stopCount = applyRouteStopsIfRequested(
            existingServiceRouteId,
            req,
            stopAliases,
            req.expectedRouteRevision(),
            actor,
            correlationId,
            req.routeDraft() != null
        );

        LocalTime firstDep = LocalTime.parse(req.firstDeparture().trim());
        LocalTime lastDep = LocalTime.parse(req.lastDeparture().trim());

        jdbc.update(
            """
            UPDATE public.bus_services
            SET operator_id = :operatorId,
                published_bus_name = :busName,
                coach_type = :coachType,
                is_ac = :isAc,
                seat_type = :seatType,
                calendar_id = :calId,
                first_departure = :firstDep,
                last_departure = :lastDep,
                frequency_min_minutes = :freq,
                typical_duration_minutes = :dur,
                min_fare_inr = :fare,
                source_id = :srcId,
                verification_status = :verStatus
            WHERE route_id = :routeId
            """,
            new MapSqlParameterSource()
                .addValue("routeId", existingServiceRouteId)
                .addValue("operatorId", operatorId)
                .addValue("busName", req.publishedBusName().trim())
                .addValue("coachType", req.coachType().trim())
                .addValue("isAc", req.isAc())
                .addValue("seatType", req.seatType().trim())
                .addValue("calId", req.calendarId().trim())
                .addValue("firstDep", Time.valueOf(firstDep))
                .addValue("lastDep", Time.valueOf(lastDep))
                .addValue("freq", req.frequencyMinMinutes())
                .addValue("dur", req.typicalDurationMinutes())
                .addValue("fare", req.minFareInr())
                .addValue("srcId", nullableTrim(req.sourceId()))
                .addValue("verStatus", req.verificationStatus().trim())
        );

        customFieldService.saveCustomValues("bus_services", existingServiceRouteId, req.customFields(), false);
        long routeRev = revisionService.currentRevision("bus_routes", existingServiceRouteId);

        Map<String, Object> afterRow = loadServiceRow(existingServiceRouteId);
        auditService.recordCatalogMutation(
            correlationId,
            actor,
            "bus_services",
            existingServiceRouteId,
            "COMPOSE_UPDATE",
            beforeRow,
            afterRow,
            "Edit Bus guided save"
        );

        return new ComposeServiceResult(
            existingServiceRouteId,
            operatorId,
            newServiceRev,
            routeRev,
            stopCount,
            "Bus service updated"
        );
    }

    @Transactional
    public List<Map<String, Object>> replaceRouteStops(
        String routeId,
        Long expectedRouteRevision,
        List<RouteStopInput> stops,
        AdminPrincipal actor,
        String correlationId
    ) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (stops == null || stops.isEmpty()) {
            errors.put("stops", "At least one stop visit is required.");
        } else {
            validator.validateRouteStopsList(stops, errors);
        }
        if (!errors.isEmpty()) {
            throw new AdminValidationException("Invalid route stops payload.", errors);
        }

        // Lock parent route row cleanly before modifying unique stop sequences
        var routeRows = jdbc.queryForList(
            "SELECT route_id, origin_stop_id, destination_stop_id FROM public.bus_routes WHERE route_id = :rid FOR UPDATE",
            Map.of("rid", routeId)
        );
        if (routeRows.isEmpty()) {
            throw new ResourceNotFoundException("Route '" + routeId + "' not found.");
        }

        List<Map<String, Object>> beforeStops = loadOrderedStops(routeId);
        revisionService.verifyAndBump(
            "bus_routes",
            routeId,
            expectedRouteRevision,
            actor.username(),
            Map.of("routeId", routeId, "stops", beforeStops)
        );

        writeOrderedStopsSafely(routeId, stops);

        List<Map<String, Object>> afterStops = loadOrderedStops(routeId);
        auditService.recordCatalogMutation(
            correlationId,
            actor,
            "bus_route_stops",
            routeId,
            "REORDER_STOPS",
            beforeStops,
            afterStops,
            "Replaced ordered stop timeline"
        );
        return afterStops;
    }

    private void writeOrderedStopsSafely(String routeId, List<RouteStopInput> stops) {
        for (RouteStopInput stop : stops) {
            Integer exists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :sid",
                Map.of("sid", stop.stopId().trim()),
                Integer.class
            );
            if (exists == null || exists == 0) {
                throw new AdminValidationException(
                    "Referenced stop does not exist: " + stop.stopId(),
                    Map.of("stops", "Unknown stop_id: " + stop.stopId())
                );
            }
        }

        jdbc.update("DELETE FROM public.bus_route_stops WHERE route_id = :rid", Map.of("rid", routeId));

        for (RouteStopInput stop : stops) {
            jdbc.update(
                """
                INSERT INTO public.bus_route_stops (route_id, stop_sequence, stop_id, pickup_allowed, dropoff_allowed)
                VALUES (:rid, :seq, :sid, :pickup, :dropoff)
                """,
                new MapSqlParameterSource()
                    .addValue("rid", routeId)
                    .addValue("seq", stop.stopSequence())
                    .addValue("sid", stop.stopId().trim())
                    .addValue("pickup", stop.pickupAllowed())
                    .addValue("dropoff", stop.dropoffAllowed())
            );
        }
    }

    private Map<String, String> createInlineStopsIfPresent(
        List<InlineStopDraft> drafts,
        AdminPrincipal actor,
        String correlationId
    ) {
        Map<String, String> aliasMap = new HashMap<>();
        if (drafts == null || drafts.isEmpty()) {
            return aliasMap;
        }
        for (InlineStopDraft d : drafts) {
            String assignedId = validator.allocateCollisionSafeId("STP_", d.stopName(), 80);
            if (d.stopId() != null && !d.stopId().isBlank()) {
                aliasMap.put(d.stopId().trim(), assignedId);
            }
            jdbc.update(
                """
                INSERT INTO public.bus_stops (stop_id, stop_name, locality, district, state, latitude, longitude)
                VALUES (:id, :name, :loc, :dist, :state, :lat, :lng)
                """,
                new MapSqlParameterSource()
                    .addValue("id", assignedId)
                    .addValue("name", d.stopName().trim())
                    .addValue("loc", d.locality().trim())
                    .addValue("dist", d.district().trim())
                    .addValue("state", d.state() != null && !d.state().isBlank() ? d.state().trim() : "West Bengal")
                    .addValue("lat", d.latitude())
                    .addValue("lng", d.longitude())
            );
            if (d.cityIds() != null) {
                for (String cityId : d.cityIds()) {
                    if (cityId == null || cityId.isBlank()) continue;
                    jdbc.update(
                        """
                        INSERT INTO public.bus_stop_cities (stop_id, city_id)
                        VALUES (:sid, :cid)
                        ON CONFLICT DO NOTHING
                        """,
                        Map.of("sid", assignedId, "cid", cityId.trim())
                    );
                }
            }
            revisionService.initializeRevision("bus_stops", assignedId, actor.username());
            auditService.recordCatalogMutation(
                correlationId, actor, "bus_stops", assignedId, "INLINE_CREATE",
                null, Map.of("stopId", assignedId, "stopName", d.stopName().trim()), "Inline stop creation"
            );
        }
        return aliasMap;
    }

    private String resolveOrCreateOperator(
        ComposeServiceRequest req,
        AdminPrincipal actor,
        String correlationId
    ) {
        if (req.createNewOperator()) {
            String newId = validator.allocateCollisionSafeId(
                "OP_",
                req.newOperator().operatorId() != null && !req.newOperator().operatorId().isBlank()
                    ? req.newOperator().operatorId()
                    : req.newOperator().operatorName(),
                64
            );
            jdbc.update(
                """
                INSERT INTO public.bus_operators (operator_id, operator_name, service_type)
                VALUES (:id, :name, :stype)
                """,
                new MapSqlParameterSource()
                    .addValue("id", newId)
                    .addValue("name", req.newOperator().operatorName().trim())
                    .addValue("stype", req.newOperator().serviceType().trim())
            );
            revisionService.initializeRevision("bus_operators", newId, actor.username());
            auditService.recordCatalogMutation(
                correlationId, actor, "bus_operators", newId, "INLINE_CREATE",
                null, Map.of("operatorId", newId, "operatorName", req.newOperator().operatorName().trim()), "Inline operator creation"
            );
            return newId;
        }
        String opId = req.existingOperatorId().trim();
        Integer exists = jdbc.queryForObject(
            "SELECT COUNT(*) FROM public.bus_operators WHERE operator_id = :id",
            Map.of("id", opId),
            Integer.class
        );
        if (exists == null || exists == 0) {
            throw new AdminValidationException("Selected operator does not exist.", Map.of("existingOperatorId", "Unknown operator."));
        }
        return opId;
    }

    private String resolveOrCreateRoute(
        ComposeServiceRequest req,
        Map<String, String> stopAliases,
        AdminPrincipal actor,
        String correlationId
    ) {
        if (!req.createNewRoute() && !req.copySharedRoute()) {
            String routeId = req.existingRouteId().trim();
            Integer exists = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.bus_routes WHERE route_id = :id",
                Map.of("id", routeId),
                Integer.class
            );
            if (exists == null || exists == 0) {
                throw new AdminValidationException("Selected route does not exist.", Map.of("existingRouteId", "Unknown route."));
            }
            return routeId;
        }

        var draft = req.routeDraft();
        String originId = resolveStopRef(draft.originStopId(), stopAliases, "routeDraft.originStopId");
        String destId = resolveStopRef(draft.destinationStopId(), stopAliases, "routeDraft.destinationStopId");
        String newRouteId = validator.allocateCollisionSafeId(
            "RT_",
            draft.publicRouteNumber() + "_" + draft.direction(),
            80
        );

        jdbc.update(
            """
            INSERT INTO public.bus_routes (
                route_id, public_route_number, direction, service_category,
                origin_stop_id, destination_stop_id, via_summary, source_id, verification_status
            )
            VALUES (
                :id, :num, :dir, :cat, :orig, :dest, :via, :src, :ver
            )
            """,
            new MapSqlParameterSource()
                .addValue("id", newRouteId)
                .addValue("num", draft.publicRouteNumber().trim())
                .addValue("dir", draft.direction().trim().toUpperCase())
                .addValue("cat", draft.serviceCategory().trim())
                .addValue("orig", originId)
                .addValue("dest", destId)
                .addValue("via", nullableTrim(draft.viaSummary()))
                .addValue("src", nullableTrim(req.sourceId()))
                .addValue("ver", draft.verificationStatus().trim())
        );

        revisionService.initializeRevision("bus_routes", newRouteId, actor.username());
        auditService.recordCatalogMutation(
            correlationId, actor, "bus_routes", newRouteId,
            req.copySharedRoute() ? "COPY_CREATE" : "INLINE_CREATE",
            null, Map.of("routeId", newRouteId, "publicRouteNumber", draft.publicRouteNumber().trim()),
            "Route creation in Add Bus flow"
        );
        return newRouteId;
    }

    private void updateExistingRoute(
        String routeId,
        AdminCatalogDtos.InlineRouteDraft draft,
        Map<String, String> stopAliases,
        Long expectedRouteRevision,
        AdminPrincipal actor,
        String correlationId
    ) {
        var before = jdbc.queryForList(
            """
            SELECT route_id, public_route_number, direction, service_category,
                   origin_stop_id, destination_stop_id, via_summary, source_id, verification_status
            FROM public.bus_routes WHERE route_id = :rid
            """,
            Map.of("rid", routeId)
        );
        if (before.isEmpty()) {
            throw new ResourceNotFoundException("Route '" + routeId + "' not found.");
        }
        revisionService.verifyAndBump("bus_routes", routeId, expectedRouteRevision, actor.username(), before.getFirst());

        String originId = resolveStopRef(draft.originStopId(), stopAliases, "routeDraft.originStopId");
        String destId = resolveStopRef(draft.destinationStopId(), stopAliases, "routeDraft.destinationStopId");

        jdbc.update(
            """
            UPDATE public.bus_routes
            SET public_route_number = :num,
                direction = :dir,
                service_category = :cat,
                origin_stop_id = :orig,
                destination_stop_id = :dest,
                via_summary = :via,
                verification_status = :ver
            WHERE route_id = :id
            """,
            new MapSqlParameterSource()
                .addValue("id", routeId)
                .addValue("num", draft.publicRouteNumber().trim())
                .addValue("dir", draft.direction().trim().toUpperCase())
                .addValue("cat", draft.serviceCategory().trim())
                .addValue("orig", originId)
                .addValue("dest", destId)
                .addValue("via", nullableTrim(draft.viaSummary()))
                .addValue("ver", draft.verificationStatus().trim())
        );
        auditService.recordCatalogMutation(correlationId, actor, "bus_routes", routeId, "UPDATE", before.getFirst(), draft, "Updated route in Bus Service compose");
    }

    private int applyRouteStopsIfRequested(
        String routeId,
        ComposeServiceRequest req,
        Map<String, String> stopAliases,
        Long expectedRouteRevision,
        AdminPrincipal actor,
        String correlationId,
        boolean alreadyBumpedRoute
    ) {
        if (req.replaceRouteStops() && req.routeStops() != null) {
            List<RouteStopInput> resolved = req.routeStops().stream()
                .map(s -> new RouteStopInput(
                    s.stopSequence(),
                    resolveStopRef(s.stopId(), stopAliases, "routeStops"),
                    s.pickupAllowed(),
                    s.dropoffAllowed()
                ))
                .toList();
            if (!alreadyBumpedRoute && expectedRouteRevision != null) {
                revisionService.verifyAndBump("bus_routes", routeId, expectedRouteRevision, actor.username(), loadOrderedStops(routeId));
            }
            writeOrderedStopsSafely(routeId, resolved);
            return resolved.size();
        }
        Integer cnt = jdbc.queryForObject(
            "SELECT COUNT(*) FROM public.bus_route_stops WHERE route_id = :rid",
            Map.of("rid", routeId),
            Integer.class
        );
        return cnt != null ? cnt : 0;
    }

    private String resolveStopRef(String rawId, Map<String, String> aliases, String fieldPath) {
        String trimmed = rawId == null ? "" : rawId.trim();
        String mapped = aliases.getOrDefault(trimmed, trimmed);
        Integer exists = jdbc.queryForObject(
            "SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :sid",
            Map.of("sid", mapped),
            Integer.class
        );
        if (exists == null || exists == 0) {
            throw new AdminValidationException("Unknown stop reference: " + mapped, Map.of(fieldPath, "Stop not found."));
        }
        return mapped;
    }

    private Map<String, Object> loadServiceRow(String routeId) {
        var rows = jdbc.queryForList(
            """
            SELECT s.route_id, s.operator_id, s.published_bus_name, s.coach_type, s.is_ac, s.seat_type,
                   s.calendar_id, s.first_departure::text AS first_departure, s.last_departure::text AS last_departure,
                   s.frequency_min_minutes, s.typical_duration_minutes, s.min_fare_inr, s.source_id, s.verification_status
            FROM public.bus_services s WHERE s.route_id = :rid
            """,
            Map.of("rid", routeId)
        );
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private List<Map<String, Object>> loadOrderedStops(String routeId) {
        return jdbc.queryForList(
            """
            SELECT rs.id, rs.stop_sequence, rs.stop_id, bs.stop_name, bs.locality, bs.district,
                   rs.pickup_allowed, rs.dropoff_allowed
            FROM public.bus_route_stops rs
            JOIN public.bus_stops bs ON bs.stop_id = rs.stop_id
            WHERE rs.route_id = :rid
            ORDER BY rs.stop_sequence ASC
            """,
            Map.of("rid", routeId)
        );
    }

    private void ensureNoDuplicateBusService(
        String publishedBusName,
        String explicitDirection,
        String existingRouteIdForLookup,
        String excludeRouteId
    ) {
        String normName = normalizeBusName(publishedBusName);
        if (normName.isEmpty()) return;

        String effectiveDir = explicitDirection;
        if ((effectiveDir == null || effectiveDir.isBlank()) && existingRouteIdForLookup != null && !existingRouteIdForLookup.isBlank()) {
            var dirs = jdbc.queryForList(
                "SELECT direction FROM public.bus_routes WHERE route_id = :rid",
                Map.of("rid", existingRouteIdForLookup.trim())
            );
            if (!dirs.isEmpty() && dirs.getFirst().get("direction") != null) {
                effectiveDir = String.valueOf(dirs.getFirst().get("direction"));
            }
        }
        String normDir = (effectiveDir == null || effectiveDir.isBlank())
            ? "UP"
            : effectiveDir.trim().toUpperCase(Locale.ROOT);

        String excluded = nullableTrim(excludeRouteId);
        List<Map<String, Object>> duplicates = excluded == null
            ? jdbc.queryForList(
                """
                SELECT s.route_id, s.published_bus_name, r.direction
                FROM public.bus_services s
                JOIN public.bus_routes r ON r.route_id = s.route_id
                WHERE LOWER(TRIM(REGEXP_REPLACE(s.published_bus_name, '\\s+', ' ', 'g'))) = :normName
                  AND UPPER(TRIM(r.direction)) = :normDir
                LIMIT 1
                """,
                new MapSqlParameterSource()
                    .addValue("normName", normName)
                    .addValue("normDir", normDir)
            )
            : jdbc.queryForList(
                """
                SELECT s.route_id, s.published_bus_name, r.direction
                FROM public.bus_services s
                JOIN public.bus_routes r ON r.route_id = s.route_id
                WHERE LOWER(TRIM(REGEXP_REPLACE(s.published_bus_name, '\\s+', ' ', 'g'))) = :normName
                  AND UPPER(TRIM(r.direction)) = :normDir
                  AND s.route_id <> :excludeId
                LIMIT 1
                """,
                new MapSqlParameterSource()
                    .addValue("normName", normName)
                    .addValue("normDir", normDir)
                    .addValue("excludeId", excluded)
            );
        if (!duplicates.isEmpty()) {
            Map<String, Object> match = duplicates.getFirst();
            throw new BlockedOperationException(
                "Duplicate bus service: '" + match.get("published_bus_name") + "' (" + match.get("direction")
                    + ") already exists on route '" + match.get("route_id")
                    + "'. Choose Replace to update it or Skip."
            );
        }
    }

    private DuplicateCheckMatch noMatch(int rowIndex) {
        return new DuplicateCheckMatch(
            rowIndex, false, "NONE", null, null, null, null, null, null,
            null, null, null, null, null, null, null, null, List.of()
        );
    }

    private String normalizeBusName(String raw) {
        if (raw == null) return "";
        return raw.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    private String normalizeAlnum(String raw) {
        if (raw == null) return "";
        return raw.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "");
    }

    private String normalizeTextLower(String raw) {
        if (raw == null) return "";
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private String nullableTrim(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }
}
