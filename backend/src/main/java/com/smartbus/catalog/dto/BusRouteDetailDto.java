package com.smartbus.catalog.dto;

import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;

public record BusRouteDetailDto(
    String routeId,
    String publicRouteNumber,
    String direction,
    String directionLabel,
    String serviceCategory,
    String verificationStatus,
    String sourceId,
    String operatorId,
    String operatorName,
    String serviceType,
    String publishedBusName,
    String coachType,
    boolean isAc,
    String seatType,
    String calendarId,
    LocalTime firstDeparture,
    LocalTime lastDeparture,
    Integer frequencyMinMinutes,
    Integer typicalDurationMinutes,
    Integer minFareInr,
    String originStopId,
    String originStopName,
    String originLocality,
    String originDistrict,
    String destinationStopId,
    String destinationStopName,
    String destinationLocality,
    String destinationDistrict,
    String viaSummary,
    String stopCoverageStatus,
    int listedStopCount,
    List<RouteStopVisitDto> stops,
    List<String> dataQualityNotes,
    OppositeDirectionDto reverseDirection,
    BookingHandoffDto bookingHandoff
) {
    public record RouteStopVisitDto(
        int stopSequence,
        String stopId,
        String stopName,
        String locality,
        String district,
        BigDecimal latitude,
        BigDecimal longitude,
        boolean pickupAllowed,
        boolean dropoffAllowed,
        String role,
        String boardingLabel
    ) {
    }

    public record OppositeDirectionDto(
        String routeId,
        String publicRouteNumber,
        String direction,
        String directionLabel,
        int listedStopCount
    ) {
    }

    public record BookingHandoffDto(
        boolean supported,
        String fromCity,
        String toCity,
        String label,
        String note
    ) {
    }
}
