package com.smartbus.catalog.dto;

import com.smartbus.catalog.entity.BusRouteStop;

import java.math.BigDecimal;

public record BusRouteStopDetailDto(
    int stopSequence,
    String stopId,
    String stopName,
    String locality,
    String district,
    BigDecimal latitude,
    BigDecimal longitude,
    boolean pickupAllowed,
    boolean dropoffAllowed
) {
    public static BusRouteStopDetailDto fromEntity(BusRouteStop routeStop) {
        var stop = routeStop.getStop();
        return new BusRouteStopDetailDto(
            routeStop.getStopSequence(),
            stop.getStopId(),
            stop.getStopName(),
            stop.getLocality(),
            stop.getDistrict(),
            stop.getLatitude(),
            stop.getLongitude(),
            routeStop.isPickupAllowed(),
            routeStop.isDropoffAllowed()
        );
    }
}
