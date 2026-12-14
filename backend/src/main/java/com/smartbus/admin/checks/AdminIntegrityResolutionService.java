package com.smartbus.admin.checks;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.auth.AdminRole;
import com.smartbus.admin.catalog.AdminCatalogValidator;
import com.smartbus.admin.catalog.AdminServiceComposeService;
import com.smartbus.admin.checks.AdminIntegrityDtos.ExceptionDecisionDto;
import com.smartbus.admin.checks.AdminIntegrityDtos.FindingDetailResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.PagedResolutionHistoryResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolutionDecisionRequest;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolutionHistoryItemDto;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolutionOutcomeResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolveFindingRequest;
import com.smartbus.admin.checks.AdminIntegrityDtos.StopSnapshotDto;
import com.smartbus.admin.customfields.AdminCustomFieldService;
import com.smartbus.admin.customfields.AdminCustomFieldService.CustomFieldDefinitionDto;
import com.smartbus.admin.revision.RevisionService;
import com.smartbus.admin.web.AdminExceptionHandler.AdminValidationException;
import com.smartbus.admin.web.AdminExceptionHandler.BlockedOperationException;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Time;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalTime;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

@Service
public class AdminIntegrityResolutionService {

    private static final double WB_MIN_LAT = 21.2;
    private static final double WB_MAX_LAT = 27.6;
    private static final double WB_MIN_LNG = 85.5;
    private static final double WB_MAX_LNG = 90.0;

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate txTemplate;
    private final AdminDataChecksService checksService;
    private final AdminServiceComposeService composeService;
    private final AdminCustomFieldService customFieldService;
    private final AdminCatalogValidator validator;
    private final RevisionService revisionService;
    private final AdminAuditService auditService;
    private final ObjectMapper objectMapper;

