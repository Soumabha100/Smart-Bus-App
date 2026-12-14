package com.smartbus.admin.checks;

import com.smartbus.admin.catalog.AdminCatalogDtos.RouteStopInput;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class AdminIntegrityDtos {

    private AdminIntegrityDtos() {}

    public record CheckFindingItem(
        String key,
        String label,
        String detail
    ) {}

    public record IntegritySummaryDto(
        int totalChecks,
        long passedChecks,
        long needsReviewChecks,
        long notApplicableChecks
    ) {}

    public record DataCheckDto(
        String id,
        String category,
        String severity,
        String status,
        String title,
        String description,
        String targetResource,
        String entityLabel,
        String suggestedAction,
        long count,
        List<CheckFindingItem> samples
    ) {}

    public record DataChecksReportDto(
        Instant checkedAt,
        int totalChecks,
        long totalFindings,
        long warningChecks,
        IntegritySummaryDto summary,
        List<DataCheckDto> checks
    ) {}

    public record FindingRowDto(
        String findingKey,
        String recordId,
        String recordName,
        String entityType,
        String currentValue,
        String detectedIssue,
        String severity,
        String resolutionStatus,
        String targetResource,
        Map<String, Object> metadata
    ) {}

    public record PagedFindingsResponse(
        String checkId,
        String checkTitle,
        String targetResource,
        long totalElements,
        int page,
        int size,
        int totalPages,
        List<FindingRowDto> items
    ) {}

    public record StopSnapshotDto(
        String stopId,
        String stopName,
        String locality,
        String district,
        String state,
        BigDecimal latitude,
        BigDecimal longitude,
        long revision,
        long originRouteCount,
        long destinationRouteCount,
        long routeStopVisitCount,
        List<Map<String, Object>> cities,
        List<Map<String, Object>> routes
    ) {}

    public record ExceptionDecisionDto(
        String decisionStatus,
        String reason,
        String decidedBy,
        Instant decidedAt,
        boolean evidenceChanged
    ) {}

    public record FindingDetailResponse(
        String checkId,
        String checkTitle,
        String severity,
        String targetResource,
        String findingKey,
        String recordId,
        String recordName,
        String detectedIssue,
        String applicationImpact,
        String recommendedAction,
        String resolutionStatus,
        long revision,
        boolean canMutate,
        boolean isOwner,
        Map<String, Object> primaryRecord,
        Map<String, List<Map<String, Object>>> relationships,
        StopSnapshotDto duplicateA,
        StopSnapshotDto duplicateB,
        Double distanceMeters,
        String duplicateReason,
        ExceptionDecisionDto exceptionDecision,
        Map<String, Object> extra
    ) {}

    public record ResolutionDecisionRequest(
        String decisionStatus,
        String reason
    ) {}

    public record ResolveFindingRequest(
        String actionType,
        Long expectedRevision,
        Long secondaryRevision,
        String reason,
        // Single-value or targeted fields depending on check
        String cityId,
        String newCityId,
        BigDecimal latitude,
        BigDecimal longitude,
        String originStopId,
        String destinationStopId,
        List<RouteStopInput> routeStops,
        // Stop edit / merge fields
        String targetStopId,
        String survivingStopId,
        String retiredStopId,
        String stopName,
        String locality,
        String district,
        String state,
        // Service link fields (for routes-without-service)
        String operatorId,
        String publishedBusName,
        String coachType,
        Boolean isAc,
        String seatType,
        String calendarId,
        String firstDeparture,
        String lastDeparture,
        Integer frequencyMinMinutes,
        Integer typicalDurationMinutes,
        Integer minFareInr,
        String sourceId,
        String verificationStatus,
        // Custom field values
        Map<String, Object> customFields
    ) {}

    public record ResolutionOutcomeResponse(
        String checkId,
        String findingKey,
        String actionType,
        boolean saved,
        String verificationStatus,
        String outcomeLabel,
        long updatedCheckCount,
        String message,
        Long historyId
    ) {}

    public record ResolutionHistoryItemDto(
        long id,
        String correlationId,
        String actorUsername,
        String checkId,
        String checkTitle,
        String entityType,
        String recordKey,
        String recordLabel,
        String actionType,
        String reason,
        String outcome,
        String createdAt
    ) {}

    public record PagedResolutionHistoryResponse(
        long totalElements,
        int page,
        int size,
        int totalPages,
        List<ResolutionHistoryItemDto> items
    ) {}
}
