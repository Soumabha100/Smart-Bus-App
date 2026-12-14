package com.smartbus.admin.catalog;

import com.smartbus.admin.auth.AdminAuthenticationFilter;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.catalog.AdminCatalogDtos.ComposeServiceRequest;
import com.smartbus.admin.catalog.AdminCatalogDtos.ComposeServiceResult;
import com.smartbus.admin.catalog.AdminCatalogDtos.DuplicateCheckMatch;
import com.smartbus.admin.catalog.AdminCatalogDtos.DuplicateCheckRequest;
import com.smartbus.admin.catalog.AdminCatalogDtos.ReplaceRouteStopsRequest;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminServiceComposeController {

    private final AdminServiceComposeService composeService;

    public AdminServiceComposeController(AdminServiceComposeService composeService) {
        this.composeService = composeService;
    }

    @PostMapping("/services/check-duplicates")
    public ResponseEntity<List<DuplicateCheckMatch>> checkBulkDuplicates(
        @RequestBody DuplicateCheckRequest request
    ) {
        return ResponseEntity.ok(composeService.checkBulkDuplicates(request));
    }

    @PostMapping("/services/compose")
    public ResponseEntity<ComposeServiceResult> createServiceComposite(
        @Valid @RequestBody ComposeServiceRequest request,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        ComposeServiceResult result = composeService.createServiceComposite(request, actor, corr);
        return ResponseEntity.status(HttpStatus.CREATED).body(result);
    }

    @PutMapping("/services/{routeId}/compose")
    public ResponseEntity<ComposeServiceResult> updateServiceComposite(
        @PathVariable String routeId,
        @RequestHeader(value = "If-Match", required = false) String ifMatch,
        @Valid @RequestBody ComposeServiceRequest request,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        ComposeServiceRequest effective = mergeRevisionHeader(request, ifMatch);
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.ok(composeService.updateServiceComposite(routeId, effective, actor, corr));
    }

    @PutMapping("/routes/{routeId}/stops")
    public ResponseEntity<Map<String, Object>> replaceRouteStops(
        @PathVariable String routeId,
        @RequestHeader(value = "If-Match", required = false) String ifMatch,
        @Valid @RequestBody ReplaceRouteStopsRequest request,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        Long expectedRev = request.expectedRouteRevision() != null
            ? request.expectedRouteRevision()
            : parseIfMatch(ifMatch);
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        List<Map<String, Object>> stops = composeService.replaceRouteStops(
            routeId, expectedRev, request.stops(), actor, corr
        );
        return ResponseEntity.ok(Map.of("routeId", routeId, "stops", stops));
    }

    private ComposeServiceRequest mergeRevisionHeader(ComposeServiceRequest req, String ifMatch) {
        if (req.expectedServiceRevision() != null || ifMatch == null) {
            return req;
        }
        Long rev = parseIfMatch(ifMatch);
        if (rev == null) return req;
        return new ComposeServiceRequest(
            rev, req.expectedRouteRevision(), req.createNewOperator(), req.newOperator(),
            req.existingOperatorId(), req.createNewRoute(), req.copySharedRoute(), req.existingRouteId(),
            req.routeDraft(), req.inlineNewStops(), req.replaceRouteStops(), req.routeStops(),
            req.publishedBusName(), req.coachType(), req.isAc(), req.seatType(), req.calendarId(),
            req.firstDeparture(), req.lastDeparture(), req.frequencyMinMinutes(),
            req.typicalDurationMinutes(), req.minFareInr(), req.sourceId(),
            req.verificationStatus(), req.customFields()
        );
    }

    private Long parseIfMatch(String header) {
        if (header == null || header.isBlank()) return null;
        String clean = header.replace("\"", "").replace("W/", "").trim();
        try {
            return Long.parseLong(clean);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