    public AdminIntegrityResolutionService(
        NamedParameterJdbcTemplate jdbc,
        TransactionTemplate txTemplate,
        AdminDataChecksService checksService,
        AdminServiceComposeService composeService,
        AdminCustomFieldService customFieldService,
        AdminCatalogValidator validator,
        RevisionService revisionService,
        AdminAuditService auditService,
        ObjectMapper objectMapper
    ) {
        this.jdbc = jdbc;
        this.txTemplate = txTemplate;
        this.checksService = checksService;
        this.composeService = composeService;
        this.customFieldService = customFieldService;
        this.validator = validator;
        this.revisionService = revisionService;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public FindingDetailResponse getFindingDetail(String checkId, String findingKey, AdminPrincipal actor) {
        String key = safeTrim(findingKey);
        boolean isOwner = actor != null && actor.role() == AdminRole.OWNER;
        boolean canMutate = actor != null;
        ExceptionDecisionDto decision = loadDecision(checkId, key);

        return switch (checkId) {
            case AdminDataChecksService.CHK_ROUTES_WITHOUT_SERVICE -> buildRouteWithoutServiceDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_ROUTES_WITHOUT_STOPS -> buildRouteWithoutStopsDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_UNMAPPED_STOPS -> buildUnmappedStopDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_CROSS_DISTRICT -> buildCrossDistrictDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_DUPLICATE_STOPS -> buildDuplicateStopDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_SEQUENCE_GAPS -> buildSequenceGapDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_COORDINATES -> buildCoordinateDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_ENDPOINT_MISMATCH -> buildEndpointMismatchDetail(key, decision, canMutate, isOwner);
            case AdminDataChecksService.CHK_CUSTOM_REQUIRED -> buildCustomFieldDetail(key, decision, canMutate, isOwner);
            default -> throw new ResourceNotFoundException("Unknown integrity check: " + checkId);
        };
    }

    public ResolutionOutcomeResponse recordDecision(
        String checkId,
        String findingKey,
        ResolutionDecisionRequest req,
        AdminPrincipal actor,
        String correlationId
    ) {
        String key = safeTrim(findingKey);
        String status = safeTrim(req != null ? req.decisionStatus() : null).toUpperCase(Locale.ROOT);
        String reason = safeTrim(req != null ? req.reason() : null);

        if (!List.of("VERIFIED_EXCEPTION", "DISTINCT_PAIR", "UNDER_REVIEW", "REOPEN").contains(status)) {
            throw new AdminValidationException("Invalid decision status.", Map.of("decisionStatus", "Supported values: VERIFIED_EXCEPTION, DISTINCT_PAIR, UNDER_REVIEW, REOPEN."));
        }
        if (("VERIFIED_EXCEPTION".equals(status) || "DISTINCT_PAIR".equals(status)) && reason.length() < 5) {
            throw new AdminValidationException("Reason required for exception.", Map.of("reason", "Enter an administrator justification of at least 5 characters."));
        }

        FindingDetailResponse detail = getFindingDetail(checkId, key, actor);
        String evidenceJson = writeJson(buildEvidenceMap(checkId, key, detail));
        String actorUsername = actor != null ? actor.username() : "system";

        Long historyId = txTemplate.execute(tx -> {
            if ("REOPEN".equals(status)) {
                jdbc.update(
                    "DELETE FROM admin_ops.integrity_exceptions WHERE check_id = :cid AND finding_key = :fkey",
                    Map.of("cid", checkId, "fkey", key)
                );
            } else {
                jdbc.update(
                    """
                    INSERT INTO admin_ops.integrity_exceptions (
                        check_id, finding_key, decision_status, reason, evidence_snapshot, decided_by, decided_at
                    )
                    VALUES (:cid, :fkey, :status, :reason, CAST(:ev AS JSONB), :by, CURRENT_TIMESTAMP)
                    ON CONFLICT (check_id, finding_key) DO UPDATE SET
                        decision_status = EXCLUDED.decision_status,
                        reason = EXCLUDED.reason,
                        evidence_snapshot = EXCLUDED.evidence_snapshot,
                        decided_by = EXCLUDED.decided_by,
                        decided_at = CURRENT_TIMESTAMP
                    """,
                    new MapSqlParameterSource()
                        .addValue("cid", checkId)
                        .addValue("fkey", key)
                        .addValue("status", status)
                        .addValue("reason", reason.isEmpty() ? "Marked " + status : reason)
                        .addValue("ev", evidenceJson)
                        .addValue("by", actorUsername)
                );
            }

            auditService.recordCatalogMutation(
                correlationId,
                actor,
                detail.targetResource(),
                detail.recordId(),
                "INTEGRITY_" + status,
                Map.of("checkId", checkId, "findingKey", key, "previousDecision", detail.exceptionDecision() != null ? detail.exceptionDecision().decisionStatus() : "OPEN"),
                Map.of("decisionStatus", status, "reason", reason),
                reason.isEmpty() ? "Integrity decision updated" : reason
            );

            return insertHistoryRow(
                correlationId, actorUsername, checkId, detail.checkTitle(),
                detail.targetResource(), detail.recordId(), detail.recordName(),
                status, Map.of("status", detail.resolutionStatus()), Map.of("decisionStatus", status),
                reason.isEmpty() ? "Updated review status" : reason,
                ("VERIFIED_EXCEPTION".equals(status) || "DISTINCT_PAIR".equals(status))
                    ? "VERIFIED_EXCEPTION"
                    : "STILL_NEEDS_REVIEW"
            );
        });

        return finalizeRevalidation(checkId, key, status, detail.resolutionStatus(), status, historyId);
    }

    public ResolutionOutcomeResponse resolveFinding(
        String checkId,
        String findingKey,
        ResolveFindingRequest req,
        AdminPrincipal actor,
        String correlationId
    ) {
        if (req == null || safeTrim(req.actionType()).isEmpty()) {
            throw new AdminValidationException("Resolution action required.", Map.of("actionType", "Select a resolution action."));
        }
        String key = safeTrim(findingKey);
        String action = req.actionType().trim().toUpperCase(Locale.ROOT);
        String reason = safeTrim(req.reason());
        String actorUsername = actor != null ? actor.username() : "system";

        if ("KEEP_VERIFIED_EXCEPTION".equals(action)) {
            return recordDecision(checkId, key, new ResolutionDecisionRequest("VERIFIED_EXCEPTION", reason), actor, correlationId);
        }
        if ("KEEP_BOTH_DISTINCT".equals(action)) {
            return recordDecision(checkId, key, new ResolutionDecisionRequest("DISTINCT_PAIR", reason), actor, correlationId);
        }
        if ("LEAVE_UNDER_REVIEW".equals(action)) {
            return recordDecision(checkId, key, new ResolutionDecisionRequest("UNDER_REVIEW", reason.isEmpty() ? "Left under review" : reason), actor, correlationId);
        }

        FindingDetailResponse detailBefore = getFindingDetail(checkId, key, actor);
        Long historyId = txTemplate.execute(tx -> executeMutation(checkId, key, action, req, detailBefore, actor, actorUsername, correlationId));

        return finalizeRevalidation(checkId, key, action, null, null, historyId);
    }

    @Transactional(readOnly = true)
    public ResolutionOutcomeResponse revalidateOnly(String checkId, String findingKey) {
        boolean stillActive = checksService.isFindingStillActive(checkId, safeTrim(findingKey));
        long count = checksService.countForCheck(checkId);
        ExceptionDecisionDto decision = loadDecision(checkId, safeTrim(findingKey));
        String verificationStatus;
        String label;
        if (!stillActive) {
            if (decision != null && ("VERIFIED_EXCEPTION".equals(decision.decisionStatus()) || "DISTINCT_PAIR".equals(decision.decisionStatus())) && !decision.evidenceChanged()) {
                verificationStatus = "VERIFIED_EXCEPTION";
                label = "Verified Exception";
            } else {
                verificationStatus = "RESOLVED";
                label = "Resolved";
            }
        } else {
            verificationStatus = "STILL_NEEDS_REVIEW";
            label = "Still Needs Review";
        }
        return new ResolutionOutcomeResponse(
            checkId,
            findingKey,
            "REVALIDATE",
            true,
            verificationStatus,
            label,
            count,
            "Live database verification completed: " + label + ".",
            null
        );
    }

    @Transactional(readOnly = true)
    public PagedResolutionHistoryResponse listHistory(String checkId, int page, int size) {
        int safeSize = Math.max(1, Math.min(size, 100));
        int safePage = Math.max(0, page);
        String filterCheck = safeTrim(checkId);

        MapSqlParameterSource params = new MapSqlParameterSource()
            .addValue("cid", filterCheck)
            .addValue("limit", safeSize)
            .addValue("offset", (long) safePage * safeSize);

        Long total = jdbc.queryForObject(
            "SELECT COUNT(*) FROM admin_ops.integrity_resolution_history WHERE (:cid = '' OR check_id = :cid)",
            params,
            Long.class
        );
        long safeTotal = total != null ? total : 0L;
        int totalPages = safeTotal == 0 ? 0 : (int) Math.ceil((double) safeTotal / safeSize);

        List<ResolutionHistoryItemDto> items = jdbc.query(
            """
            SELECT id, correlation_id, actor_username, check_id, check_title, entity_type,
                   record_key, record_label, action_type, reason, outcome, created_at
            FROM admin_ops.integrity_resolution_history
            WHERE (:cid = '' OR check_id = :cid)
            ORDER BY created_at DESC, id DESC
            LIMIT :limit OFFSET :offset
            """,
            params,
            (rs, rowNum) -> {
                Timestamp ts = rs.getTimestamp("created_at");
                return new ResolutionHistoryItemDto(
                    rs.getLong("id"),
                    rs.getString("correlation_id"),
                    rs.getString("actor_username"),
                    rs.getString("check_id"),
                    rs.getString("check_title"),
                    rs.getString("entity_type"),
                    rs.getString("record_key"),
                    rs.getString("record_label"),
                    rs.getString("action_type"),
                    rs.getString("reason"),
                    rs.getString("outcome"),
                    ts != null ? ts.toInstant().toString() : Instant.now().toString()
                );
            }
        );

        return new PagedResolutionHistoryResponse(safeTotal, safePage, safeSize, totalPages, items);
    }

    private Long executeMutation(
        String checkId,
        String findingKey,
        String action,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        return switch (checkId) {
            case AdminDataChecksService.CHK_ROUTES_WITHOUT_SERVICE -> mutateRouteServiceLink(findingKey, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_ROUTES_WITHOUT_STOPS -> mutateRouteStops(findingKey, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_UNMAPPED_STOPS -> mutateLinkStopCity(findingKey, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_CROSS_DISTRICT -> mutateCrossDistrict(findingKey, action, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_DUPLICATE_STOPS -> mutateDuplicateStops(findingKey, action, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_SEQUENCE_GAPS -> mutateSequenceRepair(findingKey, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_COORDINATES -> mutateStopCoordinates(findingKey, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_ENDPOINT_MISMATCH -> mutateEndpointMismatch(findingKey, action, req, detailBefore, actor, actorUsername, correlationId);
            case AdminDataChecksService.CHK_CUSTOM_REQUIRED -> mutateCustomFields(findingKey, req, detailBefore, actor, actorUsername, correlationId);
            default -> throw new ResourceNotFoundException("Unknown integrity check: " + checkId);
        };
    }

    private Long mutateRouteServiceLink(
        String routeId,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        Map<String, String> err = new LinkedHashMap<>();
        String opId = safeTrim(req.operatorId());
        String busName = safeTrim(req.publishedBusName());
        String coach = safeTrim(req.coachType());
        String seat = safeTrim(req.seatType());
        String calId = safeTrim(req.calendarId());
        LocalTime firstDep = validator.parseLocalTime(req.firstDeparture(), "firstDeparture", err);
        LocalTime lastDep = validator.parseLocalTime(req.lastDeparture(), "lastDeparture", err);
        validator.requireText(opId, "operatorId", 64, err);
        validator.requireText(busName, "publishedBusName", 200, err);
        validator.requireText(coach, "coachType", 64, err);
        validator.requireText(seat, "seatType", 64, err);
        validator.requireText(calId, "calendarId", 64, err);
        if (req.isAc() == null) err.put("isAc", "AC status is required.");
        if (req.frequencyMinMinutes() == null || req.frequencyMinMinutes() < 1) err.put("frequencyMinMinutes", "Frequency must be >= 1 minute.");
        if (req.typicalDurationMinutes() == null || req.typicalDurationMinutes() < 1) err.put("typicalDurationMinutes", "Duration must be >= 1 minute.");
        if (req.minFareInr() == null || req.minFareInr() < 1) err.put("minFareInr", "Minimum fare must be >= ₹1.");
        if (!err.isEmpty()) throw new AdminValidationException("Invalid bus service values.", err);

        Integer existingService = jdbc.queryForObject("SELECT COUNT(*) FROM public.bus_services WHERE route_id = :rid", Map.of("rid", routeId), Integer.class);
        if (existingService != null && existingService > 0) {
            throw new BlockedOperationException("Route already has a linked commercial bus service.");
        }
        if (count("SELECT COUNT(*) FROM public.bus_operators WHERE operator_id = :k", opId) == 0) {
            throw new AdminValidationException("Operator not found.", Map.of("operatorId", "Select an existing operator."));
        }
        if (count("SELECT COUNT(*) FROM public.service_calendars WHERE calendar_id = :k", calId) == 0) {
            throw new AdminValidationException("Calendar not found.", Map.of("calendarId", "Select a valid service calendar."));
        }

        revisionService.verifyAndBump("bus_routes", routeId, req.expectedRevision(), actorUsername, detailBefore.primaryRecord());

        String verStatus = safeTrim(req.verificationStatus()).isEmpty() ? "manual_verified" : safeTrim(req.verificationStatus());
        jdbc.update(
            """
            INSERT INTO public.bus_services (
                route_id, operator_id, published_bus_name, coach_type, is_ac, seat_type,
                calendar_id, first_departure, last_departure, frequency_min_minutes,
                typical_duration_minutes, min_fare_inr, source_id, verification_status
            )
            VALUES (:rid, :op, :name, :coach, :ac, :seat, :cal, :fdep, :ldep, :freq, :dur, :fare, :src, :ver)
            """,
            new MapSqlParameterSource()
                .addValue("rid", routeId)
                .addValue("op", opId)
                .addValue("name", busName)
                .addValue("coach", coach)
                .addValue("ac", req.isAc())
                .addValue("seat", seat)
                .addValue("cal", calId)
                .addValue("fdep", Time.valueOf(firstDep))
                .addValue("ldep", Time.valueOf(lastDep))
                .addValue("freq", req.frequencyMinMinutes())
                .addValue("dur", req.typicalDurationMinutes())
                .addValue("fare", req.minFareInr())
                .addValue("src", nullable(req.sourceId()))
                .addValue("ver", verStatus)
        );
        customFieldService.saveCustomValues("bus_services", routeId, req.customFields(), true);
        revisionService.initializeRevision("bus_services", routeId, actorUsername);

        Map<String, Object> after = Map.of("routeId", routeId, "operatorId", opId, "publishedBusName", busName, "minFareInr", req.minFareInr());
        auditService.recordCatalogMutation(correlationId, actor, "bus_services", routeId, "INTEGRITY_LINK_SERVICE", detailBefore.primaryRecord(), after, resolveReason(req, "Linked commercial service to route"));
        return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_ROUTES_WITHOUT_SERVICE, detailBefore.checkTitle(), "bus_routes", routeId, detailBefore.recordName(), "CREATE_LINKED_SERVICE", detailBefore.primaryRecord(), after, resolveReason(req, "Linked commercial service"), "SAVED_RECHECK_PENDING");
    }

    private Long mutateRouteStops(
        String routeId,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        List<Map<String, Object>> afterStops = composeService.replaceRouteStops(routeId, req.expectedRevision(), req.routeStops(), actor, correlationId);
        return insertHistoryRow(
            correlationId, actorUsername, AdminDataChecksService.CHK_ROUTES_WITHOUT_STOPS, detailBefore.checkTitle(),
            "bus_routes", routeId, detailBefore.recordName(), "SAVE_ROUTE_STOPS",
            Map.of("stops", detailBefore.relationships().getOrDefault("orderedStops", List.of())),
            Map.of("stops", afterStops),
            resolveReason(req, "Populated ordered route stops"),
            "SAVED_RECHECK_PENDING"
        );
    }

    private Long mutateSequenceRepair(
        String routeId,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        List<Map<String, Object>> afterStops = composeService.replaceRouteStops(routeId, req.expectedRevision(), req.routeStops(), actor, correlationId);
        return insertHistoryRow(
            correlationId, actorUsername, AdminDataChecksService.CHK_SEQUENCE_GAPS, detailBefore.checkTitle(),
            "bus_routes", routeId, detailBefore.recordName(), "SAVE_ROUTE_STOPS",
            Map.of("stops", detailBefore.relationships().getOrDefault("orderedStops", List.of())),
            Map.of("stops", afterStops),
            resolveReason(req, "Normalized stop sequence numbering"),
            "SAVED_RECHECK_PENDING"
        );
    }

    private Long mutateLinkStopCity(
        String stopId,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        String cityId = safeTrim(req.cityId());
        if (cityId.isEmpty()) {
            throw new AdminValidationException("City is required.", Map.of("cityId", "Select a canonical city to link."));
        }
        if (count("SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :k", stopId) == 0) {
            throw new ResourceNotFoundException("Stop '" + stopId + "' not found.");
        }
        if (count("SELECT COUNT(*) FROM public.bus_cities WHERE city_id = :k", cityId) == 0) {
            throw new AdminValidationException("City not found.", Map.of("cityId", "Unknown city ID: " + cityId));
        }

        revisionService.verifyAndBump("bus_stops", stopId, req.expectedRevision(), actorUsername, detailBefore.primaryRecord());
        int inserted = jdbc.update(
            "INSERT INTO public.bus_stop_cities (stop_id, city_id) VALUES (:s, :c) ON CONFLICT (stop_id, city_id) DO NOTHING",
            Map.of("s", stopId, "c", cityId)
        );
        if (inserted == 0) {
            throw new BlockedOperationException("Stop '" + stopId + "' is already linked to city '" + cityId + "'.");
        }

        Map<String, Object> after = Map.of("stopId", stopId, "cityId", cityId);
        auditService.recordCatalogMutation(correlationId, actor, "bus_stop_cities", stopId + "::" + cityId, "LINK_CITY", detailBefore.relationships().get("cities"), after, resolveReason(req, "Linked stop to canonical city"));
        return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_UNMAPPED_STOPS, detailBefore.checkTitle(), "bus_stops", stopId, detailBefore.recordName(), "LINK_STOP_CITY", detailBefore.relationships().get("cities"), after, resolveReason(req, "Linked stop to canonical city"), "SAVED_RECHECK_PENDING");
    }

    private Long mutateCrossDistrict(
        String findingKey,
        String action,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        StopCityPair pair = decodeStopCityKey(findingKey);
        if (count("SELECT COUNT(*) FROM public.bus_stop_cities WHERE stop_id = :s AND city_id = :c", Map.of("s", pair.stopId(), "c", pair.cityId())) == 0) {
            throw new ResourceNotFoundException("Mapping " + pair.stopId() + " -> " + pair.cityId() + " no longer exists.");
        }
        revisionService.verifyAndBump("bus_stops", pair.stopId(), req.expectedRevision(), actorUsername, detailBefore.primaryRecord());

        if ("CHANGE_LINKED_CITY".equals(action)) {
            String newCityId = safeTrim(req.newCityId());
            if (newCityId.isEmpty() || newCityId.equals(pair.cityId())) {
                throw new AdminValidationException("Target city is invalid.", Map.of("newCityId", "Select a different canonical city."));
            }
            if (count("SELECT COUNT(*) FROM public.bus_cities WHERE city_id = :k", newCityId) == 0) {
                throw new AdminValidationException("Target city not found.", Map.of("newCityId", "Unknown city ID."));
            }
            jdbc.update(
                "INSERT INTO public.bus_stop_cities (stop_id, city_id) VALUES (:s, :c) ON CONFLICT (stop_id, city_id) DO NOTHING",
                Map.of("s", pair.stopId(), "c", newCityId)
            );
            jdbc.update(
                "DELETE FROM public.bus_stop_cities WHERE stop_id = :s AND city_id = :c",
                Map.of("s", pair.stopId(), "c", pair.cityId())
            );
            jdbc.update(
                "DELETE FROM admin_ops.integrity_exceptions WHERE check_id = :cid AND finding_key = :fkey",
                Map.of("cid", AdminDataChecksService.CHK_CROSS_DISTRICT, "fkey", findingKey)
            );
            Map<String, Object> after = Map.of("stopId", pair.stopId(), "previousCityId", pair.cityId(), "newCityId", newCityId);
            auditService.recordCatalogMutation(correlationId, actor, "bus_stop_cities", findingKey, "CHANGE_CITY_MAPPING", detailBefore.primaryRecord(), after, resolveReason(req, "Replaced mismatched city mapping"));
            return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_CROSS_DISTRICT, detailBefore.checkTitle(), "bus_stop_cities", detailBefore.recordId(), detailBefore.recordName(), "CHANGE_LINKED_CITY", detailBefore.primaryRecord(), after, resolveReason(req, "Changed linked city"), "SAVED_RECHECK_PENDING");
        }

        if ("UNLINK_CITY_MAPPING".equals(action)) {
            jdbc.update(
                "DELETE FROM public.bus_stop_cities WHERE stop_id = :s AND city_id = :c",
                Map.of("s", pair.stopId(), "c", pair.cityId())
            );
            jdbc.update(
                "DELETE FROM admin_ops.integrity_exceptions WHERE check_id = :cid AND finding_key = :fkey",
                Map.of("cid", AdminDataChecksService.CHK_CROSS_DISTRICT, "fkey", findingKey)
            );
            Map<String, Object> after = Map.of("unlinkedStopId", pair.stopId(), "unlinkedCityId", pair.cityId());
            auditService.recordCatalogMutation(correlationId, actor, "bus_stop_cities", findingKey, "UNLINK_CITY_MAPPING", detailBefore.primaryRecord(), after, resolveReason(req, "Removed erroneous cross-district mapping"));
            return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_CROSS_DISTRICT, detailBefore.checkTitle(), "bus_stop_cities", detailBefore.recordId(), detailBefore.recordName(), "UNLINK_CITY_MAPPING", detailBefore.primaryRecord(), after, resolveReason(req, "Unlinked city mapping"), "SAVED_RECHECK_PENDING");
        }

        throw new AdminValidationException("Unsupported action.", Map.of("actionType", "Unsupported cross-district action: " + action));
    }

    private Long mutateDuplicateStops(
        String findingKey,
        String action,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        DuplicatePair pair = parseDuplicatePair(findingKey);

        if ("UPDATE_STOP".equals(action)) {
            String target = safeTrim(req.targetStopId());
            if (!target.equals(pair.stopA()) && !target.equals(pair.stopB())) {
                throw new AdminValidationException("Invalid target stop.", Map.of("targetStopId", "Must match Record A or Record B."));
            }
            Long expected = target.equals(pair.stopA()) ? req.expectedRevision() : req.secondaryRevision();
            StopSnapshotDto currentSnap = target.equals(pair.stopA()) ? detailBefore.duplicateA() : detailBefore.duplicateB();
            Map<String, String> err = new LinkedHashMap<>();
            String name = safeTrim(req.stopName()).isEmpty() ? currentSnap.stopName() : safeTrim(req.stopName());
            String loc = safeTrim(req.locality()).isEmpty() ? currentSnap.locality() : safeTrim(req.locality());
            String dist = safeTrim(req.district()).isEmpty() ? currentSnap.district() : safeTrim(req.district());
            String state = safeTrim(req.state()).isEmpty() ? currentSnap.state() : safeTrim(req.state());
            BigDecimal lat = req.latitude() != null ? req.latitude() : currentSnap.latitude();
            BigDecimal lng = req.longitude() != null ? req.longitude() : currentSnap.longitude();
            validator.requireText(name, "stopName", 160, err);
            validator.requireText(loc, "locality", 160, err);
            validator.requireText(dist, "district", 120, err);
            validator.validateCoordinates(lat, lng, "", err);
            if (!err.isEmpty()) throw new AdminValidationException("Invalid stop update.", err);

            revisionService.verifyAndBump("bus_stops", target, expected, actorUsername, currentSnap);
            jdbc.update(
                """
                UPDATE public.bus_stops
                SET stop_name = :name, locality = :loc, district = :dist, state = :state, latitude = :lat, longitude = :lng
                WHERE stop_id = :id
                """,
                new MapSqlParameterSource()
                    .addValue("id", target).addValue("name", name).addValue("loc", loc)
                    .addValue("dist", dist).addValue("state", state).addValue("lat", lat).addValue("lng", lng)
            );
            Map<String, Object> after = Map.of("stopId", target, "stopName", name, "locality", loc, "district", dist, "latitude", lat, "longitude", lng);
            auditService.recordCatalogMutation(correlationId, actor, "bus_stops", target, "INTEGRITY_EDIT_DUPLICATE_STOP", currentSnap, after, resolveReason(req, "Updated candidate duplicate stop"));
            return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_DUPLICATE_STOPS, detailBefore.checkTitle(), "bus_stops", target, name, "UPDATE_STOP", currentSnap, after, resolveReason(req, "Edited stop record"), "SAVED_RECHECK_PENDING");
        }

        if ("MERGE_STOPS".equals(action)) {
            if (actor == null || actor.role() != AdminRole.OWNER) {
                throw new AccessDeniedException("Only Owner administrators can permanently merge and delete a duplicate stop record.");
            }
            String surviving = safeTrim(req.survivingStopId());
            String retired = safeTrim(req.retiredStopId());
            if (!(surviving.equals(pair.stopA()) && retired.equals(pair.stopB()))
                && !(surviving.equals(pair.stopB()) && retired.equals(pair.stopA()))) {
                throw new AdminValidationException("Invalid merge selection.", Map.of("survivingStopId", "Surviving and retired IDs must match the compared duplicate pair."));
            }
            Long revA = req.expectedRevision();
            Long revB = req.secondaryRevision();
            Long survRev = surviving.equals(pair.stopA()) ? revA : revB;
            Long retRev = retired.equals(pair.stopA()) ? revA : revB;
            StopSnapshotDto survBefore = surviving.equals(pair.stopA()) ? detailBefore.duplicateA() : detailBefore.duplicateB();
            StopSnapshotDto retBefore = retired.equals(pair.stopA()) ? detailBefore.duplicateA() : detailBefore.duplicateB();

            revisionService.verifyAndBump("bus_stops", surviving, survRev, actorUsername, survBefore);
            revisionService.verifyAndBump("bus_stops", retired, retRev, actorUsername, retBefore);

            // Reassign origin/destination references, ordered route stops, and unique city links cleanly
            int movedOrigins = jdbc.update("UPDATE public.bus_routes SET origin_stop_id = :surv WHERE origin_stop_id = :ret", Map.of("surv", surviving, "ret", retired));
            int movedDests = jdbc.update("UPDATE public.bus_routes SET destination_stop_id = :surv WHERE destination_stop_id = :ret", Map.of("surv", surviving, "ret", retired));
            int movedVisits = jdbc.update("UPDATE public.bus_route_stops SET stop_id = :surv WHERE stop_id = :ret", Map.of("surv", surviving, "ret", retired));
            int mergedCities = jdbc.update(
                """
                INSERT INTO public.bus_stop_cities (stop_id, city_id)
                SELECT :surv, city_id FROM public.bus_stop_cities WHERE stop_id = :ret
                ON CONFLICT (stop_id, city_id) DO NOTHING
                """,
                Map.of("surv", surviving, "ret", retired)
            );
            jdbc.update("DELETE FROM public.bus_stop_cities WHERE stop_id = :ret", Map.of("ret", retired));

            if (!safeTrim(req.stopName()).isEmpty() || req.latitude() != null || req.longitude() != null) {
                Map<String, String> err = new LinkedHashMap<>();
                String nextName = safeTrim(req.stopName()).isEmpty() ? survBefore.stopName() : safeTrim(req.stopName());
                String nextLoc = safeTrim(req.locality()).isEmpty() ? survBefore.locality() : safeTrim(req.locality());
                String nextDist = safeTrim(req.district()).isEmpty() ? survBefore.district() : safeTrim(req.district());
                String nextState = safeTrim(req.state()).isEmpty() ? survBefore.state() : safeTrim(req.state());
                BigDecimal nextLat = req.latitude() != null ? req.latitude() : survBefore.latitude();
                BigDecimal nextLng = req.longitude() != null ? req.longitude() : survBefore.longitude();
                validator.requireText(nextName, "stopName", 160, err);
                validator.requireText(nextLoc, "locality", 160, err);
                validator.requireText(nextDist, "district", 120, err);
                validator.validateCoordinates(nextLat, nextLng, "", err);
                if (!err.isEmpty()) throw new AdminValidationException("Invalid merged survivor fields.", err);
                jdbc.update(
                    """
                    UPDATE public.bus_stops
                    SET stop_name = :name, locality = :loc, district = :dist, state = :state, latitude = :lat, longitude = :lng
                    WHERE stop_id = :id
                    """,
                    new MapSqlParameterSource()
                        .addValue("id", surviving).addValue("name", nextName).addValue("loc", nextLoc)
                        .addValue("dist", nextDist).addValue("state", nextState).addValue("lat", nextLat).addValue("lng", nextLng)
                );
            }

            // Reassign or discard custom field values for retired stop
            jdbc.update("DELETE FROM admin_ops.stop_custom_values WHERE stop_id = :ret", Map.of("ret", retired));
            int deleted = jdbc.update("DELETE FROM public.bus_stops WHERE stop_id = :ret", Map.of("ret", retired));
            if (deleted != 1) {
                throw new BlockedOperationException("Could not retire stop '" + retired + "'.");
            }
            revisionService.removeRevision("bus_stops", retired);
            jdbc.update("DELETE FROM admin_ops.integrity_exceptions WHERE check_id = :cid AND finding_key = :fkey", Map.of("cid", AdminDataChecksService.CHK_DUPLICATE_STOPS, "fkey", findingKey));

            Map<String, Object> beforeMap = Map.of("surviving", survBefore, "retired", retBefore);
            Map<String, Object> afterMap = Map.of("survivingStopId", surviving, "retiredStopId", retired, "movedOrigins", movedOrigins, "movedDestinations", movedDests, "movedRouteStops", movedVisits, "mergedCityMappings", mergedCities);
            auditService.recordCatalogMutation(correlationId, actor, "bus_stops", surviving, "MERGE_DUPLICATE_STOP", beforeMap, afterMap, resolveReason(req, "Merged duplicate stop into " + surviving));
            return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_DUPLICATE_STOPS, detailBefore.checkTitle(), "bus_stops", surviving + " <- " + retired, detailBefore.recordName(), "MERGE_STOPS", beforeMap, afterMap, resolveReason(req, "Merged duplicate stop"), "SAVED_RECHECK_PENDING");
        }

        throw new AdminValidationException("Unsupported duplicate stop action.", Map.of("actionType", "Unsupported action: " + action));
    }

    private Long mutateStopCoordinates(
        String stopId,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        Map<String, String> err = new LinkedHashMap<>();
        validator.validateCoordinates(req.latitude(), req.longitude(), "", err);
        if (req.latitude() != null && req.longitude() != null
            && Math.abs(req.latitude().doubleValue() - 22.5726) < 0.0001
            && Math.abs(req.longitude().doubleValue() - 88.3639) < 0.0001) {
            err.put("latitude", "Cannot save un-geocoded Kolkata placeholder centroid (22.5726, 88.3639). Enter real GPS coordinates.");
        }
        if (req.latitude() != null && req.longitude() != null) {
            double lat = req.latitude().doubleValue();
            double lng = req.longitude().doubleValue();
            if (lat < WB_MIN_LAT || lat > WB_MAX_LAT || lng < WB_MIN_LNG || lng > WB_MAX_LNG) {
                err.put("latitude", "Coordinates fall outside West Bengal service bounds (" + WB_MIN_LAT + "–" + WB_MAX_LAT + " N, " + WB_MIN_LNG + "–" + WB_MAX_LNG + " E).");
            }
        }
        if (!err.isEmpty()) throw new AdminValidationException("Invalid GPS coordinates.", err);

        revisionService.verifyAndBump("bus_stops", stopId, req.expectedRevision(), actorUsername, detailBefore.primaryRecord());
        jdbc.update(
            "UPDATE public.bus_stops SET latitude = :lat, longitude = :lng WHERE stop_id = :id",
            Map.of("id", stopId, "lat", req.latitude(), "lng", req.longitude())
        );
        Map<String, Object> after = Map.of("stopId", stopId, "latitude", req.latitude(), "longitude", req.longitude());
        auditService.recordCatalogMutation(correlationId, actor, "bus_stops", stopId, "UPDATE_GPS_COORDINATES", detailBefore.primaryRecord(), after, resolveReason(req, "Updated stop GPS coordinates"));
        return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_COORDINATES, detailBefore.checkTitle(), "bus_stops", stopId, detailBefore.recordName(), "UPDATE_STOP_COORDINATES", detailBefore.primaryRecord(), after, resolveReason(req, "Updated GPS coordinates"), "SAVED_RECHECK_PENDING");
    }

    private Long mutateEndpointMismatch(
        String routeId,
        String action,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        if ("SAVE_ROUTE_STOPS".equals(action)) {
            List<Map<String, Object>> afterStops = composeService.replaceRouteStops(routeId, req.expectedRevision(), req.routeStops(), actor, correlationId);
            return insertHistoryRow(
                correlationId, actorUsername, AdminDataChecksService.CHK_ENDPOINT_MISMATCH, detailBefore.checkTitle(),
                "bus_routes", routeId, detailBefore.recordName(), "SAVE_ROUTE_STOPS",
                detailBefore.relationships().get("orderedStops"), Map.of("stops", afterStops),
                resolveReason(req, "Updated route stops to align endpoints"), "SAVED_RECHECK_PENDING"
            );
        }

        if ("ALIGN_ENDPOINTS".equals(action)) {
            String orig = safeTrim(req.originStopId());
            String dest = safeTrim(req.destinationStopId());
            Map<String, String> err = new LinkedHashMap<>();
            validator.requireText(orig, "originStopId", 80, err);
            validator.requireText(dest, "destinationStopId", 80, err);
            if (!orig.isEmpty() && count("SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :k", orig) == 0) {
                err.put("originStopId", "Origin stop not found.");
            }
            if (!dest.isEmpty() && count("SELECT COUNT(*) FROM public.bus_stops WHERE stop_id = :k", dest) == 0) {
                err.put("destinationStopId", "Destination stop not found.");
            }
            if (!err.isEmpty()) throw new AdminValidationException("Invalid route endpoints.", err);

            revisionService.verifyAndBump("bus_routes", routeId, req.expectedRevision(), actorUsername, detailBefore.primaryRecord());
            jdbc.update(
                "UPDATE public.bus_routes SET origin_stop_id = :orig, destination_stop_id = :dest WHERE route_id = :rid",
                Map.of("rid", routeId, "orig", orig, "dest", dest)
            );
            Map<String, Object> after = Map.of("routeId", routeId, "origin_stop_id", orig, "destination_stop_id", dest);
            auditService.recordCatalogMutation(correlationId, actor, "bus_routes", routeId, "ALIGN_ROUTE_ENDPOINTS", detailBefore.primaryRecord(), after, resolveReason(req, "Aligned route origin/destination with stop sequence"));
            return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_ENDPOINT_MISMATCH, detailBefore.checkTitle(), "bus_routes", routeId, detailBefore.recordName(), "ALIGN_ENDPOINTS", detailBefore.primaryRecord(), after, resolveReason(req, "Aligned route endpoints"), "SAVED_RECHECK_PENDING");
        }

        throw new AdminValidationException("Unsupported endpoint resolution action.", Map.of("actionType", "Unsupported action: " + action));
    }

