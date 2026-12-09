package com.smartbus.ai.service;

import com.smartbus.ai.dto.BusRecommendationDto;
import com.smartbus.catalog.entity.BusOperator;
import com.smartbus.catalog.entity.BusRoute;
import com.smartbus.catalog.entity.BusRouteStop;
import com.smartbus.catalog.entity.BusService;
import com.smartbus.catalog.entity.BusStop;
import com.smartbus.catalog.repository.BusCityRepository;
import com.smartbus.catalog.repository.BusOperatorRepository;
import com.smartbus.catalog.repository.BusRouteRepository;
import com.smartbus.catalog.repository.BusRouteStopRepository;
import com.smartbus.catalog.repository.BusStopRepository;
import com.smartbus.catalog.service.RouteExplorerMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Queries live PostgreSQL bus catalog tables directly for structured schedules, fares,
 * boarding/dropping stops, operator comparisons, and 1-transfer interchange plans.
 */
@Service
@Transactional(readOnly = true)
public class BusTransitQueryService {

    private static final ZoneId KOLKATA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("HH:mm");

    public record StructuredQueryResult(
        List<BusRecommendationDto> recommendations,
        List<BusRecommendationDto> secondLegRecommendations,
        String interchangeHub,
        boolean hasDirectRoutes,
        boolean hasBookableCorridor,
        boolean darjeelingGatewayUsed,
        String summaryStats,
        List<String> stopDetails
    ) {}

    private final BusCityRepository cityRepository;
    private final BusStopRepository stopRepository;
    private final BusRouteRepository routeRepository;
    private final BusRouteStopRepository routeStopRepository;
    private final BusOperatorRepository operatorRepository;
    private final RouteExplorerMapper routeExplorerMapper;

    public BusTransitQueryService(
        BusCityRepository cityRepository,
        BusStopRepository stopRepository,
        BusRouteRepository routeRepository,
        BusRouteStopRepository routeStopRepository,
        BusOperatorRepository operatorRepository,
        RouteExplorerMapper routeExplorerMapper
    ) {
        this.cityRepository = cityRepository;
        this.stopRepository = stopRepository;
        this.routeRepository = routeRepository;
        this.routeStopRepository = routeStopRepository;
        this.operatorRepository = operatorRepository;
        this.routeExplorerMapper = routeExplorerMapper;
    }

    public StructuredQueryResult queryCorridor(
        QueryUnderstandingService.ParsedQuery query,
        String lastUpdatedDisplay
    ) {
        String origin = query.origin();
        String dest = query.destination();

        // Special handling when destination is Darjeeling hill town (Siliguri TNCBT is in Darjeeling district)
        boolean darjeelingRequested = "Darjeeling".equalsIgnoreCase(dest);
        String effectiveDest = darjeelingRequested ? "Siliguri" : dest;

        if (origin != null && effectiveDest != null) {
            return queryPairRoutes(origin, effectiveDest, query, darjeelingRequested, lastUpdatedDisplay);
        }
        if (effectiveDest != null) {
            return queryRoutesToDestination(effectiveDest, query, lastUpdatedDisplay);
        }
        if (origin != null) {
            return queryRoutesFromOrigin(origin, query, lastUpdatedDisplay);
        }
        return queryCatalogHighlights(query, lastUpdatedDisplay);
    }

    private StructuredQueryResult queryPairRoutes(
        String origin,
        String destination,
        QueryUnderstandingService.ParsedQuery query,
        boolean darjeelingGatewayUsed,
        String lastUpdatedDisplay
    ) {
        Set<String> originIds = resolveStopIds(origin);
        Set<String> destIds = resolveStopIds(destination);

        List<BusRoute> matched = (!originIds.isEmpty() && !destIds.isEmpty())
            ? routeRepository.findTripsByStopSets(originIds, destIds)
            : List.of();

        LocalDate travelDate = parseDateOrToday(query.dateIso());
        List<BusRoute> filtered = filterAndSortRoutes(matched, query, travelDate);

        if (!filtered.isEmpty()) {
            List<BusRecommendationDto> recs = filtered.stream()
                .limit(8)
                .map(r -> toRecommendation(r, lastUpdatedDisplay))
                .toList();
            boolean anyBookable = recs.stream().anyMatch(BusRecommendationDto::bookableOnline);
            List<String> stopDetails = collectStopDetails(filtered.stream().limit(3).toList());
            String stats = buildComparisonStats(filtered);

            return new StructuredQueryResult(
                recs,
                List.of(),
                darjeelingGatewayUsed ? "Siliguri Tenzing Norgay Central Bus Terminus" : null,
                true,
                anyBookable,
                darjeelingGatewayUsed,
                stats,
                stopDetails
            );
        }

        // Try 1-transfer interchange if no direct routes exist
        if (!originIds.isEmpty() && !destIds.isEmpty()) {
            return findInterchangePlan(originIds, destIds, query, travelDate, lastUpdatedDisplay);
        }

        return new StructuredQueryResult(List.of(), List.of(), null, false, false, darjeelingGatewayUsed, "", List.of());
    }

