package com.smartbus.catalog.dto;

import java.util.List;

public record CatalogSuggestionsResponse(
    List<RouteSuggestionItem> routes,
    List<StopSuggestionItem> stops,
    List<CitySuggestionItem> cities,
    List<DistrictSuggestionItem> districts
) {
    public record RouteSuggestionItem(
        String routeId,
        String publicRouteNumber,
        String direction,
        String directionLabel,
        String operatorName,
        String originStopName,
        String destinationStopName,
        boolean exactMatch
    ) {
    }

    public record StopSuggestionItem(
        String stopId,
        String stopName,
        String locality,
        String district
    ) {
    }

    public record CitySuggestionItem(
        String cityId,
        String cityName,
        String district,
        long stopCount
    ) {
    }

    public record DistrictSuggestionItem(
        String district,
        long stopCount
    ) {
    }
}
