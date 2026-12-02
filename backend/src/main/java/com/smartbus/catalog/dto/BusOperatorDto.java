package com.smartbus.catalog.dto;

public record BusOperatorDto(
    String operatorId,
    String operatorName,
    String serviceType,
    long routeCount
) {
}
