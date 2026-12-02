package com.smartbus.catalog.dto;

public record CatalogStatsResponse(
    long operators,
    long stops,
    long routes,
    long services,
    long routeStops
) {}
