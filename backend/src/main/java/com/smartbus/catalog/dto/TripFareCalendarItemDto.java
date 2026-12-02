package com.smartbus.catalog.dto;

public record TripFareCalendarItemDto(
    String dateIso,
    Integer lowestFareInr,
    int busCount
) {
}
