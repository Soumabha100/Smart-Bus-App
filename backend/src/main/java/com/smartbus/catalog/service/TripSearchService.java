package com.smartbus.catalog.service;

import com.smartbus.catalog.dto.BusTripResultDto;
import com.smartbus.catalog.dto.TripFareCalendarItemDto;
import com.smartbus.catalog.dto.TripSearchResponse;
import com.smartbus.catalog.entity.BusRoute;
import com.smartbus.catalog.entity.BusRouteStop;
import com.smartbus.catalog.entity.BusService;
import com.smartbus.catalog.repository.BusCityRepository;
import com.smartbus.catalog.repository.BusRouteRepository;
import com.smartbus.catalog.repository.BusRouteStopRepository;
import com.smartbus.catalog.repository.BusStopRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
@Transactional(readOnly = true)
public class TripSearchService {

    private static final int MAX_CALENDAR_DAYS = 14;

    private final BusCityRepository cityRepository;
    private final BusStopRepository stopRepository;
    private final BusRouteRepository routeRepository;
    private final BusRouteStopRepository routeStopRepository;

    public TripSearchService(
        BusCityRepository cityRepository,
        BusStopRepository stopRepository,
        BusRouteRepository routeRepository,
        BusRouteStopRepository routeStopRepository
    ) {
        this.cityRepository = cityRepository;
        this.stopRepository = stopRepository;
        this.routeRepository = routeRepository;
        this.routeStopRepository = routeStopRepository;
    }

    public TripSearchResponse searchTrips(String origin, String destination, String dateIso) {
        String cleanOrigin = cleanDisplay(origin);
        String cleanDest = cleanDisplay(destination);
        String safeDate = normalizeDate(dateIso);

        Set<String> originIds = resolveStopIds(cleanOrigin);
        Set<String> destIds = resolveStopIds(cleanDest);

        if (originIds.isEmpty() || destIds.isEmpty()) {
            return new TripSearchResponse(cleanOrigin, cleanDest, safeDate, 0, 0, 0, List.of());
        }

        List<BusRoute> matchedRoutes = routeRepository.findTripsByStopSets(originIds, destIds);
        List<String> circularRouteIds = matchedRoutes.stream()
            .filter(r -> r.getService() != null && "CIRCULAR".equalsIgnoreCase(r.getDirection()))
            .map(BusRoute::getRouteId)
            .toList();
        Map<String, List<BusRouteStop>> circularStopsByRoute = new HashMap<>();
        if (!circularRouteIds.isEmpty()) {
            for (BusRouteStop visit : routeStopRepository.findDetailedByRouteIds(circularRouteIds)) {
                circularStopsByRoute
                    .computeIfAbsent(visit.getRoute().getRouteId(), k -> new ArrayList<>())
                    .add(visit);
            }
        }

        List<BusTripResultDto> buses = matchedRoutes.stream()
            .filter(r -> r.getService() != null)
            .map(r -> toTripDto(
                r,
                safeDate,
                originIds,
                destIds,
                circularStopsByRoute.getOrDefault(r.getRouteId(), List.of())
            ))
            .toList();

        int minPrice = buses.stream().mapToInt(BusTripResultDto::fareInr).min().orElse(0);
        int maxPrice = buses.stream().mapToInt(BusTripResultDto::fareInr).max().orElse(0);

        return new TripSearchResponse(
            cleanOrigin,
            cleanDest,
            safeDate,
            minPrice,
            maxPrice,
            buses.size(),
            buses
        );
    }