    private StructuredQueryResult findInterchangePlan(
        Set<String> originIds,
        Set<String> destIds,
        QueryUnderstandingService.ParsedQuery query,
        LocalDate travelDate,
        String lastUpdatedDisplay
    ) {
        List<BusRoute> allRoutes = routeRepository.findAllWithDetails();
        List<BusRoute> leg1Candidates = allRoutes.stream()
            .filter(r -> r.getService() != null && originIds.contains(r.getOriginStop().getStopId()))
            .filter(r -> matchesCalendar(r.getService().getCalendarId(), travelDate))
            .toList();

        List<BusRoute> leg2Candidates = allRoutes.stream()
            .filter(r -> r.getService() != null && destIds.contains(r.getDestinationStop().getStopId()))
            .filter(r -> matchesCalendar(r.getService().getCalendarId(), travelDate))
            .toList();

        for (BusRoute l1 : leg1Candidates) {
            String hubId = l1.getDestinationStop().getStopId();
            Set<String> hubCities = new HashSet<>(cityRepository.findCityIdsByStopId(hubId));
            List<BusRoute> matchingLeg2 = leg2Candidates.stream()
                .filter(l2 -> l2.getOriginStop().getStopId().equals(hubId)
                    || cityRepository.findCityIdsByStopId(l2.getOriginStop().getStopId()).stream().anyMatch(hubCities::contains))
                .toList();
            if (!matchingLeg2.isEmpty()) {
                List<BusRecommendationDto> leg1Dtos = leg1Candidates.stream()
                    .filter(r -> r.getDestinationStop().getStopId().equals(hubId)
                        || cityRepository.findCityIdsByStopId(r.getDestinationStop().getStopId()).stream().anyMatch(hubCities::contains))
                    .limit(4)
                    .map(r -> toRecommendation(r, lastUpdatedDisplay))
                    .toList();
                List<BusRecommendationDto> leg2Dtos = matchingLeg2.stream()
                    .limit(3)
                    .map(r -> toRecommendation(r, lastUpdatedDisplay))
                    .toList();
                return new StructuredQueryResult(
                    leg1Dtos,
                    leg2Dtos,
                    l1.getDestinationStop().getStopName(),
                    false,
                    leg1Dtos.stream().anyMatch(BusRecommendationDto::bookableOnline),
                    false,
                    "1-transfer connection via " + l1.getDestinationStop().getStopName(),
                    List.of()
                );
            }
        }
        return new StructuredQueryResult(List.of(), List.of(), null, false, false, false, "", List.of());
    }

    private StructuredQueryResult queryRoutesToDestination(
        String dest,
        QueryUnderstandingService.ParsedQuery query,
        String lastUpdatedDisplay
    ) {
        Set<String> destIds = resolveStopIds(dest);
        if (destIds.isEmpty()) {
            return new StructuredQueryResult(List.of(), List.of(), null, false, false, false, "", List.of());
        }
        LocalDate travelDate = parseDateOrToday(query.dateIso());
        List<BusRoute> all = routeRepository.findAllWithDetails();
        List<BusRoute> matched = all.stream()
            .filter(r -> r.getService() != null)
            .filter(r -> destIds.contains(r.getDestinationStop().getStopId())
                || (r.getViaSummary() != null && r.getViaSummary().toLowerCase(Locale.ROOT).contains(dest.toLowerCase(Locale.ROOT))))
            .toList();

        List<BusRoute> filtered = filterAndSortRoutes(matched, query, travelDate);
        List<BusRecommendationDto> recs = filtered.stream()
            .limit(8)
            .map(r -> toRecommendation(r, lastUpdatedDisplay))
            .toList();
        List<String> stopDetails = collectStopDetails(filtered.stream().limit(3).toList());
        return new StructuredQueryResult(
            recs,
            List.of(),
            null,
            !recs.isEmpty(),
            recs.stream().anyMatch(BusRecommendationDto::bookableOnline),
            false,
            buildComparisonStats(filtered),
            stopDetails
        );
    }

