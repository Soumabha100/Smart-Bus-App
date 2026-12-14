package com.smartbus.admin.catalog;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

public final class AdminCatalogDtos {

    private AdminCatalogDtos() {}

    public record OverviewCountsDto(
        long operators,
        long stops,
        long cities,
        long stopCityMappings,
        long routes,
        long services,
        long routeStops,
        long directoryOnlyRoutes,
        long routesWithoutStops,
        long unmappedStops
    ) {}

    public record OverviewResponse(
        String dbTargetLabel,
        String dbTargetMode,
        OverviewCountsDto counts,
        List<RecentActivityItem> recentChanges
    ) {}

    public record RecentActivityItem(
        long id,
        String actorUsername,
        String resourceType,
        String resourceKey,
        String action,
        String outcome,
        String createdAt
    ) {}

    public record PagedResourceResponse(
        String resource,
        List<Map<String, Object>> items,
        int page,
        int size,
        long totalElements,
        int totalPages
    ) {}

    public record ResourceRecordResponse(
        String resource,
        String key,
        long revision,
        Map<String, Object> data,
        Map<String, Object> customValues,
        Map<String, List<Map<String, Object>>> relationships
    ) {}

    public record DeleteImpactItem(String table, long count, String effect, String description) {}

    public record DeleteImpactResponse(
        String resource,
        String key,
        String displayName,
        boolean eligibleForDelete,
        String blockReason,
        long revision,
        List<DeleteImpactItem> impacts
    ) {}

    public record RouteStopInput(
        int stopSequence,
        String stopId,
        boolean pickupAllowed,
        boolean dropoffAllowed
    ) {}

    public record InlineOperatorDraft(
        String operatorId,
        String operatorName,
        String serviceType
    ) {}

    public record InlineRouteDraft(
        String routeId,
        String publicRouteNumber,
        String direction,
        String serviceCategory,
        String originStopId,
        String destinationStopId,
        String viaSummary,
        String verificationStatus
    ) {}

    public record InlineStopDraft(
        String stopId,
        String stopName,
        String locality,
        String district,
        String state,
        BigDecimal latitude,
        BigDecimal longitude,
        List<String> cityIds
    ) {}

    public record ComposeServiceRequest(
        Long expectedServiceRevision,
        Long expectedRouteRevision,
        boolean createNewOperator,
        InlineOperatorDraft newOperator,
        String existingOperatorId,
        boolean createNewRoute,
        boolean copySharedRoute,
        String existingRouteId,
        InlineRouteDraft routeDraft,
        List<InlineStopDraft> inlineNewStops,
        boolean replaceRouteStops,
        List<RouteStopInput> routeStops,
        String publishedBusName,
        String coachType,
        boolean isAc,
        String seatType,
        String calendarId,
        String firstDeparture,
        String lastDeparture,
        int frequencyMinMinutes,
        int typicalDurationMinutes,
        int minFareInr,
        String sourceId,
        String verificationStatus,
        Map<String, Object> customFields
    ) {}

    public record ComposeServiceResult(
        String routeId,
        String operatorId,
        long serviceRevision,
        long routeRevision,
        int stopCount,
        String message
    ) {}

    public record DuplicateCheckCandidate(
        int rowIndex,
        String busName,
        String direction,
        String publicRouteNumber
    ) {}

    public record DuplicateCheckRequest(
        List<DuplicateCheckCandidate> candidates
    ) {}

    public record DuplicateCheckMatch(
        int rowIndex,
        boolean matched,
        String matchType,
        String existingRouteId,
        String existingBusName,
        String existingPublicRouteNumber,
        String existingDirection,
        String existingOperatorId,
        String existingOperatorName,
        String existingCoachType,
        Integer existingMinFareInr,
        String existingFirstDeparture,
        String existingLastDeparture,
        Integer existingFrequencyMinMinutes,
        Integer existingTypicalDurationMinutes,
        Long existingServiceRevision,
        Long existingRouteRevision,
        List<String> existingStopNames
    ) {}

    public record ReplaceRouteStopsRequest(
        Long expectedRouteRevision,
        List<RouteStopInput> stops
    ) {}

    public record ColumnMetadataDto(
        String columnName,
        String dataType,
        boolean nullable,
        String defaultValue,
        boolean primaryKey,
        boolean editable,
        String foreignTable,
        String foreignColumn
    ) {}

    public record TableRelationshipDto(
        String constraintName,
        String fromTable,
        String fromColumn,
        String toTable,
        String toColumn,
        String onDeleteAction,
        String direction
    ) {}

    public record ResourceMetadataDto(
        String resource,
        String tableName,
        String displayName,
        boolean compositeKey,
        long rowCount,
        List<ColumnMetadataDto> columns,
        List<TableRelationshipDto> relationships
    ) {}
}
