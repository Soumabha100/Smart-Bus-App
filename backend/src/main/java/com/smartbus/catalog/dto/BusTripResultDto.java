package com.smartbus.catalog.dto;

import java.time.LocalTime;

public record BusTripResultDto(
    String routeId,
    String publicRouteNumber,
    String direction,
    String serviceCategory,
    String operatorId,
    String operatorName,
    String serviceType,
    String publishedBusName,
    String coachType,
    boolean isAc,
    String seatType,
    String originStopId,
    String originStopName,
    String originLocality,
    String originDistrict,
    String destinationStopId,
    String destinationStopName,
    String destinationLocality,
    String destinationDistrict,
    String viaSummary,
    LocalTime firstDeparture,
    LocalTime arrivalTime,
    int arrivalDayOffset,
    int typicalDurationMinutes,
    int frequencyMinMinutes,
    int minFareInr,
    int fareInr,
    int seatsLeft,
    String verificationStatus,
    boolean matchedViaSegment
) {
}
