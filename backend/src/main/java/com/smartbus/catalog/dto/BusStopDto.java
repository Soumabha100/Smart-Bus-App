package com.smartbus.catalog.dto;

import com.smartbus.catalog.entity.BusStop;

import java.math.BigDecimal;

public record BusStopDto(
    String stopId,
    String stopName,
    String locality,
    String district,
    String state,
    BigDecimal latitude,
    BigDecimal longitude
) {
    public static BusStopDto fromEntity(BusStop stop) {
        return new BusStopDto(
            stop.getStopId(),
            stop.getStopName(),
            stop.getLocality(),
            stop.getDistrict(),
            stop.getState(),
            stop.getLatitude(),
            stop.getLongitude()
        );
    }
}