    public List<TripFareCalendarItemDto> getFareCalendar(
        String origin,
        String destination,
        String startDateIso,
        int days
    ) {
        int count = Math.max(1, Math.min(days, MAX_CALENDAR_DAYS));
        LocalDate start = parseDateOrToday(startDateIso);

        Set<String> originIds = resolveStopIds(cleanDisplay(origin));
        Set<String> destIds = resolveStopIds(cleanDisplay(destination));

        Integer lowestFare = null;
        int busCount = 0;

        if (!originIds.isEmpty() && !destIds.isEmpty()) {
            List<BusRoute> matchedRoutes = routeRepository.findTripsByStopSets(originIds, destIds);
            List<BusRoute> activeRoutes = matchedRoutes.stream()
                .filter(r -> r.getService() != null)
                .toList();
            busCount = activeRoutes.size();
            if (!activeRoutes.isEmpty()) {
                lowestFare = activeRoutes.stream()
                    .mapToInt(r -> r.getService().getMinFareInr())
                    .min()
                    .orElse(0);
            }
        }

        List<TripFareCalendarItemDto> items = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            String iso = start.plusDays(i).toString();
            items.add(new TripFareCalendarItemDto(iso, lowestFare, busCount));
        }
        return items;
    }

    private Set<String> resolveStopIds(String rawTerm) {
        String normalized = normalizePlaceKey(rawTerm);
        if (normalized.isEmpty()) return Set.of();

        Set<String> ids = new HashSet<>(cityRepository.findStopIdsByCityNameTerm(normalized));
        if (ids.isEmpty()) {
            ids.addAll(stopRepository.findStopIdsByNameOrLocality(normalized));
        }
        return ids;
    }

    private BusTripResultDto toTripDto(
        BusRoute route,
        String dateIso,
        Set<String> originIds,
        Set<String> destIds,
        List<BusRouteStop> orderedStops
    ) {
        BusService svc = route.getService();
        var op = svc.getOperator();
        var rawOriginStop = route.getOriginStop();
        var rawDestStop = route.getDestinationStop();

        boolean isCircular = "CIRCULAR".equalsIgnoreCase(route.getDirection());
        boolean forwardEndpointMatch = originIds.contains(rawOriginStop.getStopId())
            && destIds.contains(rawDestStop.getStopId());
        boolean reverseEndpointMatch = isCircular
            && originIds.contains(rawDestStop.getStopId())
            && destIds.contains(rawOriginStop.getStopId());

        boolean matchedReverse = false;
        if (isCircular && !forwardEndpointMatch) {
            if (reverseEndpointMatch) {
                matchedReverse = true;
            } else if (!orderedStops.isEmpty()) {
                boolean hasForwardSeq = hasOrderedMatch(orderedStops, originIds, destIds, false);
                if (!hasForwardSeq) {
                    matchedReverse = hasOrderedMatch(orderedStops, originIds, destIds, true);
                }
            }
        }

        var originStop = matchedReverse ? rawDestStop : rawOriginStop;
        var destStop = matchedReverse ? rawOriginStop : rawDestStop;
        String viaSummary = matchedReverse ? reverseViaSummary(route.getViaSummary()) : route.getViaSummary();
        String dtoDirection = isCircular
            ? (matchedReverse ? "CIRCULAR_REVERSE" : "CIRCULAR")
            : route.getDirection();

        LocalTime dep = svc.getFirstDeparture();
        int durMinutes = svc.getTypicalDurationMinutes();
        LocalTime arr = dep.plusMinutes(durMinutes);
        int startMinutes = dep.getHour() * 60 + dep.getMinute();
        int dayOffset = (startMinutes + durMinutes) / 1440;

        int baseFare = svc.getMinFareInr();
        boolean directMatch = matchedReverse ? reverseEndpointMatch : forwardEndpointMatch;

        return new BusTripResultDto(
            route.getRouteId(),
            route.getPublicRouteNumber(),
            dtoDirection,
            route.getServiceCategory(),
            op.getOperatorId(),
            op.getOperatorName(),
            op.getServiceType(),
            svc.getPublishedBusName(),
            svc.getCoachType(),
            svc.isAc(),
            svc.getSeatType(),
            originStop.getStopId(),
            originStop.getStopName(),
            originStop.getLocality(),
            originStop.getDistrict(),
            destStop.getStopId(),
            destStop.getStopName(),
            destStop.getLocality(),
            destStop.getDistrict(),
            viaSummary,
            dep,
            arr,
            dayOffset,
            durMinutes,
            svc.getFrequencyMinMinutes(),
            baseFare,
            baseFare,
            computeAvailableSeats(route.getRouteId(), dateIso),
            svc.getVerificationStatus(),
            !directMatch
        );
    }

    private boolean hasOrderedMatch(
        List<BusRouteStop> orderedStops,
        Set<String> originIds,
        Set<String> destIds,
        boolean reverse
    ) {
        for (int i = 0; i < orderedStops.size(); i++) {
            BusRouteStop s1 = orderedStops.get(i);
            if (!originIds.contains(s1.getStop().getStopId())) continue;
            if (!reverse && !s1.isPickupAllowed()) continue;
            for (int j = 0; j < orderedStops.size(); j++) {
                if (reverse ? j >= i : j <= i) continue;
                BusRouteStop s2 = orderedStops.get(j);
                if (!destIds.contains(s2.getStop().getStopId())) continue;
                if (!reverse && !s2.isDropoffAllowed()) continue;
                return true;
            }
        }
        return false;
    }

    private String reverseViaSummary(String viaSummary) {
        if (viaSummary == null || viaSummary.isBlank()) return viaSummary;
        String[] parts = viaSummary.split("\\s+-\\s+");
        if (parts.length <= 1) return viaSummary;
        List<String> list = new ArrayList<>(List.of(parts));
        Collections.reverse(list);
        return String.join(" - ", list);
    }

    private int computeAvailableSeats(String routeId, String dateIso) {
        int hash = Math.abs((routeId + "::" + dateIso).hashCode());
        return 8 + (hash % 15);
    }

    private String normalizePlaceKey(String raw) {
        if (raw == null) return "";
        String base = raw.trim().toLowerCase(Locale.ROOT).split("\\(")[0].split("/")[0].trim();
        if (base.startsWith("kolkata")) return "kolkata";
        if (base.startsWith("siliguri")) return "siliguri";
        if (base.startsWith("digha")) return "digha";
        if (base.startsWith("howrah")) return "howrah";
        if (base.startsWith("durgapur")) return "durgapur";
        if (base.startsWith("malda")) return "malda";
        if (base.startsWith("asansol")) return "asansol";
        if (base.startsWith("haldia")) return "haldia";
        if (base.startsWith("barasat")) return "barasat";
        if (base.startsWith("bardhaman") || base.startsWith("burdwan")) return "bardhaman";
        if (base.startsWith("cooch behar")) return "cooch behar";
        if (base.startsWith("krishnanagar")) return "krishnanagar";
        if (base.startsWith("berhampore") || base.startsWith("baharampur")) return "berhampore";
        return base;
    }

    private String cleanDisplay(String value) {
        return value == null ? "" : value.trim();
    }

    private String normalizeDate(String dateIso) {
        return parseDateOrToday(dateIso).toString();
    }

    private LocalDate parseDateOrToday(String dateIso) {
        if (dateIso != null && !dateIso.isBlank()) {
            try {
                return LocalDate.parse(dateIso.trim());
            } catch (Exception ignored) {
                // fallback to today
            }
        }
        return LocalDate.now();
    }
}
