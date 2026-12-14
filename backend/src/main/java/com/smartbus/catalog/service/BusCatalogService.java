package com.smartbus.catalog.service;

import com.smartbus.catalog.dto.BusOperatorDto;
import com.smartbus.catalog.dto.BusRouteDetailDto;
import com.smartbus.catalog.dto.BusRouteDetailDto.OppositeDirectionDto;
import com.smartbus.catalog.dto.BusRouteDetailDto.RouteStopVisitDto;
import com.smartbus.catalog.dto.BusRouteStopDetailDto;
import com.smartbus.catalog.dto.BusRouteSummaryDto;
import com.smartbus.catalog.dto.BusStopDto;
import com.smartbus.catalog.dto.CatalogStatsResponse;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse;
import com.smartbus.catalog.dto.LocationOptionDto;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.CitySuggestionItem;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.DistrictSuggestionItem;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.RouteSuggestionItem;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.StopSuggestionItem;
import com.smartbus.catalog.dto.PagedBusRoutesResponse;
import com.smartbus.catalog.entity.BusCity;
import com.smartbus.catalog.entity.BusRoute;
import com.smartbus.catalog.entity.BusRouteStop;
import com.smartbus.catalog.entity.BusStop;
import com.smartbus.catalog.repository.BusCityRepository;
import com.smartbus.catalog.repository.BusOperatorRepository;
import com.smartbus.catalog.repository.BusRouteRepository;
import com.smartbus.catalog.repository.BusRouteStopRepository;
import com.smartbus.catalog.repository.BusServiceRepository;
import com.smartbus.catalog.repository.BusStopRepository;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class BusCatalogService {

    private static final int DEFAULT_PAGE_SIZE = 6;
    private static final int MAX_PAGE_SIZE = 24;

    private final BusOperatorRepository operatorRepository;
    private final BusStopRepository stopRepository;
    private final BusCityRepository cityRepository;
    private final BusRouteRepository routeRepository;
    private final BusServiceRepository serviceRepository;
    private final BusRouteStopRepository routeStopRepository;
    private final RouteExplorerMapper mapper;

    public BusCatalogService(
        BusOperatorRepository operatorRepository,
        BusStopRepository stopRepository,
        BusCityRepository cityRepository,
        BusRouteRepository routeRepository,
        BusServiceRepository serviceRepository,
        BusRouteStopRepository routeStopRepository,
        RouteExplorerMapper mapper
    ) {
        this.operatorRepository = operatorRepository;
        this.stopRepository = stopRepository;
        this.cityRepository = cityRepository;
        this.routeRepository = routeRepository;
        this.serviceRepository = serviceRepository;
        this.routeStopRepository = routeStopRepository;
        this.mapper = mapper;
    }

    public CatalogStatsResponse getStats() {
        return new CatalogStatsResponse(
            operatorRepository.count(),
            stopRepository.count(),
            routeRepository.count(),
            serviceRepository.count(),
            routeStopRepository.count()
        );
    }

    public List<BusOperatorDto> listOperators() {
        return operatorRepository.findAllWithRouteCounts().stream()
            .map(row -> new BusOperatorDto(
                (String) row[0],
                (String) row[1],
                (String) row[2],
                ((Number) row[3]).longValue()
            ))
            .toList();
    }

    public CatalogSuggestionsResponse getSuggestions(String query) {
        String normQ = normalizeFilter(query);
        if (normQ.isEmpty()) {
            return new CatalogSuggestionsResponse(List.of(), List.of(), List.of(), List.of());
        }

        List<RouteSuggestionItem> routes = routeRepository
            .findTopRouteSuggestions(normQ, PageRequest.of(0, 8))
            .stream()
            .map(r -> new RouteSuggestionItem(
                r.getRouteId(),
                r.getPublicRouteNumber(),
                r.getDirection(),
                mapper.resolveDirectionLabel(r.getDestinationStop()),
                r.getService() != null ? r.getService().getOperator().getOperatorName() : "Directory Service",
                r.getOriginStop().getStopName(),
                r.getDestinationStop().getStopName(),
                r.getPublicRouteNumber().equalsIgnoreCase(normQ)
            ))
            .toList();

        List<StopSuggestionItem> stops = stopRepository
            .findStopSuggestions(normQ, PageRequest.of(0, 8))
            .stream()
            .map(s -> new StopSuggestionItem(
                s.getStopId(),
                s.getStopName(),
                s.getLocality(),
                s.getDistrict()
            ))
            .toList();

        Map<String, Long> cityCounts = cityRepository.countStopsByCity().stream()
            .collect(Collectors.toMap(row -> (String) row[0], row -> ((Number) row[1]).longValue()));

        List<CitySuggestionItem> cities = cityRepository.searchCities(normQ).stream()
            .limit(6)
            .map(c -> new CitySuggestionItem(
                c.getCityId(),
                c.getCityName(),
                c.getDistrict(),
                cityCounts.getOrDefault(c.getCityId(), 0L)
            ))
            .toList();

        List<DistrictSuggestionItem> districts = stopRepository
            .findDistrictSuggestions(normQ, PageRequest.of(0, 5))
            .stream()
            .map(row -> new DistrictSuggestionItem((String) row[0], ((Number) row[1]).longValue()))
            .toList();

        return new CatalogSuggestionsResponse(routes, stops, cities, districts);
    }

    public List<BusStopDto> listStops(String district, String query) {
        return stopRepository.searchStops(normalizeFilter(district), normalizeFilter(query))
            .stream()
            .map(BusStopDto::fromEntity)
            .toList();
    }

    public List<LocationOptionDto> listSearchLocations() {
        List<BusStop> allStops = stopRepository.searchStops("", "");
        Map<String, BusStop> stopsById = allStops.stream()
            .collect(Collectors.toMap(BusStop::getStopId, s -> s));

        Map<String, List<String>> stopIdsByCity = new HashMap<>();
        for (Object[] row : cityRepository.findAllCityStopMappings()) {
            stopIdsByCity
                .computeIfAbsent((String) row[0], k -> new ArrayList<>())
                .add((String) row[1]);
        }

        List<LocationOptionDto> options = new ArrayList<>();
        for (BusCity city : cityRepository.searchCities("")) {
            List<String> mappedIds = stopIdsByCity.getOrDefault(city.getCityId(), List.of());
            String terminalSample = mappedIds.stream()
                .map(stopsById::get)
                .filter(java.util.Objects::nonNull)
                .map(BusStop::getStopName)
                .distinct()
                .limit(3)
                .collect(Collectors.joining(" / "));
            options.add(new LocationOptionDto(
                city.getCityId(),
                "CITY",
                city.getCityName(),
                terminalSample.isEmpty() ? city.getDistrict() : terminalSample,
                city.getDistrict()
            ));
        }

        for (BusStop stop : allStops) {
            options.add(new LocationOptionDto(
                stop.getStopId(),
                "STOP",
                stop.getStopName(),
                stop.getLocality() + ", " + stop.getDistrict(),
                stop.getDistrict()
            ));
        }
        return options;
    }

    public List<BusRouteSummaryDto> searchRoutes(String query, String serviceType, Boolean isAc) {
        return serviceRepository.searchServices(
                normalizeFilter(query),
                normalizeFilter(serviceType),
                isAc != null,
                Boolean.TRUE.equals(isAc)
            )
            .stream()
            .map(BusRouteSummaryDto::fromEntity)
            .toList();
    }

    public PagedBusRoutesResponse getPagedRoutes(
        int page,
        int size,
        String query,
        String stopId,
        String cityId,
        String district,
        String operatorId,
        String serviceType,
        String tier,
        Boolean isAc,
        List<String> routeIds
    ) {
        int safePage = Math.max(0, page);
        int safeSize = (size <= 0) ? DEFAULT_PAGE_SIZE : Math.min(size, MAX_PAGE_SIZE);

        String normQuery = normalizeFilter(query);
        String cleanStopId = normalizeExactId(stopId);
        String cleanCityId = normalizeExactId(cityId);
        String normDistrict = normalizeFilter(district);
        String normOperatorId = normalizeFilter(operatorId);
        List<String> cleanRouteIds = (routeIds == null)
            ? List.of()
            : routeIds.stream().map(String::trim).filter(s -> !s.isEmpty()).toList();
        boolean filterByRouteIds = !cleanRouteIds.isEmpty();

        var resultPage = routeRepository.findExplorerPagedRoutes(
            normQuery,
            cleanStopId,
            cleanCityId,
            normDistrict,
            normOperatorId,
            normalizeFilter(serviceType),
            normalizeFilter(tier),
            isAc != null,
            Boolean.TRUE.equals(isAc),
            filterByRouteIds,
            filterByRouteIds ? cleanRouteIds : List.of("__NO_FILTER__"),
            PageRequest.of(safePage, safeSize)
        );

        List<BusRoute> pageRoutes = resultPage.getContent();
        Map<String, List<BusRouteStop>> stopsByRoute = new HashMap<>();
        if (!pageRoutes.isEmpty()) {
            List<String> pageRouteIds = pageRoutes.stream().map(BusRoute::getRouteId).toList();
            for (BusRouteStop visit : routeStopRepository.findDetailedByRouteIds(pageRouteIds)) {
                stopsByRoute
                    .computeIfAbsent(visit.getRoute().getRouteId(), k -> new ArrayList<>())
                    .add(visit);
            }
        }

        BusStop selectedStop = cleanStopId.isEmpty() ? null : stopRepository.findById(cleanStopId).orElse(null);
        BusCity selectedCity = cleanCityId.isEmpty() ? null : cityRepository.findById(cleanCityId).orElse(null);
        Set<String> cityStopIds = cleanCityId.isEmpty()
            ? Set.of()
            : new HashSet<>(cityRepository.findMappedStopIds(cleanCityId));

        List<BusRouteSummaryDto> items = pageRoutes.stream()
            .map(route -> mapper.toSummaryDto(
                route,
                stopsByRoute.getOrDefault(route.getRouteId(), List.of()),
                normQuery,
                selectedStop,
                selectedCity,
                cityStopIds,
                normDistrict
            ))
            .toList();

        return new PagedBusRoutesResponse(
            items,
            resultPage.getNumber(),
            resultPage.getSize(),
            resultPage.getTotalElements(),
            resultPage.getTotalPages(),
            resultPage.hasNext(),
            resultPage.hasPrevious()
        );
    }

    public BusRouteDetailDto getRouteDetail(String routeId) {
        return getRouteDetail(routeId, false);
    }

    public BusRouteDetailDto getRouteDetail(String routeId, boolean reverse) {
        BusRoute route = routeRepository.findDetailedById(routeId)
            .orElseThrow(() -> new ResourceNotFoundException("Route not found: " + routeId));

        boolean isReverseCircular = reverse && "CIRCULAR".equalsIgnoreCase(route.getDirection());
        List<BusRouteStop> rawVisits = new ArrayList<>(routeStopRepository.findDetailedByRouteId(routeId));
        var origin = isReverseCircular ? route.getDestinationStop() : route.getOriginStop();
        var dest = isReverseCircular ? route.getOriginStop() : route.getDestinationStop();

        List<RouteStopVisitDto> visits;
        if (isReverseCircular) {
            java.util.Collections.reverse(rawVisits);
            List<RouteStopVisitDto> reversed = new ArrayList<>(rawVisits.size());
            for (int i = 0; i < rawVisits.size(); i++) {
                BusRouteStop v = rawVisits.get(i);
                BusStop stop = v.getStop();
                boolean isOrigin = stop.getStopId().equals(origin.getStopId());
                boolean isTerminus = stop.getStopId().equals(dest.getStopId());
                // Mirror boarding/drop-off rules cleanly for the return direction of a bidirectional route
                boolean pickupAllowed = v.isDropoffAllowed();
                boolean dropoffAllowed = v.isPickupAllowed();
                reversed.add(new RouteStopVisitDto(
                    i + 1,
                    stop.getStopId(),
                    stop.getStopName(),
                    stop.getLocality(),
                    stop.getDistrict(),
                    stop.getLatitude(),
                    stop.getLongitude(),
                    pickupAllowed,
                    dropoffAllowed,
                    mapper.formatRole(isOrigin, isTerminus),
                    mapper.formatBoardingLabel(pickupAllowed, dropoffAllowed)
                ));
            }
            visits = reversed;
        } else {
            visits = rawVisits.stream()
                .map(v -> mapper.toVisitDto(v, route))
                .toList();
        }

        List<String> notes = new ArrayList<>();
        String coverageStatus = visits.size() >= 2 ? "RECORDED" : "PARTIAL";
        if (visits.isEmpty()) {
            coverageStatus = "PARTIAL";
            notes.add("Intermediate stops and boarding permissions are not itemized in route stop records yet; endpoints and descriptive via corridor are shown.");
        } else {
            boolean hasOrigin = visits.stream().anyMatch(v -> v.stopId().equals(origin.getStopId()));
            boolean hasDest = visits.stream().anyMatch(v -> v.stopId().equals(dest.getStopId()));
            if (!hasOrigin || !hasDest) {
                coverageStatus = "PARTIAL";
                notes.add("Some terminal entries are incomplete in the itemized stop sequence.");
            }
        }

        OppositeDirectionDto opposite = findVerifiedOppositeDirection(route);
        Set<String> originCities = new HashSet<>(cityRepository.findCityIdsByStopId(origin.getStopId()));
        Set<String> destCities = new HashSet<>(cityRepository.findCityIdsByStopId(dest.getStopId()));
        var bookingHandoff = mapper.resolveBookingHandoff(route, originCities, destCities);

        var service = route.getService();
        var op = service != null ? service.getOperator() : null;
        String effectiveVia = route.getViaSummary();
        if (isReverseCircular && effectiveVia != null && !effectiveVia.isBlank()) {
            String[] parts = effectiveVia.split("\\s+-\\s+");
            if (parts.length > 1) {
                List<String> list = new ArrayList<>(List.of(parts));
                java.util.Collections.reverse(list);
                effectiveVia = String.join(" - ", list);
            }
        }

        return new BusRouteDetailDto(
            route.getRouteId(),
            route.getPublicRouteNumber(),
            route.getDirection(),
            "CIRCULAR".equalsIgnoreCase(route.getDirection())
                ? "Both ways (Circular)"
                : mapper.resolveDirectionLabel(dest),
            route.getServiceCategory(),
            service != null ? service.getVerificationStatus() : route.getVerificationStatus(),
            route.getSourceId(),
            op != null ? op.getOperatorId() : null,
            op != null ? op.getOperatorName() : "Directory Service",
            op != null ? op.getServiceType() : "Unknown",
            service != null ? service.getPublishedBusName() : route.getPublicRouteNumber(),
            service != null ? service.getCoachType() : route.getServiceCategory(),
            service != null && service.isAc(),
            service != null ? service.getSeatType() : "Unknown",
            service != null ? service.getCalendarId() : null,
            service != null ? service.getFirstDeparture() : null,
            service != null ? service.getLastDeparture() : null,
            service != null ? service.getFrequencyMinMinutes() : null,
            service != null ? service.getTypicalDurationMinutes() : null,
            service != null ? service.getMinFareInr() : null,
            origin.getStopId(),
            origin.getStopName(),
            origin.getLocality(),
            origin.getDistrict(),
            dest.getStopId(),
            dest.getStopName(),
            dest.getLocality(),
            dest.getDistrict(),
            effectiveVia,
            coverageStatus,
            visits.size(),
            visits,
            notes,
            opposite,
            bookingHandoff
        );
    }

    public List<BusRouteStopDetailDto> getRouteStops(String routeId) {
        return routeStopRepository.findDetailedByRouteId(routeId)
            .stream()
            .map(BusRouteStopDetailDto::fromEntity)
            .toList();
    }

    private OppositeDirectionDto findVerifiedOppositeDirection(BusRoute route) {
        String thisOrigin = route.getOriginStop().getStopId();
        String thisDest = route.getDestinationStop().getStopId();
        List<BusRoute> candidates = routeRepository.findSiblingDirections(
            route.getPublicRouteNumber(),
            route.getRouteId()
        );
        for (BusRoute cand : candidates) {
            boolean swappedTermini = cand.getOriginStop().getStopId().equals(thisDest)
                && cand.getDestinationStop().getStopId().equals(thisOrigin);
            boolean explicitReverse = !cand.getDirection().equalsIgnoreCase(route.getDirection());
            if (swappedTermini || explicitReverse) {
                int stopCount = routeStopRepository.findDetailedByRouteId(cand.getRouteId()).size();
                return new OppositeDirectionDto(
                    cand.getRouteId(),
                    cand.getPublicRouteNumber(),
                    cand.getDirection(),
                    mapper.resolveDirectionLabel(cand.getDestinationStop()),
                    stopCount
                );
            }
        }
        return null;
    }

    private String normalizeFilter(String value) {
        return (value == null || value.isBlank()) ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private String normalizeExactId(String value) {
        return (value == null || value.isBlank()) ? "" : value.trim();
    }
}