    private StructuredQueryResult queryRoutesFromOrigin(
        String origin,
        QueryUnderstandingService.ParsedQuery query,
        String lastUpdatedDisplay
    ) {
        Set<String> originIds = resolveStopIds(origin);
        if (originIds.isEmpty()) {
            return new StructuredQueryResult(List.of(), List.of(), null, false, false, false, "", List.of());
        }
        LocalDate travelDate = parseDateOrToday(query.dateIso());
        List<BusRoute> all = routeRepository.findAllWithDetails();
        List<BusRoute> matched = all.stream()
            .filter(r -> r.getService() != null && originIds.contains(r.getOriginStop().getStopId()))
            .toList();

        List<BusRoute> filtered = filterAndSortRoutes(matched, query, travelDate);
        List<BusRecommendationDto> recs = filtered.stream()
            .limit(8)
            .map(r -> toRecommendation(r, lastUpdatedDisplay))
            .toList();
        return new StructuredQueryResult(
            recs,
            List.of(),
            null,
            !recs.isEmpty(),
            recs.stream().anyMatch(BusRecommendationDto::bookableOnline),
            false,
            buildComparisonStats(filtered),
            List.of()
        );
    }

    private StructuredQueryResult queryCatalogHighlights(
        QueryUnderstandingService.ParsedQuery query,
        String lastUpdatedDisplay
    ) {
        if (query.maxFareInr() != null || query.cheapestRequested() || query.isAc() != null || query.operatorKeyword() != null) {
            LocalDate travelDate = parseDateOrToday(query.dateIso());
            List<BusRoute> all = routeRepository.findAllWithDetails();
            List<BusRoute> filtered = filterAndSortRoutes(all, query, travelDate).stream()
                .filter(r -> r.getService() != null && r.getService().getTypicalDurationMinutes() >= 90)
                .toList();
            if (filtered.isEmpty()) {
                filtered = filterAndSortRoutes(all, query, travelDate);
            }
            List<BusRecommendationDto> recs = filtered.stream()
                .limit(6)
                .map(r -> toRecommendation(r, lastUpdatedDisplay))
                .toList();
            return new StructuredQueryResult(
                recs,
                List.of(),
                null,
                !recs.isEmpty(),
                recs.stream().anyMatch(BusRecommendationDto::bookableOnline),
                false,
                buildComparisonStats(filtered),
                List.of()
            );
        }
        return new StructuredQueryResult(List.of(), List.of(), null, false, false, false, "", List.of());
    }

    public List<String> listOperatorSummaries() {
        return operatorRepository.findAllWithRouteCounts().stream()
            .map(row -> row[1] + " (" + row[2] + " · " + ((Number) row[3]).longValue() + " catalog routes)")
            .toList();
    }

    public String findNearestStopsAdvisory(String nearPlace) {
        List<BusStop> matches = stopRepository.searchStops("", nearPlace.toLowerCase(Locale.ROOT));
        if (matches.isEmpty()) return "";
        BusStop anchor = matches.get(0);
        List<BusStop> all = stopRepository.searchStops("", "");
        List<String> nearby = all.stream()
            .sorted(Comparator.comparingDouble(s -> haversineKm(
                anchor.getLatitude().doubleValue(), anchor.getLongitude().doubleValue(),
                s.getLatitude().doubleValue(), s.getLongitude().doubleValue())))
            .limit(4)
            .map(s -> s.getStopName() + " (" + s.getLocality() + ")")
            .toList();
        return "Stops closest to " + anchor.getStopName() + ": " + String.join(", ", nearby);
    }

    private List<BusRoute> filterAndSortRoutes(
        List<BusRoute> routes,
        QueryUnderstandingService.ParsedQuery query,
        LocalDate travelDate
    ) {
        Comparator<BusRoute> comparator = resolveComparator(query);
        return routes.stream()
            .filter(r -> r.getService() != null)
            .filter(r -> matchesCalendar(r.getService().getCalendarId(), travelDate))
            .filter(r -> query.isAc() == null || r.getService().isAc() == query.isAc())
            .filter(r -> query.serviceType() == null
                || r.getService().getOperator().getServiceType().equalsIgnoreCase(query.serviceType()))
            .filter(r -> query.operatorKeyword() == null
                || r.getService().getOperator().getOperatorName().toLowerCase(Locale.ROOT)
                    .contains(query.operatorKeyword().toLowerCase(Locale.ROOT))
                || r.getService().getPublishedBusName().toLowerCase(Locale.ROOT)
                    .contains(query.operatorKeyword().toLowerCase(Locale.ROOT)))
            .filter(r -> query.maxFareInr() == null || r.getService().getMinFareInr() <= query.maxFareInr())
            .filter(r -> matchesTimeSlot(r.getService(), query.timeSlot()))
            .sorted(comparator)
            .toList();
    }

