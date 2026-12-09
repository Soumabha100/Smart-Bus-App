package com.smartbus.ai.dto;

public record BusRecommendationDto(
    String routeId,
    String routeNumber,
    String busName,
    String operatorName,
    String serviceType,
    String departure,
    String arrival,
    String lastDeparture,
    String boardingPoint,
    String droppingPoint,
    Integer fareInr,
    String duration,
    String frequency,
    String coachType,
    boolean isAc,
    String seatType,
    String viaSummary,
    String verificationStatus,
    boolean bookableOnline,
    String source,
    String lastUpdated
) {
}
