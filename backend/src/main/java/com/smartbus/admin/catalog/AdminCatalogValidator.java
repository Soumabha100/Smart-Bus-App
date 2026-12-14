package com.smartbus.admin.catalog;

import com.smartbus.admin.catalog.AdminCatalogDtos.ComposeServiceRequest;
import com.smartbus.admin.catalog.AdminCatalogDtos.RouteStopInput;
import com.smartbus.admin.web.AdminExceptionHandler.AdminValidationException;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Component
public class AdminCatalogValidator {

    private static final Set<String> VALID_SERVICE_TYPES = Set.of("Government", "Private");
    private static final Set<String> VALID_VERIFICATION_STATUSES = Set.of("VERIFIED", "PARTIAL", "DIRECTORY_ONLY", "UNVERIFIED");

    public void validateComposeService(ComposeServiceRequest req, boolean isEdit) {
        Map<String, String> errors = new LinkedHashMap<>();

        if (req.createNewOperator()) {
            if (req.newOperator() == null) {
                errors.put("newOperator", "Operator details are required when creating a new operator.");
            } else {
                requireText(req.newOperator().operatorName(), "newOperator.operatorName", 200, errors);
                if (!VALID_SERVICE_TYPES.contains(safeTrim(req.newOperator().serviceType()))) {
                    errors.put("newOperator.serviceType", "Service type must be Government or Private.");
                }
            }
        } else {
            requireText(req.existingOperatorId(), "existingOperatorId", 64, errors);
        }

        if (req.createNewRoute() || req.copySharedRoute() || (req.routeDraft() != null && isEdit)) {
            if (req.routeDraft() == null) {
                errors.put("routeDraft", "Route details are required.");
            } else {
                requireText(req.routeDraft().publicRouteNumber(), "routeDraft.publicRouteNumber", 64, errors);
                requireText(req.routeDraft().direction(), "routeDraft.direction", 16, errors);
                requireText(req.routeDraft().serviceCategory(), "routeDraft.serviceCategory", 80, errors);
                requireText(req.routeDraft().originStopId(), "routeDraft.originStopId", 80, errors);
                requireText(req.routeDraft().destinationStopId(), "routeDraft.destinationStopId", 80, errors);
                if (!VALID_VERIFICATION_STATUSES.contains(safeTrim(req.routeDraft().verificationStatus()))) {
                    errors.put("routeDraft.verificationStatus", "Verification status must be VERIFIED, PARTIAL, DIRECTORY_ONLY, or UNVERIFIED.");
                }
            }
        } else {
            requireText(req.existingRouteId(), "existingRouteId", 80, errors);
        }

        if (req.inlineNewStops() != null) {
            for (int i = 0; i < req.inlineNewStops().size(); i++) {
                var s = req.inlineNewStops().get(i);
                String prefix = "inlineNewStops[" + i + "].";
                requireText(s.stopName(), prefix + "stopName", 160, errors);
                requireText(s.locality(), prefix + "locality", 160, errors);
                requireText(s.district(), prefix + "district", 120, errors);
                validateCoordinates(s.latitude(), s.longitude(), prefix, errors);
            }
        }

        if (req.replaceRouteStops() && req.routeStops() != null && !req.routeStops().isEmpty()) {
            validateRouteStopsList(req.routeStops(), errors);
        }

        requireText(req.publishedBusName(), "publishedBusName", 220, errors);
        requireText(req.coachType(), "coachType", 120, errors);
        requireText(req.seatType(), "seatType", 32, errors);
        requireText(req.calendarId(), "calendarId", 32, errors);
        parseLocalTime(req.firstDeparture(), "firstDeparture", errors);
        parseLocalTime(req.lastDeparture(), "lastDeparture", errors);

        if (req.frequencyMinMinutes() <= 0) {
            errors.put("frequencyMinMinutes", "Frequency must be greater than 0 minutes.");
        }
        if (req.typicalDurationMinutes() <= 0) {
            errors.put("typicalDurationMinutes", "Typical duration must be greater than 0 minutes.");
        }
        if (req.minFareInr() < 0) {
            errors.put("minFareInr", "Minimum fare cannot be negative.");
        }
        if (!VALID_VERIFICATION_STATUSES.contains(safeTrim(req.verificationStatus()))) {
            errors.put("verificationStatus", "Verification status must be VERIFIED, PARTIAL, DIRECTORY_ONLY, or UNVERIFIED.");
        }

        if (!errors.isEmpty()) {
            throw new AdminValidationException("Bus service details failed validation.", errors);
        }
    }

    public void validateRouteStopsList(List<RouteStopInput> stops, Map<String, String> errors) {
        Set<Integer> sequences = new HashSet<>();
        for (int i = 0; i < stops.size(); i++) {
            RouteStopInput stop = stops.get(i);
            if (stop.stopSequence() < 1) {
                errors.put("routeStops[" + i + "].stopSequence", "Stop sequence must be >= 1.");
            }
            if (!sequences.add(stop.stopSequence())) {
                errors.put("routeStops[" + i + "].stopSequence", "Duplicate stop sequence " + stop.stopSequence() + ".");
            }
            requireText(stop.stopId(), "routeStops[" + i + "].stopId", 80, errors);
        }
    }

    public void validateCoordinates(BigDecimal lat, BigDecimal lng, String prefix, Map<String, String> errors) {
        if (lat == null || lat.compareTo(BigDecimal.valueOf(-90)) < 0 || lat.compareTo(BigDecimal.valueOf(90)) > 0) {
            errors.put(prefix + "latitude", "Latitude must be between -90 and 90.");
        }
        if (lng == null || lng.compareTo(BigDecimal.valueOf(-180)) < 0 || lng.compareTo(BigDecimal.valueOf(180)) > 0) {
            errors.put(prefix + "longitude", "Longitude must be between -180 and 180.");
        }
    }

    public LocalTime parseLocalTime(String raw, String field, Map<String, String> errors) {
        if (raw == null || raw.isBlank()) {
            errors.put(field, "Time is required (HH:mm or HH:mm:ss).");
            return null;
        }
        try {
            return LocalTime.parse(raw.trim());
        } catch (Exception ex) {
            errors.put(field, "Invalid time format; expected HH:mm or HH:mm:ss.");
            return null;
        }
    }

    public String allocateCollisionSafeId(String prefix, String candidateOrSeed, int maxLen) {
        String source = candidateOrSeed != null && !candidateOrSeed.isBlank()
            ? candidateOrSeed.trim().toUpperCase(Locale.ROOT)
            : UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        String slug = source.replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (slug.isEmpty()) {
            slug = UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
        }
        String suffix = "_" + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
        String full = prefix + slug;
        if (!full.startsWith(prefix + prefix)) {
            // keep normal prefix
        }
        int allowedBody = Math.max(4, maxLen - prefix.length() - suffix.length());
        if (slug.length() > allowedBody) {
            slug = slug.substring(0, allowedBody);
        }
        return prefix + slug + suffix;
    }

    public void requireText(String val, String field, int maxLen, Map<String, String> errors) {
        if (val == null || val.isBlank()) {
            errors.put(field, "This field is required.");
            return;
        }
        if (val.trim().length() > maxLen) {
            errors.put(field, "Exceeds maximum length of " + maxLen + " characters.");
        }
    }

    public String safeTrim(String val) {
        return val == null ? "" : val.trim();
    }
}