    private Comparator<BusRoute> resolveComparator(QueryUnderstandingService.ParsedQuery query) {
        if (query.firstBusRequested()) {
            return Comparator.comparing((BusRoute r) -> r.getService().getFirstDeparture())
                .thenComparingInt(r -> r.getService().getMinFareInr());
        }
        if (query.lastBusRequested()) {
            return Comparator.comparing((BusRoute r) -> r.getService().getLastDeparture()).reversed()
                .thenComparingInt(r -> r.getService().getMinFareInr());
        }
        if (query.fastestRequested()) {
            return Comparator.comparingInt((BusRoute r) -> r.getService().getTypicalDurationMinutes())
                .thenComparingInt(r -> r.getService().getMinFareInr());
        }
        if (query.cheapestRequested() || query.maxFareInr() != null) {
            return Comparator.comparingInt((BusRoute r) -> r.getService().getMinFareInr())
                .thenComparing(r -> r.getService().getFirstDeparture());
        }
        return Comparator.comparingInt((BusRoute r) -> r.getService().getMinFareInr())
            .thenComparingInt(r -> verificationRank(r.getService().getVerificationStatus()))
            .thenComparing(r -> r.getService().getFirstDeparture());
    }

    private int verificationRank(String status) {
        if ("VERIFIED".equalsIgnoreCase(status)) return 0;
        if ("PARTIAL".equalsIgnoreCase(status)) return 1;
        return 2;
    }

    private boolean matchesCalendar(String calendarId, LocalDate date) {
        if (calendarId == null || "CAL_DAILY".equalsIgnoreCase(calendarId)) return true;
        DayOfWeek dow = date.getDayOfWeek();
        if ("CAL_WEEKDAYS".equalsIgnoreCase(calendarId)) {
            return dow != DayOfWeek.SATURDAY && dow != DayOfWeek.SUNDAY;
        }
        if ("CAL_MON_SAT".equalsIgnoreCase(calendarId)) {
            return dow != DayOfWeek.SUNDAY;
        }
        return true;
    }

    private boolean matchesTimeSlot(BusService svc, String slot) {
        if (slot == null) return true;
        LocalTime first = svc.getFirstDeparture();
        LocalTime last = svc.getLastDeparture();
        boolean frequent = svc.getFrequencyMinMinutes() <= 120 && !first.equals(last);
        if (frequent) {
            return switch (slot) {
                case "morning" -> !first.isAfter(LocalTime.of(12, 0)) && !last.isBefore(LocalTime.of(6, 0));
                case "afternoon" -> !first.isAfter(LocalTime.of(17, 0)) && !last.isBefore(LocalTime.of(12, 0));
                case "evening" -> !first.isAfter(LocalTime.of(21, 0)) && !last.isBefore(LocalTime.of(17, 0));
                case "night" -> last.isAfter(LocalTime.of(20, 59)) || first.isBefore(LocalTime.of(6, 0));
                default -> true;
            };
        }
        int hr = first.getHour();
        return switch (slot) {
            case "morning" -> hr >= 5 && hr < 12;
            case "afternoon" -> hr >= 12 && hr < 17;
            case "evening" -> hr >= 17 && hr < 21;
            case "night" -> hr >= 21 || hr < 5;
            default -> true;
        };
    }

    private BusRecommendationDto toRecommendation(BusRoute route, String lastUpdatedDisplay) {
        BusService svc = route.getService();
        BusOperator op = svc.getOperator();
        LocalTime firstDep = svc.getFirstDeparture();
        LocalTime lastDep = svc.getLastDeparture();
        LocalTime arrival = firstDep.plusMinutes(svc.getTypicalDurationMinutes());

        Set<String> originCities = new HashSet<>(cityRepository.findCityIdsByStopId(route.getOriginStop().getStopId()));
        Set<String> destCities = new HashSet<>(cityRepository.findCityIdsByStopId(route.getDestinationStop().getStopId()));
        boolean bookable = routeExplorerMapper.resolveBookingHandoff(route, originCities, destCities).supported();

        int freq = svc.getFrequencyMinMinutes();
        String freqLabel = (freq >= 1440 || firstDep.equals(lastDep))
            ? "Scheduled daily (" + svc.getCalendarId().replace("CAL_", "") + ")"
            : "Every " + freq + " mins (" + firstDep.format(TIME_FMT) + " - " + lastDep.format(TIME_FMT) + ")";

        String sourceLabel = "One Go Bus PostgreSQL Catalog ("
            + Objects.toString(route.getSourceId(), svc.getSourceId()) + ", " + svc.getVerificationStatus() + ")";

        return new BusRecommendationDto(
            route.getRouteId(),
            route.getPublicRouteNumber(),
            svc.getPublishedBusName(),
            op.getOperatorName(),
            op.getServiceType(),
            firstDep.format(TIME_FMT),
            arrival.format(TIME_FMT),
            lastDep.format(TIME_FMT),
            route.getOriginStop().getStopName() + " (" + route.getOriginStop().getLocality() + ")",
            route.getDestinationStop().getStopName() + " (" + route.getDestinationStop().getLocality() + ")",
            svc.getMinFareInr(),
            formatDuration(svc.getTypicalDurationMinutes()),
            freqLabel,
            svc.getCoachType(),
            svc.isAc(),
            svc.getSeatType(),
            route.getViaSummary(),
            svc.getVerificationStatus(),
            bookable,
            sourceLabel,
            lastUpdatedDisplay
        );
    }

