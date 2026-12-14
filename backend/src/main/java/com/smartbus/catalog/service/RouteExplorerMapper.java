package com.smartbus.catalog.service;

import com.smartbus.catalog.dto.BusRouteDetailDto.BookingHandoffDto;
import com.smartbus.catalog.dto.BusRouteDetailDto.RouteStopVisitDto;
import com.smartbus.catalog.dto.BusRouteSummaryDto;
import com.smartbus.catalog.entity.BusCity;
import com.smartbus.catalog.entity.BusRoute;
import com.smartbus.catalog.entity.BusRouteStop;
import com.smartbus.catalog.entity.BusStop;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Component
public class RouteExplorerMapper {

    private static final Set<String> SUPPORTED_BOOKING_PAIRS = Set.of(
        "kolkata->siliguri",
        "siliguri->kolkata",
        "kolkata->digha",
        "howrah->digha",
        "kolkata->durgapur",
        "durgapur->kolkata",
        "kolkata->asansol",
        "asansol->kolkata",
        "haldia->kolkata",
        "durgapur->digha",
        "malda->siliguri",
        "cooch behar->kolkata",
        "cooch behar->siliguri"
    );

    private static final Map<String, String> CITY_ID_TO_BOOKING_CITY = Map.ofEntries(
        Map.entry("CITY_KOLKATA", "Kolkata"),
        Map.entry("CITY_SILIGURI", "Siliguri"),
        Map.entry("CITY_DIGHA", "Digha"),
        Map.entry("CITY_HOWRAH", "Howrah"),
        Map.entry("CITY_DURGAPUR", "Durgapur"),
        Map.entry("CITY_ASANSOL", "Asansol"),
        Map.entry("CITY_HALDIA", "Haldia"),
        Map.entry("CITY_MALDA", "Malda"),
        Map.entry("CITY_COOCH_BEHAR", "Cooch Behar")
    );