    private Long mutateCustomFields(
        String findingKey,
        ResolveFindingRequest req,
        FindingDetailResponse detailBefore,
        AdminPrincipal actor,
        String actorUsername,
        String correlationId
    ) {
        String[] parts = findingKey.split("::", 2);
        if (parts.length != 2) {
            throw new ResourceNotFoundException("Invalid custom field finding key.");
        }
        String entityType = parts[0];
        String entityId = parts[1];
        revisionService.verifyAndBump(entityType, entityId, req.expectedRevision(), actorUsername, detailBefore.primaryRecord());
        customFieldService.saveCustomValues(entityType, entityId, req.customFields(), true);
        Map<String, Object> after = Map.of("entityType", entityType, "entityId", entityId, "customFields", req.customFields() != null ? req.customFields() : Map.of());
        auditService.recordCatalogMutation(correlationId, actor, entityType, entityId, "FILL_REQUIRED_CUSTOM_FIELDS", detailBefore.primaryRecord(), after, resolveReason(req, "Completed required custom fields"));
        return insertHistoryRow(correlationId, actorUsername, AdminDataChecksService.CHK_CUSTOM_REQUIRED, detailBefore.checkTitle(), entityType, entityId, detailBefore.recordName(), "SAVE_CUSTOM_FIELDS", detailBefore.primaryRecord(), after, resolveReason(req, "Completed required custom fields"), "SAVED_RECHECK_PENDING");
    }