    private List<String> collectStopDetails(List<BusRoute> routes) {
        if (routes.isEmpty()) return List.of();
        List<String> routeIds = routes.stream().map(BusRoute::getRouteId).toList();
        List<BusRouteStop> stops = routeStopRepository.findDetailedByRouteIds(routeIds);
        if (stops.isEmpty()) {
            return routes.stream()
                .filter(r -> r.getViaSummary() != null && !r.getViaSummary().isBlank())
                .map(r -> r.getPublicRouteNumber() + " (" + r.getOriginStop().getStopName()
                    + " → " + r.getDestinationStop().getStopName() + ") via: " + r.getViaSummary())
                .toList();
        }
        return stops.stream()
            .collect(Collectors.groupingBy(rs -> rs.getRoute().getRouteId()))
            .entrySet().stream()
            .map(entry -> {
                List<BusRouteStop> list = entry.getValue();
                BusRoute r = list.get(0).getRoute();
                String names = list.stream()
                    .map(rs -> rs.getStop().getStopName())
                    .collect(Collectors.joining(" → "));
                return "Route " + r.getPublicRouteNumber() + ": " + names;
            })
            .toList();
    }

    private String buildComparisonStats(List<BusRoute> routes) {
        if (routes.isEmpty()) return "";
        int minGovt = routes.stream()
            .filter(r -> "Government".equalsIgnoreCase(r.getService().getOperator().getServiceType()))
            .mapToInt(r -> r.getService().getMinFareInr())
            .min().orElse(-1);
        int minPvt = routes.stream()
            .filter(r -> "Private".equalsIgnoreCase(r.getService().getOperator().getServiceType()))
            .mapToInt(r -> r.getService().getMinFareInr())
            .min().orElse(-1);
        int lowestOverall = routes.stream().mapToInt(r -> r.getService().getMinFareInr()).min().orElse(0);
        int shortestMins = routes.stream().mapToInt(r -> r.getService().getTypicalDurationMinutes()).min().orElse(0);

        StringBuilder sb = new StringBuilder();
        sb.append(routes.size()).append(" matching catalog route(s), lowest listed fare ₹").append(lowestOverall)
            .append(", fastest typical duration ").append(formatDuration(shortestMins));
        if (minGovt >= 0 && minPvt >= 0) {
            sb.append(". Government starts at ₹").append(minGovt).append(" vs Private AC/Express from ₹").append(minPvt);
        } else if (minGovt >= 0) {
            sb.append(". Government services start at ₹").append(minGovt);
        } else if (minPvt >= 0) {
            sb.append(". Private operators start at ₹").append(minPvt);
        }
        return sb.toString();
    }

    private Set<String> resolveStopIds(String rawTerm) {
        if (rawTerm == null || rawTerm.isBlank()) return Set.of();
        String norm = rawTerm.trim().toLowerCase(Locale.ROOT);
        Set<String> ids = new HashSet<>(cityRepository.findStopIdsByCityNameTerm(norm));
        if (ids.isEmpty()) {
            ids.addAll(stopRepository.findStopIdsByNameOrLocality(norm));
        }
        return ids;
    }

    private LocalDate parseDateOrToday(String dateIso) {
        if (dateIso != null && !dateIso.isBlank()) {
            try {
                return LocalDate.parse(dateIso.trim());
            } catch (Exception ignored) {
                // fallback
            }
        }
        return LocalDate.now(KOLKATA_ZONE);
    }

    private String formatDuration(int mins) {
        int h = mins / 60;
        int m = mins % 60;
        return h > 0 ? String.format("%dh %02dm", h, m) : m + "m";
    }

    private double haversineKm(double lat1, double lon1, double lat2, double lon2) {
        double r = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
            * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
}