    public String resolveDirectionLabel(BusStop destinationStop) {
        String name = destinationStop.getStopName();
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.startsWith("siliguri")) return "Towards Siliguri";
        if (lower.startsWith("esplanade")) return "Towards Esplanade";
        if (lower.startsWith("digha")) return "Towards Digha";
        if (lower.startsWith("asansol")) return "Towards Asansol";
        if (lower.startsWith("durgapur")) return "Towards Durgapur";
        if (lower.startsWith("haldia")) return "Towards Haldia";
        if (lower.startsWith("malda")) return "Towards Malda";
        if (lower.startsWith("cooch behar")) return "Towards Cooch Behar";
        if (lower.startsWith("howrah station")) return "Towards Howrah Station";
        return "Towards " + name;
    }

    public String formatRole(boolean isOrigin, boolean isTerminus) {
        if (isOrigin && isTerminus) return "Origin & Terminus";
        if (isOrigin) return "Origin";
        if (isTerminus) return "Terminus";
        return "Intermediate stop";
    }

    public String formatBoardingLabel(boolean pickupAllowed, boolean dropoffAllowed) {
        if (pickupAllowed && dropoffAllowed) return "Boarding & drop-off";
        if (pickupAllowed) return "Boarding only";
        if (dropoffAllowed) return "Drop-off only";
        return "No boarding or drop-off";
    }

    public RouteStopVisitDto toVisitDto(BusRouteStop visit, BusRoute route) {
        BusStop stop = visit.getStop();
        boolean isOrigin = stop.getStopId().equals(route.getOriginStop().getStopId());
        boolean isTerminus = stop.getStopId().equals(route.getDestinationStop().getStopId());
        return new RouteStopVisitDto(
            visit.getStopSequence(),
            stop.getStopId(),
            stop.getStopName(),
            stop.getLocality(),
            stop.getDistrict(),
            stop.getLatitude(),
            stop.getLongitude(),
            visit.isPickupAllowed(),
            visit.isDropoffAllowed(),
            formatRole(isOrigin, isTerminus),
            formatBoardingLabel(visit.isPickupAllowed(), visit.isDropoffAllowed())
        );
    }

    public BusRouteSummaryDto toSummaryDto(
        BusRoute route,
        List<BusRouteStop> orderedStops,
        String normalizedQuery,
        BusStop selectedStop,
        BusCity selectedCity,
        Set<String> cityStopIds,
        String selectedDistrict
    ) {
        var service = route.getService();
        var op = service != null ? service.getOperator() : null;
        var origin = route.getOriginStop();
        var dest = route.getDestinationStop();

        List<String> previewStops = orderedStops.stream()
            .map(rs -> rs.getStop().getStopName())
            .distinct()
            .limit(3)
            .toList();

        MatchContext match = resolveMatchContext(
            route,
            orderedStops,
            normalizedQuery,
            selectedStop,
            selectedCity,
            cityStopIds,
            selectedDistrict
        );

        return new BusRouteSummaryDto(
            route.getRouteId(),
            route.getPublicRouteNumber(),
            route.getDirection(),
            "CIRCULAR".equalsIgnoreCase(route.getDirection())
                ? "Both ways (Circular)"
                : resolveDirectionLabel(dest),
            route.getServiceCategory(),
            op != null ? op.getOperatorId() : null,
            op != null ? op.getOperatorName() : "Directory Service",
            op != null ? op.getServiceType() : "Unknown",
            service != null ? service.getPublishedBusName() : route.getPublicRouteNumber(),
            origin.getStopId(),
            origin.getStopName(),
            origin.getDistrict(),
            dest.getStopId(),
            dest.getStopName(),
            dest.getDistrict(),
            route.getViaSummary(),
            service != null ? service.getCoachType() : route.getServiceCategory(),
            service != null && service.isAc(),
            service != null ? service.getSeatType() : "Unknown",
            service != null ? service.getCalendarId() : null,
            service != null ? service.getFirstDeparture() : null,
            service != null ? service.getLastDeparture() : null,
            service != null ? service.getFrequencyMinMinutes() : null,
            service != null ? service.getTypicalDurationMinutes() : null,
            service != null ? service.getMinFareInr() : null,
            service != null ? service.getVerificationStatus() : route.getVerificationStatus(),
            orderedStops.size(),
            previewStops,
            match.reason(),
            match.source(),
            match.stopId(),
            match.stopName(),
            match.stopRole(),
            match.boardingLabel()
        );
    }

    public BookingHandoffDto resolveBookingHandoff(
        BusRoute route,
        Set<String> originCityIds,
        Set<String> destinationCityIds
    ) {
        String fromCity = pickBookingCity(originCityIds, route.getOriginStop());
        String toCity = pickBookingCity(destinationCityIds, route.getDestinationStop());

        if (fromCity != null && toCity != null) {
            String key = fromCity.toLowerCase(Locale.ROOT) + "->" + toCity.toLowerCase(Locale.ROOT);
            if (SUPPORTED_BOOKING_PAIRS.contains(key)) {
                return new BookingHandoffDto(
                    true,
                    fromCity,
                    toCity,
                    "Search " + fromCity + " \u2192 " + toCity + " buses",
                    "Searches dated services across this city pair on Home. Operator and stop-specific boarding depend on listed trip schedules."
                );
            }
        }

        return new BookingHandoffDto(
            false,
            null,
            null,
            null,
            "Directory route for route planning only — dated online seat booking is not available for this corridor."
        );
    }

    private String pickBookingCity(Set<String> mappedCityIds, BusStop stop) {
        for (String cityId : mappedCityIds) {
            String mapped = CITY_ID_TO_BOOKING_CITY.get(cityId);
            if (mapped != null) return mapped;
        }
        String lower = stop.getStopName().toLowerCase(Locale.ROOT);
        if (lower.startsWith("siliguri")) return "Siliguri";
        if (lower.startsWith("digha")) return "Digha";
        if (lower.startsWith("durgapur")) return "Durgapur";
        if (lower.startsWith("malda")) return "Malda";
        if ("Kolkata".equalsIgnoreCase(stop.getDistrict())) return "Kolkata";
        return null;
    }

    private MatchContext resolveMatchContext(
        BusRoute route,
        List<BusRouteStop> orderedStops,
        String q,
        BusStop selectedStop,
        BusCity selectedCity,
        Set<String> cityStopIds,
        String selectedDistrict
    ) {
        if (selectedStop != null) {
            String sid = selectedStop.getStopId();
            boolean isOrigin = sid.equals(route.getOriginStop().getStopId());
            boolean isDest = sid.equals(route.getDestinationStop().getStopId());
            List<BusRouteStop> visits = orderedStops.stream()
                .filter(rs -> rs.getStop().getStopId().equals(sid))
                .toList();

            if (!visits.isEmpty()) {
                boolean canBoard = visits.stream().anyMatch(BusRouteStop::isPickupAllowed);
                boolean canAlight = visits.stream().anyMatch(BusRouteStop::isDropoffAllowed);
                String role = formatRole(isOrigin, isDest);
                String boarding = formatBoardingLabel(canBoard, canAlight);
                String verb = isOrigin ? "Starts at " : isDest ? "Ends at " : "Stops at ";
                return new MatchContext(
                    verb + selectedStop.getStopName(),
                    isOrigin ? "ORIGIN_ENDPOINT" : isDest ? "TERMINUS_ENDPOINT" : "RECORDED_STOP",
                    sid,
                    selectedStop.getStopName(),
                    role,
                    boarding
                );
            }
            String role = formatRole(isOrigin, isDest);
            String verb = isOrigin ? "Starts at " : "Ends at ";
            return new MatchContext(
                verb + selectedStop.getStopName(),
                isOrigin ? "ORIGIN_ENDPOINT" : "TERMINUS_ENDPOINT",
                sid,
                selectedStop.getStopName(),
                role,
                "Permissions not recorded"
            );
        }

        if (selectedCity != null && cityStopIds != null && !cityStopIds.isEmpty()) {
            if (cityStopIds.contains(route.getOriginStop().getStopId())) {
                return new MatchContext(
                    "Starts at " + route.getOriginStop().getStopName() + " (" + selectedCity.getCityName() + ")",
                    "CITY_STOP",
                    route.getOriginStop().getStopId(),
                    route.getOriginStop().getStopName(),
                    "Origin",
                    null
                );
            }
            if (cityStopIds.contains(route.getDestinationStop().getStopId())) {
                return new MatchContext(
                    "Ends at " + route.getDestinationStop().getStopName() + " (" + selectedCity.getCityName() + ")",
                    "CITY_STOP",
                    route.getDestinationStop().getStopId(),
                    route.getDestinationStop().getStopName(),
                    "Terminus",
                    null
                );
            }
            var visitMatch = orderedStops.stream()
                .filter(rs -> cityStopIds.contains(rs.getStop().getStopId()))
                .findFirst();
            if (visitMatch.isPresent()) {
                BusStop matched = visitMatch.get().getStop();
                return new MatchContext(
                    "Stops at " + matched.getStopName() + " (" + selectedCity.getCityName() + ")",
                    "CITY_STOP",
                    matched.getStopId(),
                    matched.getStopName(),
                    "Intermediate stop",
                    formatBoardingLabel(visitMatch.get().isPickupAllowed(), visitMatch.get().isDropoffAllowed())
                );
            }
        }

        if (selectedDistrict != null && !selectedDistrict.isBlank()) {
            if (route.getOriginStop().getDistrict().equalsIgnoreCase(selectedDistrict)) {
                return new MatchContext(
                    "Origin in " + route.getOriginStop().getDistrict() + " (District)",
                    "DISTRICT_STOP",
                    route.getOriginStop().getStopId(),
                    route.getOriginStop().getStopName(),
                    "Origin",
                    null
                );
            }
            if (route.getDestinationStop().getDistrict().equalsIgnoreCase(selectedDistrict)) {
                return new MatchContext(
                    "Terminus in " + route.getDestinationStop().getDistrict() + " (District)",
                    "DISTRICT_STOP",
                    route.getDestinationStop().getStopId(),
                    route.getDestinationStop().getStopName(),
                    "Terminus",
                    null
                );
            }
            var distVisit = orderedStops.stream()
                .filter(rs -> rs.getStop().getDistrict().equalsIgnoreCase(selectedDistrict))
                .findFirst();
            if (distVisit.isPresent()) {
                BusStop matched = distVisit.get().getStop();
                return new MatchContext(
                    "Stops at " + matched.getStopName() + " (" + matched.getDistrict() + " District)",
                    "DISTRICT_STOP",
                    matched.getStopId(),
                    matched.getStopName(),
                    "Intermediate stop",
                    formatBoardingLabel(distVisit.get().isPickupAllowed(), distVisit.get().isDropoffAllowed())
                );
            }
        }

        if (q != null && !q.isBlank()) {
            if (route.getPublicRouteNumber().equalsIgnoreCase(q)) {
                return new MatchContext("Exact route code " + route.getPublicRouteNumber(), "ROUTE_NUMBER", null, null, null, null);
            }
            if (route.getPublicRouteNumber().toLowerCase(Locale.ROOT).contains(q)) {
                return new MatchContext("Route code matches " + route.getPublicRouteNumber(), "ROUTE_NUMBER", null, null, null, null);
            }
            var origin = route.getOriginStop();
            if (containsIgnoreCase(origin.getStopName(), q) || containsIgnoreCase(origin.getLocality(), q)) {
                return new MatchContext("Starts at " + origin.getStopName(), "ORIGIN_ENDPOINT", origin.getStopId(), origin.getStopName(), "Origin", null);
            }
            var dest = route.getDestinationStop();
            if (containsIgnoreCase(dest.getStopName(), q) || containsIgnoreCase(dest.getLocality(), q)) {
                return new MatchContext("Ends at " + dest.getStopName(), "TERMINUS_ENDPOINT", dest.getStopId(), dest.getStopName(), "Terminus", null);
            }
            var visit = orderedStops.stream()
                .filter(rs -> containsIgnoreCase(rs.getStop().getStopName(), q) || containsIgnoreCase(rs.getStop().getLocality(), q))
                .findFirst();
            if (visit.isPresent()) {
                BusStop matched = visit.get().getStop();
                return new MatchContext(
                    "Serves recorded stop: " + matched.getStopName(),
                    "RECORDED_STOP",
                    matched.getStopId(),
                    matched.getStopName(),
                    "Intermediate stop",
                    formatBoardingLabel(visit.get().isPickupAllowed(), visit.get().isDropoffAllowed())
                );
            }
            var service = route.getService();
            if (service != null && service.getOperator() != null && containsIgnoreCase(service.getOperator().getOperatorName(), q)) {
                return new MatchContext("Operated by " + service.getOperator().getOperatorName(), "OPERATOR", null, null, null, null);
            }
            if (containsIgnoreCase(route.getViaSummary(), q)) {
                return new MatchContext("Mentioned in route description (not an itemized stop)", "VIA_DESCRIPTION", null, null, null, null);
            }
        }

        return new MatchContext(null, null, null, null, null, null);
    }

    private boolean containsIgnoreCase(String value, String needle) {
        return value != null && needle != null && value.toLowerCase(Locale.ROOT).contains(needle);
    }

    private record MatchContext(
        String reason,
        String source,
        String stopId,
        String stopName,
        String stopRole,
        String boardingLabel
    ) {
    }
}
