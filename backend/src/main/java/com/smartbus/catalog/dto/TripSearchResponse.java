package com.smartbus.catalog.dto;

import java.util.List;

public record TripSearchResponse(
    String origin,
    String destination,
    String date,
    int minPriceInr,
    int maxPriceInr,
    int totalBuses,
    List<BusTripResultDto> buses
) {
}