    private ResolutionOutcomeResponse finalizeRevalidation(
        String checkId,
        String findingKey,
        String action,
        String previousDecisionStatus,
        String explicitDecisionStatus,
        Long historyId
    ) {
        try {
            boolean stillActive = checksService.isFindingStillActive(checkId, findingKey);
            long count = checksService.countForCheck(checkId);
            String verificationStatus;
            String outcomeLabel;
            String message;

            if (!stillActive) {
                if ("VERIFIED_EXCEPTION".equals(explicitDecisionStatus) || "DISTINCT_PAIR".equals(explicitDecisionStatus)) {
                    verificationStatus = "VERIFIED_EXCEPTION";
                    outcomeLabel = "Verified Exception";
                    message = "Exception recorded and verified against live catalog state.";
                } else {
                    verificationStatus = "RESOLVED";
                    outcomeLabel = "Resolved";
                    message = "Changes saved and verified. This finding no longer fails the integrity rule.";
                }
            } else if ("UNDER_REVIEW".equals(explicitDecisionStatus)) {
                verificationStatus = "STILL_NEEDS_REVIEW";
                outcomeLabel = "Left Under Review";
                message = "Review note recorded; finding remains open for follow-up.";
            } else {
                verificationStatus = "STILL_NEEDS_REVIEW";
                outcomeLabel = "Still Needs Review";
                message = "Changes saved cleanly, but live revalidation shows the finding still triggers this rule.";
            }

            if (historyId != null) {
                jdbc.update(
                    "UPDATE admin_ops.integrity_resolution_history SET outcome = :out WHERE id = :id",
                    Map.of("out", verificationStatus, "id", historyId)
                );
            }
            return new ResolutionOutcomeResponse(checkId, findingKey, action, true, verificationStatus, outcomeLabel, count, message, historyId);
        } catch (Exception ex) {
            if (historyId != null) {
                try {
                    jdbc.update(
                        "UPDATE admin_ops.integrity_resolution_history SET outcome = 'SAVED_RECHECK_PENDING' WHERE id = :id",
                        Map.of("id", historyId)
                    );
                } catch (Exception ignored) {
                }
            }
            return new ResolutionOutcomeResponse(
                checkId,
                findingKey,
                action,
                true,
                "SAVED_RECHECK_PENDING",
                "Saved — Recheck Pending",
                -1L,
                "Database update succeeded, but live revalidation could not complete right now. Retry verification without re-saving.",
                historyId
            );
        }
    }

