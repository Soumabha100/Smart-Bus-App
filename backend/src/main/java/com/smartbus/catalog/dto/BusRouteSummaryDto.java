package com.smartbus.catalog.dto;

import com.smartbus.catalog.entity.BusService;

import java.time.LocalTime;
import java.util.List;

public record BusRouteSummaryDto(
    String routeId,
    String publicRouteNumber,
    String direction,
    String directionLabel,
    String serviceCategory,
    String operatorId,
    String operatorName,
    String serviceType,
    String publishedBusName,
    String originStopId,
    String originStopName,
    String originDistrict,
    String destinationStopId,
    String destinationStopName,
    String destinationDistrict,
    String viaSummary,
    String coachType,
    boolean isAc,
    String seatType,
    String calendarId,
    LocalTime firstDeparture,
    LocalTime lastDeparture,
    Integer frequencyMinMinutes,
    Integer typicalDurationMinutes,
    Integer minFareInr,
    String verificationStatus,
    int listedStopCount,
    List<String> previewStops,
    String matchReason,
    String matchSource,
    String matchedStopId,
    String matchedStopName,
    String matchedStopRole,
    String matchedStopBoardingLabel
) {
    public static BusRouteSummaryDto fromEntity(BusService service) {
        var route = service.getRoute();
        var op = service.getOperator();
        var origin = route.getOriginStop();
        var destination = route.getDestinationStop();
        return new BusRouteSummaryDto(
            service.getRouteId(),
            route.getPublicRouteNumber(),
            route.getDirection(),
            "Towards " + destination.getStopName(),
            route.getServiceCategory(),
            op.getOperatorId(),
            op.getOperatorName(),
            op.getServiceType(),
            service.getPublishedBusName(),
            origin.getStopId(),
            origin.getStopName(),
            origin.getDistrict(),
            destination.getStopId(),
            destination.getStopName(),
            destination.getDistrict(),
            route.getViaSummary(),
            service.getCoachType(),
            service.isAc(),
            service.getSeatType(),
            service.getCalendarId(),
            service.getFirstDeparture(),
            service.getLastDeparture(),
            service.getFrequencyMinMinutes(),
            service.getTypicalDurationMinutes(),
            service.getMinFareInr(),
            service.getVerificationStatus(),
            0,
            List.of(),
            null,
            null,
            null,
            null,
            null,
            null
        );
    }
}
