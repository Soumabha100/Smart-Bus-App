package com.smartbus.catalog.controller;

import com.smartbus.catalog.dto.BusOperatorDto;
import com.smartbus.catalog.dto.BusRouteDetailDto;
import com.smartbus.catalog.dto.BusRouteStopDetailDto;
import com.smartbus.catalog.dto.BusRouteSummaryDto;
import com.smartbus.catalog.dto.BusStopDto;
import com.smartbus.catalog.dto.CatalogStatsResponse;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse;
import com.smartbus.catalog.dto.LocationOptionDto;
import com.smartbus.catalog.dto.PagedBusRoutesResponse;
import com.smartbus.catalog.dto.TripFareCalendarItemDto;
import com.smartbus.catalog.dto.TripSearchResponse;
import com.smartbus.catalog.service.BusCatalogService;
import com.smartbus.catalog.service.TripSearchService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/catalog")
public class BusCatalogController {

    private final BusCatalogService catalogService;
    private final TripSearchService tripSearchService;

    public BusCatalogController(
        BusCatalogService catalogService,
        TripSearchService tripSearchService
    ) {
        this.catalogService = catalogService;
        this.tripSearchService = tripSearchService;
    }

    @GetMapping("/trips/search")
    public ResponseEntity<TripSearchResponse> searchTrips(
        @RequestParam String from,
        @RequestParam String to,
        @RequestParam(required = false) String date
    ) {
        return ResponseEntity.ok(tripSearchService.searchTrips(from, to, date));
    }

    @GetMapping("/trips/fare-calendar")
    public ResponseEntity<List<TripFareCalendarItemDto>> getTripFareCalendar(
        @RequestParam String from,
        @RequestParam String to,
        @RequestParam(required = false) String startDate,
        @RequestParam(defaultValue = "6") int days
    ) {
        return ResponseEntity.ok(tripSearchService.getFareCalendar(from, to, startDate, days));
    }

    @GetMapping("/stats")
    public ResponseEntity<CatalogStatsResponse> getStats() {
        return ResponseEntity.ok(catalogService.getStats());
    }

    @GetMapping("/operators")
    public ResponseEntity<List<BusOperatorDto>> listOperators() {
        return ResponseEntity.ok(catalogService.listOperators());
    }

    @GetMapping("/suggestions")
    public ResponseEntity<CatalogSuggestionsResponse> getSuggestions(
        @RequestParam(required = false) String q
    ) {
        return ResponseEntity.ok(catalogService.getSuggestions(q));
    }

    @GetMapping("/locations")
    public ResponseEntity<List<LocationOptionDto>> listSearchLocations() {
        return ResponseEntity.ok(catalogService.listSearchLocations());
    }

    @GetMapping("/stops")
    public ResponseEntity<List<BusStopDto>> listStops(
        @RequestParam(required = false) String district,
        @RequestParam(required = false) String q
    ) {
        return ResponseEntity.ok(catalogService.listStops(district, q));
    }

    @GetMapping("/routes")
    public ResponseEntity<List<BusRouteSummaryDto>> searchRoutes(
        @RequestParam(required = false) String q,
        @RequestParam(required = false) String serviceType,
        @RequestParam(required = false) Boolean isAc
    ) {
        return ResponseEntity.ok(catalogService.searchRoutes(q, serviceType, isAc));
    }

    @GetMapping("/routes/paged")
    public ResponseEntity<PagedBusRoutesResponse> getPagedRoutes(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "6") int size,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) String stopId,
        @RequestParam(required = false) String cityId,
        @RequestParam(required = false) String district,
        @RequestParam(required = false) String operatorId,
        @RequestParam(required = false) String serviceType,
        @RequestParam(required = false) String tier,
        @RequestParam(required = false) Boolean isAc,
        @RequestParam(required = false) List<String> routeIds
    ) {
        return ResponseEntity.ok(catalogService.getPagedRoutes(
            page,
            size,
            q,
            stopId,
            cityId,
            district,
            operatorId,
            serviceType,
            tier,
            isAc,
            routeIds
        ));
    }

    @GetMapping("/routes/{routeId}")
    public ResponseEntity<BusRouteDetailDto> getRouteDetail(
        @PathVariable String routeId,
        @RequestParam(defaultValue = "false") boolean reverse
    ) {
        if (reverse) {
            return ResponseEntity.ok(catalogService.getRouteDetail(routeId, true));
        }
        return ResponseEntity.ok(catalogService.getRouteDetail(routeId));
    }

    @GetMapping("/routes/{routeId}/stops")
    public ResponseEntity<List<BusRouteStopDetailDto>> getRouteStops(@PathVariable String routeId) {
        return ResponseEntity.ok(catalogService.getRouteStops(routeId));
    }
}