    private FindingDetailResponse buildRouteWithoutServiceDetail(String routeId, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        Map<String, Object> route = loadRoute(routeId);
        List<Map<String, Object>> stops = loadOrderedRouteStops(routeId);
        List<Map<String, Object>> operators = jdbc.queryForList("SELECT operator_id, operator_name, service_type FROM public.bus_operators ORDER BY operator_name ASC", Map.of());
        List<Map<String, Object>> calendars = jdbc.queryForList("SELECT calendar_id, calendar_name, active_days_summary FROM public.service_calendars ORDER BY calendar_name ASC", Map.of());
        List<CustomFieldDefinitionDto> serviceCustomDefs = customFieldService.listDefinitions("bus_services").stream().filter(CustomFieldDefinitionDto::active).toList();
        long rev = revisionService.currentRevision("bus_routes", routeId);

        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        rels.put("orderedStops", stops);
        rels.put("operators", operators);
        rels.put("calendars", calendars);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_ROUTES_WITHOUT_SERVICE,
            "Directory-only routes without linked bus services",
            "WARNING",
            "bus_routes",
            routeId,
            routeId,
            str(route.get("public_route_number")) + " (" + str(route.get("direction")) + ")",
            "This route exists in public.bus_routes with no matching row in public.bus_services.",
            "Directory-only routes remain browseable by route number, but passengers cannot view commercial fares, coach tiers, or departure frequencies.",
            "Inspect the route corridor and link an authentic commercial bus service with verified operator, schedule, and fare details.",
            decision != null ? decision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            route,
            rels,
            null,
            null,
            null,
            null,
            decision,
            Map.of("customFieldDefinitions", serviceCustomDefs)
        );
    }

    private FindingDetailResponse buildRouteWithoutStopsDetail(String routeId, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        Map<String, Object> route = loadRoute(routeId);
        List<Map<String, Object>> stops = loadOrderedRouteStops(routeId);
        List<Map<String, Object>> catalogStops = jdbc.queryForList("SELECT stop_id, stop_name, locality, district FROM public.bus_stops ORDER BY stop_name ASC LIMIT 800", Map.of());
        long rev = revisionService.currentRevision("bus_routes", routeId);

        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        rels.put("orderedStops", stops);
        rels.put("catalogStops", catalogStops);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_ROUTES_WITHOUT_STOPS,
            "Routes with zero ordered route stops",
            "WARNING",
            "bus_routes",
            routeId,
            routeId,
            str(route.get("public_route_number")) + " (" + str(route.get("direction")) + ")",
            "This route has 0 rows in public.bus_route_stops.",
            "Boarding and drop-off stage selection and intermediate stop search cannot resolve stops along this route.",
            "Build the ordered stop timeline starting from origin and ending at destination, preserving repeated circular visits if needed.",
            decision != null ? decision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            route,
            rels,
            null,
            null,
            null,
            null,
            decision,
            Map.of()
        );
    }

    private FindingDetailResponse buildUnmappedStopDetail(String stopId, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        Map<String, Object> stop = loadStop(stopId);
        List<Map<String, Object>> cities = loadStopCities(stopId);
        List<Map<String, Object>> routes = loadStopRoutes(stopId);
        List<Map<String, Object>> availableCities = jdbc.queryForList("SELECT city_id, city_name, district, state FROM public.bus_cities ORDER BY city_name ASC", Map.of());
        long rev = revisionService.currentRevision("bus_stops", stopId);

        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        rels.put("cities", cities);
        rels.put("routes", routes);
        rels.put("availableCities", availableCities);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_UNMAPPED_STOPS,
            "Stops without canonical city mappings",
            "INFO",
            "bus_stops",
            stopId,
            stopId,
            str(stop.get("stop_name")),
            "No row exists in public.bus_stop_cities for this stop.",
            "City-level origin and destination trip searches will miss buses serving this stop until linked to canonical cities.",
            "Verify the stop's locality, district, and coordinates, then link one or more legitimate canonical cities.",
            decision != null ? decision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            stop,
            rels,
            null,
            null,
            null,
            null,
            decision,
            Map.of()
        );
    }

    private FindingDetailResponse buildCrossDistrictDetail(String findingKey, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        StopCityPair pair = decodeStopCityKey(findingKey);
        Map<String, Object> stop = loadStop(pair.stopId());
        Map<String, Object> city = loadCity(pair.cityId());
        List<Map<String, Object>> mappingRows = jdbc.queryForList(
            "SELECT stop_id, city_id FROM public.bus_stop_cities WHERE stop_id = :s AND city_id = :c",
            Map.of("s", pair.stopId(), "c", pair.cityId())
        );
        if (mappingRows.isEmpty()) {
            throw new ResourceNotFoundException("Stop-city mapping '" + pair.stopId() + " -> " + pair.cityId() + "' not found.");
        }
        List<Map<String, Object>> routes = loadStopRoutes(pair.stopId());
        List<Map<String, Object>> availableCities = jdbc.queryForList("SELECT city_id, city_name, district, state FROM public.bus_cities ORDER BY city_name ASC", Map.of());
        long rev = revisionService.currentRevision("bus_stops", pair.stopId());

        Map<String, Object> primary = new LinkedHashMap<>();
        primary.put("stop", stop);
        primary.put("city", city);
        primary.put("stop_id", pair.stopId());
        primary.put("city_id", pair.cityId());

        ExceptionDecisionDto resolvedDecision = decision == null
            ? null
            : enrichEvidenceDrift(decision, AdminDataChecksService.CHK_CROSS_DISTRICT, findingKey, Map.of(
                "stopDistrict", str(stop.get("district")),
                "cityDistrict", str(city.get("district"))
            ));

        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        rels.put("routes", routes);
        rels.put("availableCities", availableCities);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_CROSS_DISTRICT,
            "Cross-district stop-to-city mappings",
            "WARNING",
            "bus_stop_cities",
            findingKey,
            pair.stopId() + " -> " + pair.cityId(),
            str(stop.get("stop_name")) + " -> " + str(city.get("city_name")),
            "Stop district '" + str(stop.get("district")) + "' differs from linked city district '" + str(city.get("district")) + "'.",
            "Erroneous cross-district links pollute city search results; legitimate Greater Kolkata transit hubs may intentionally span border districts.",
            "Compare stop locality and coordinates against the linked city, then Keep as Verified Exception with a reason, Change Linked City, or Unlink.",
            resolvedDecision != null ? resolvedDecision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            primary,
            rels,
            null,
            null,
            null,
            null,
            resolvedDecision,
            Map.of()
        );
    }

    private FindingDetailResponse buildDuplicateStopDetail(String findingKey, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        DuplicatePair pair = parseDuplicatePair(findingKey);
        StopSnapshotDto snapA = loadStopSnapshot(pair.stopA());
        StopSnapshotDto snapB = loadStopSnapshot(pair.stopB());
        double distanceMeters = haversineMeters(
            snapA.latitude() != null ? snapA.latitude().doubleValue() : null,
            snapA.longitude() != null ? snapA.longitude().doubleValue() : null,
            snapB.latitude() != null ? snapB.latitude().doubleValue() : null,
            snapB.longitude() != null ? snapB.longitude().doubleValue() : null
        );
        boolean sameName = safeTrim(snapA.stopName()).equalsIgnoreCase(safeTrim(snapB.stopName()));
        String reasonDesc = sameName && distanceMeters <= 110.0
            ? "Normalized stop name match AND GPS proximity (" + Math.round(distanceMeters) + " m <= 110 m)"
            : sameName
                ? "Normalized stop name match across records"
                : "GPS proximity within 110 m threshold (" + Math.round(distanceMeters * 10.0) / 10.0 + " m)";

        ExceptionDecisionDto resolvedDecision = decision == null
            ? null
            : enrichEvidenceDrift(decision, AdminDataChecksService.CHK_DUPLICATE_STOPS, findingKey, Map.of(
                "nameA", snapA.stopName(),
                "nameB", snapB.stopName()
            ));

        Map<String, Object> primary = new LinkedHashMap<>();
        primary.put("stopIdA", snapA.stopId());
        primary.put("stopIdB", snapB.stopId());
        primary.put("distanceMeters", distanceMeters);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_DUPLICATE_STOPS,
            "Probable duplicate stops",
            "WARNING",
            "bus_stops",
            findingKey,
            pair.stopA() + " <-> " + pair.stopB(),
            snapA.stopName() + " <-> " + snapB.stopName(),
            reasonDesc,
            "Duplicate stops fragment route itineraries, city mappings, and passenger pickup selection.",
            "Compare fields and dependencies side-by-side. Mark Distinct Stops with a reason, edit one record, or merge with Owner review.",
            resolvedDecision != null ? resolvedDecision.decisionStatus() : "OPEN",
            snapA.revision(),
            canMutate,
            isOwner,
            primary,
            Map.of(),
            snapA,
            snapB,
            distanceMeters,
            reasonDesc,
            resolvedDecision,
            Map.of()
        );
    }

    private FindingDetailResponse buildSequenceGapDetail(String routeId, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        Map<String, Object> route = loadRoute(routeId);
        List<Map<String, Object>> stops = loadOrderedRouteStops(routeId);
        long rev = revisionService.currentRevision("bus_routes", routeId);

        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        rels.put("orderedStops", stops);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_SEQUENCE_GAPS,
            "Route stop sequence gaps",
            "WARNING",
            "bus_routes",
            routeId,
            routeId,
            str(route.get("public_route_number")) + " (" + str(route.get("direction")) + ")",
            "Stop sequence numbers are non-contiguous, duplicated, or do not start at 1.",
            "Non-consecutive sequences can misorder boarding/drop-off eligibility and stop timeline previews.",
            "Review current vs proposed consecutive 1..N numbering and save the verified route stop sequence.",
            decision != null ? decision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            route,
            rels,
            null,
            null,
            null,
            null,
            decision,
            Map.of()
        );
    }

    private FindingDetailResponse buildCoordinateDetail(String stopId, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        Map<String, Object> stop = loadStop(stopId);
        List<Map<String, Object>> routes = loadStopRoutes(stopId);
        long rev = revisionService.currentRevision("bus_stops", stopId);

        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        rels.put("routes", routes);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_COORDINATES,
            "Invalid or missing GPS coordinates",
            "WARNING",
            "bus_stops",
            stopId,
            stopId,
            str(stop.get("stop_name")),
            "Coordinates are missing, outside West Bengal bounds (21.2–27.6 N, 85.5–90.0 E), or sitting on the un-geocoded (22.572600, 88.363900) placeholder centroid.",
            "Placeholder or out-of-bounds GPS coordinates cause false map pins and distort stop proximity matching.",
            "Enter verified GPS coordinates for the stop's locality and district, preserving exact decimal precision.",
            decision != null ? decision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            stop,
            rels,
            null,
            null,
            null,
            null,
            decision,
            Map.of("bounds", Map.of("minLat", WB_MIN_LAT, "maxLat", WB_MAX_LAT, "minLng", WB_MIN_LNG, "maxLng", WB_MAX_LNG))
        );
    }

    private FindingDetailResponse buildEndpointMismatchDetail(String routeId, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        Map<String, Object> route = loadRoute(routeId);
        List<Map<String, Object>> stops = loadOrderedRouteStops(routeId);
        List<Map<String, Object>> catalogStops = jdbc.queryForList("SELECT stop_id, stop_name, locality, district FROM public.bus_stops ORDER BY stop_name ASC LIMIT 800", Map.of());
        long rev = revisionService.currentRevision("bus_routes", routeId);

        Map<String, Object> firstStop = stops.isEmpty() ? null : stops.get(0);
        Map<String, Object> lastStop = stops.isEmpty() ? null : stops.get(stops.size() - 1);

        Map<String, Object> comparison = new LinkedHashMap<>();
        comparison.put("storedOriginStopId", route.get("origin_stop_id"));
        comparison.put("storedOriginStopName", route.get("origin_stop_name"));
        comparison.put("firstSequenceStopId", firstStop != null ? firstStop.get("stop_id") : null);
        comparison.put("firstSequenceStopName", firstStop != null ? firstStop.get("stop_name") : null);
        comparison.put("storedDestinationStopId", route.get("destination_stop_id"));
        comparison.put("storedDestinationStopName", route.get("destination_stop_name"));
        comparison.put("lastSequenceStopId", lastStop != null ? lastStop.get("stop_id") : null);
        comparison.put("lastSequenceStopName", lastStop != null ? lastStop.get("stop_name") : null);

        Map<String, List<Map<String, Object>>> rels = new LinkedHashMap<>();
        rels.put("orderedStops", stops);
        rels.put("catalogStops", catalogStops);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_ENDPOINT_MISMATCH,
            "Route endpoint mismatches",
            "WARNING",
            "bus_routes",
            routeId,
            routeId,
            str(route.get("public_route_number")) + " (" + str(route.get("direction")) + ")",
            "Stored route origin/destination stops do not match the first/last ordered stop in public.bus_route_stops.",
            "Route cards display inconsistent terminal names compared to the actual boarding/drop-off stop sequence.",
            "Either align route origin/destination metadata to match first/last ordered stops or edit the stop sequence itself.",
            decision != null ? decision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            route,
            rels,
            null,
            null,
            null,
            null,
            decision,
            Map.of("endpointComparison", comparison)
        );
    }

    private FindingDetailResponse buildCustomFieldDetail(String findingKey, ExceptionDecisionDto decision, boolean canMutate, boolean isOwner) {
        String[] parts = findingKey.split("::", 2);
        if (parts.length != 2) {
            throw new ResourceNotFoundException("Invalid custom field finding key: " + findingKey);
        }
        String entityType = parts[0];
        String entityId = parts[1];
        Map<String, Object> record = switch (entityType) {
            case "bus_services" -> loadService(entityId);
            case "bus_routes" -> loadRoute(entityId);
            case "bus_operators" -> loadOperator(entityId);
            case "bus_stops" -> loadStop(entityId);
            case "bus_cities" -> loadCity(entityId);
            default -> throw new ResourceNotFoundException("Unsupported custom field entity: " + entityType);
        };
        List<CustomFieldDefinitionDto> defs = customFieldService.listDefinitions(entityType).stream()
            .filter(CustomFieldDefinitionDto::active)
            .toList();
        Map<String, Object> values = customFieldService.loadCustomValues(entityType, entityId);
        long rev = revisionService.currentRevision(entityType, entityId);

        Map<String, Object> primary = new LinkedHashMap<>(record);
        primary.put("customFieldValues", values);

        return new FindingDetailResponse(
            AdminDataChecksService.CHK_CUSTOM_REQUIRED,
            "Required custom field coverage",
            "INFO",
            entityType,
            findingKey,
            entityId,
            entityType + " · " + entityId,
            "One or more active required custom field definitions have null or blank values on this record.",
            "Incomplete custom attributes affect downstream operational reporting and metadata governance.",
            "Complete the missing required custom field values cleanly without weakening required schema rules.",
            decision != null ? decision.decisionStatus() : "OPEN",
            rev,
            canMutate,
            isOwner,
            primary,
            Map.of(),
            null,
            null,
            null,
            null,
            decision,
            Map.of("entityType", entityType, "customFieldDefinitions", defs, "customFieldValues", values)
        );
    }

    private ExceptionDecisionDto loadDecision(String checkId, String findingKey) {
        var rows = jdbc.queryForList(
            """
            SELECT decision_status, reason, decided_by, decided_at
            FROM admin_ops.integrity_exceptions
            WHERE check_id = :cid AND finding_key = :fkey
            """,
            Map.of("cid", checkId, "fkey", findingKey)
        );
        if (rows.isEmpty()) {
            return null;
        }
        Map<String, Object> row = rows.get(0);
        Timestamp ts = row.get("decided_at") instanceof Timestamp t ? t : null;
        return new ExceptionDecisionDto(
            str(row.get("decision_status")),
            str(row.get("reason")),
            str(row.get("decided_by")),
            ts != null ? ts.toInstant() : null,
            false
        );
    }

    private ExceptionDecisionDto enrichEvidenceDrift(
        ExceptionDecisionDto decision,
        String checkId,
        String findingKey,
        Map<String, String> liveFields
    ) {
        var rows = jdbc.queryForList(
            "SELECT evidence_snapshot::text AS ev_json FROM admin_ops.integrity_exceptions WHERE check_id = :cid AND finding_key = :fkey",
            Map.of("cid", checkId, "fkey", findingKey)
        );
        if (rows.isEmpty() || rows.get(0).get("ev_json") == null) {
            return decision;
        }
        try {
            Map<String, Object> saved = objectMapper.readValue(
                String.valueOf(rows.get(0).get("ev_json")),
                new TypeReference<>() {}
            );
            boolean drifted = liveFields.entrySet().stream()
                .anyMatch(e -> !Objects.equals(str(saved.get(e.getKey())), e.getValue()));
            return new ExceptionDecisionDto(
                decision.decisionStatus(),
                decision.reason(),
                decision.decidedBy(),
                decision.decidedAt(),
                drifted
            );
        } catch (Exception ignored) {
            return decision;
        }
    }

    private StopSnapshotDto loadStopSnapshot(String stopId) {
        Map<String, Object> stop = loadStop(stopId);
        long rev = revisionService.currentRevision("bus_stops", stopId);
        long originCount = count("SELECT COUNT(*) FROM public.bus_routes WHERE origin_stop_id = :k", stopId);
        long destCount = count("SELECT COUNT(*) FROM public.bus_routes WHERE destination_stop_id = :k", stopId);
        long visitCount = count("SELECT COUNT(*) FROM public.bus_route_stops WHERE stop_id = :k", stopId);
        return new StopSnapshotDto(
            stopId,
            str(stop.get("stop_name")),
            str(stop.get("locality")),
            str(stop.get("district")),
            str(stop.get("state")),
            toBigDecimal(stop.get("latitude")),
            toBigDecimal(stop.get("longitude")),
            rev,
            originCount,
            destCount,
            visitCount,
            loadStopCities(stopId),
            loadStopRoutes(stopId)
        );
    }

    private Map<String, Object> loadRoute(String routeId) {
        var rows = jdbc.queryForList(
            """
            SELECT r.route_id, r.public_route_number, r.direction, r.service_category,
                   r.origin_stop_id, os.stop_name AS origin_stop_name,
                   r.destination_stop_id, ds.stop_name AS destination_stop_name,
                   r.via_summary, r.source_id, r.verification_status
            FROM public.bus_routes r
            LEFT JOIN public.bus_stops os ON os.stop_id = r.origin_stop_id
            LEFT JOIN public.bus_stops ds ON ds.stop_id = r.destination_stop_id
            WHERE r.route_id = :id
            """,
            Map.of("id", routeId)
        );
        if (rows.isEmpty()) throw new ResourceNotFoundException("Route '" + routeId + "' not found.");
        return rows.get(0);
    }

    private Map<String, Object> loadService(String routeId) {
        var rows = jdbc.queryForList(
            "SELECT * FROM public.bus_services WHERE route_id = :id",
            Map.of("id", routeId)
        );
        if (rows.isEmpty()) throw new ResourceNotFoundException("Bus service '" + routeId + "' not found.");
        return rows.get(0);
    }

    private Map<String, Object> loadOperator(String operatorId) {
        var rows = jdbc.queryForList("SELECT * FROM public.bus_operators WHERE operator_id = :id", Map.of("id", operatorId));
        if (rows.isEmpty()) throw new ResourceNotFoundException("Operator '" + operatorId + "' not found.");
        return rows.get(0);
    }

    private Map<String, Object> loadStop(String stopId) {
        var rows = jdbc.queryForList("SELECT * FROM public.bus_stops WHERE stop_id = :id", Map.of("id", stopId));
        if (rows.isEmpty()) throw new ResourceNotFoundException("Stop '" + stopId + "' not found.");
        return rows.get(0);
    }

    private Map<String, Object> loadCity(String cityId) {
        var rows = jdbc.queryForList("SELECT * FROM public.bus_cities WHERE city_id = :id", Map.of("id", cityId));
        if (rows.isEmpty()) throw new ResourceNotFoundException("City '" + cityId + "' not found.");
        return rows.get(0);
    }

    private List<Map<String, Object>> loadOrderedRouteStops(String routeId) {
        return jdbc.queryForList(
            """
            SELECT rs.id, rs.stop_sequence, rs.stop_id, rs.pickup_allowed, rs.dropoff_allowed,
                   s.stop_name, s.locality, s.district
            FROM public.bus_route_stops rs
            JOIN public.bus_stops s ON s.stop_id = rs.stop_id
            WHERE rs.route_id = :rid
            ORDER BY rs.stop_sequence ASC, rs.id ASC
            """,
            Map.of("rid", routeId)
        );
    }

    private List<Map<String, Object>> loadStopCities(String stopId) {
        return jdbc.queryForList(
            """
            SELECT c.city_id, c.city_name, c.district, c.state
            FROM public.bus_stop_cities sc
            JOIN public.bus_cities c ON c.city_id = sc.city_id
            WHERE sc.stop_id = :sid
            ORDER BY c.city_name ASC
            """,
            Map.of("sid", stopId)
        );
    }

    private List<Map<String, Object>> loadStopRoutes(String stopId) {
        return jdbc.queryForList(
            """
            SELECT DISTINCT r.route_id, r.public_route_number, r.direction, r.service_category
            FROM public.bus_route_stops rs
            JOIN public.bus_routes r ON r.route_id = rs.route_id
            WHERE rs.stop_id = :sid
               OR r.origin_stop_id = :sid
               OR r.destination_stop_id = :sid
            ORDER BY r.public_route_number ASC
            LIMIT 40
            """,
            Map.of("sid", stopId)
        );
    }

    private Long insertHistoryRow(
        String correlationId,
        String actorUsername,
        String checkId,
        String checkTitle,
        String entityType,
        String recordKey,
        String recordLabel,
        String actionType,
        Object beforeSnapshot,
        Object afterSnapshot,
        String reason,
        String outcome
    ) {
        return jdbc.queryForObject(
            """
            INSERT INTO admin_ops.integrity_resolution_history (
                correlation_id, actor_username, check_id, check_title, entity_type,
                record_key, record_label, action_type, before_snapshot, after_snapshot, reason, outcome
            )
            VALUES (
                :corr, :actor, :cid, :title, :etype,
                :rkey, :rlabel, :action, CAST(:before AS JSONB), CAST(:after AS JSONB), :reason, :outcome
            )
            RETURNING id
            """,
            new MapSqlParameterSource()
                .addValue("corr", correlationId)
                .addValue("actor", actorUsername)
                .addValue("cid", checkId)
                .addValue("title", checkTitle)
                .addValue("etype", entityType)
                .addValue("rkey", recordKey)
                .addValue("rlabel", recordLabel)
                .addValue("action", actionType)
                .addValue("before", writeJson(beforeSnapshot))
                .addValue("after", writeJson(afterSnapshot))
                .addValue("reason", reason)
                .addValue("outcome", outcome),
            Long.class
        );
    }

    private Map<String, Object> buildEvidenceMap(String checkId, String findingKey, FindingDetailResponse detail) {
        Map<String, Object> ev = new LinkedHashMap<>();
        ev.put("checkId", checkId);
        ev.put("findingKey", findingKey);
        if (detail.duplicateA() != null && detail.duplicateB() != null) {
            ev.put("nameA", detail.duplicateA().stopName());
            ev.put("nameB", detail.duplicateB().stopName());
            ev.put("latA", detail.duplicateA().latitude());
            ev.put("lngA", detail.duplicateA().longitude());
            ev.put("latB", detail.duplicateB().latitude());
            ev.put("lngB", detail.duplicateB().longitude());
        } else if (AdminDataChecksService.CHK_CROSS_DISTRICT.equals(checkId) && detail.primaryRecord() != null) {
            @SuppressWarnings("unchecked")
            Map<String, Object> stop = (Map<String, Object>) detail.primaryRecord().get("stop");
            @SuppressWarnings("unchecked")
            Map<String, Object> city = (Map<String, Object>) detail.primaryRecord().get("city");
            ev.put("stopDistrict", stop != null ? str(stop.get("district")) : "");
            ev.put("cityDistrict", city != null ? str(city.get("district")) : "");
            ev.put("stopLocality", stop != null ? str(stop.get("locality")) : "");
        } else {
            ev.put("primary", detail.primaryRecord());
        }
        return ev;
    }

    private DuplicatePair parseDuplicatePair(String findingKey) {
        String[] parts = findingKey.split("::", 2);
        if (parts.length != 2 || parts[0].isBlank() || parts[1].isBlank() || Objects.equals(parts[0], parts[1])) {
            throw new AdminValidationException("Invalid duplicate stop pair key.", Map.of("findingKey", "Expected '<stopA>::<stopB>'."));
        }
        return new DuplicatePair(parts[0].trim(), parts[1].trim());
    }

    private StopCityPair decodeStopCityKey(String compositeKey) {
        if (compositeKey != null && compositeKey.contains("::")) {
            String[] parts = compositeKey.split("::", 2);
            if (!parts[0].isBlank() && !parts[1].isBlank()) {
                return new StopCityPair(parts[0].trim(), parts[1].trim());
            }
        }
        try {
            byte[] decoded = Base64.getUrlDecoder().decode(compositeKey);
            String raw = new String(decoded, StandardCharsets.UTF_8);
            int idx = raw.indexOf("::");
            if (idx > 0 && idx < raw.length() - 2) {
                return new StopCityPair(raw.substring(0, idx), raw.substring(idx + 2));
            }
        } catch (IllegalArgumentException ignored) {
        }
        throw new ResourceNotFoundException("Invalid composite stop-city key.");
    }

    private long count(String sql, String key) {
        return count(sql, Map.of("k", key));
    }

    private long count(String sql, Map<String, Object> params) {
        Long val = jdbc.queryForObject(sql, params, Long.class);
        return val != null ? val : 0L;
    }

    private static double haversineMeters(Double lat1, Double lng1, Double lat2, Double lng2) {
        if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return -1.0;
        double r = 6371000.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2.0) * Math.sin(dLat / 2.0)
            + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
            * Math.sin(dLng / 2.0) * Math.sin(dLng / 2.0);
        return 2.0 * r * Math.asin(Math.min(1.0, Math.sqrt(a)));
    }

    private String writeJson(Object val) {
        try {
            return val == null ? null : objectMapper.writeValueAsString(val);
        } catch (Exception ex) {
            return "{}";
        }
    }

    private static BigDecimal toBigDecimal(Object val) {
        if (val == null) return null;
        if (val instanceof BigDecimal b) return b;
        return new BigDecimal(val.toString());
    }

    private static String safeTrim(String val) {
        return val == null ? "" : val.trim();
    }

    private static String nullable(String val) {
        String s = safeTrim(val);
        return s.isEmpty() ? null : s;
    }

    private static String resolveReason(ResolveFindingRequest req, String fallback) {
        String r = req != null ? safeTrim(req.reason()) : "";
        return r.isEmpty() ? fallback : r;
    }

    private static String str(Object val) {
        return val == null ? "" : val.toString();
    }

    private record DuplicatePair(String stopA, String stopB) {}
    private record StopCityPair(String stopId, String cityId) {}
}
