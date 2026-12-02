package com.smartbus.catalog.service;

import com.smartbus.catalog.dto.BusTripResultDto;
import com.smartbus.catalog.dto.TripFareCalendarItemDto;
import com.smartbus.catalog.dto.TripSearchResponse;
import com.smartbus.catalog.entity.BusRoute;
import com.smartbus.catalog.entity.BusService;
import com.smartbus.catalog.repository.BusCityRepository;
import com.smartbus.catalog.repository.BusRouteRepository;
import com.smartbus.catalog.repository.BusStopRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
@Transactional(readOnly = true)
public class TripSearchService {

    private static final int MAX_CALENDAR_DAYS = 14;

    private final BusCityRepository cityRepository;
    private final BusStopRepository stopRepository;
    private final BusRouteRepository routeRepository;

    public TripSearchService(
        BusCityRepository cityRepository,
        BusStopRepository stopRepository,
        BusRouteRepository routeRepository
    ) {
        this.cityRepository = cityRepository;
        this.stopRepository = stopRepository;
        this.routeRepository = routeRepository;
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
        List<BusTripResultDto> buses = matchedRoutes.stream()
            .filter(r -> r.getService() != null)
            .map(r -> toTripDto(r, safeDate, originIds, destIds))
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
        Set<String> destIds
    ) {
        BusService svc = route.getService();
        var op = svc.getOperator();
        var originStop = route.getOriginStop();
        var destStop = route.getDestinationStop();

        LocalTime dep = svc.getFirstDeparture();
        int durMinutes = svc.getTypicalDurationMinutes();
        LocalTime arr = dep.plusMinutes(durMinutes);
        int startMinutes = dep.getHour() * 60 + dep.getMinute();
        int dayOffset = (startMinutes + durMinutes) / 1440;

        int baseFare = svc.getMinFareInr();
        boolean directMatch = originIds.contains(originStop.getStopId())
            && destIds.contains(destStop.getStopId());

        return new BusTripResultDto(
            route.getRouteId(),
            route.getPublicRouteNumber(),
            route.getDirection(),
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
            route.getViaSummary(),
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
