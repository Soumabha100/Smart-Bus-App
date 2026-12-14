package com.smartbus.admin.catalog;

import com.smartbus.admin.auth.AdminAuthenticationFilter;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.catalog.AdminCatalogDtos.DeleteImpactResponse;
import com.smartbus.admin.catalog.AdminCatalogDtos.PagedResourceResponse;
import com.smartbus.admin.catalog.AdminCatalogDtos.ResourceMetadataDto;
import com.smartbus.admin.catalog.AdminCatalogDtos.ResourceRecordResponse;
import com.smartbus.common.exception.ResourceNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminCatalogController {

    private final AdminMetadataService metadataService;
    private final AdminCatalogResourceService resourceService;

    public AdminCatalogController(
        AdminMetadataService metadataService,
        AdminCatalogResourceService resourceService
    ) {
        this.metadataService = metadataService;
        this.resourceService = resourceService;
    }

    @GetMapping("/metadata")
    public ResponseEntity<List<ResourceMetadataDto>> listMetadata() {
        return ResponseEntity.ok(metadataService.listAllMetadata());
    }

    @GetMapping("/metadata/{resource}")
    public ResponseEntity<ResourceMetadataDto> getResourceMetadata(@PathVariable String resource) {
        CatalogResource res = resolveResource(resource);
        return ResponseEntity.ok(metadataService.getMetadata(res));
    }

    @GetMapping("/{resource}")
    public ResponseEntity<PagedResourceResponse> listPaged(
        @PathVariable String resource,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) String serviceType,
        @RequestParam(required = false) Boolean isAc,
        @RequestParam(required = false) String district,
        @RequestParam(required = false) String routeId,
        @RequestParam(required = false) String stopId,
        @RequestParam(required = false) String cityId,
        @RequestParam(required = false) String operatorId,
        @RequestParam(required = false) String sortBy,
        @RequestParam(required = false) String sortDir,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size
    ) {
        CatalogResource res = resolveResource(resource);
        return ResponseEntity.ok(resourceService.listPaged(
            res, q, serviceType, isAc, district, routeId, stopId, cityId, operatorId, sortBy, sortDir, page, size
        ));
    }

    @GetMapping("/{resource}/{key}")
    public ResponseEntity<ResourceRecordResponse> getDetail(
        @PathVariable String resource,
        @PathVariable String key
    ) {
        CatalogResource res = resolveResource(resource);
        return ResponseEntity.ok(resourceService.getDetail(res, key));
    }

    @PostMapping("/{resource}")
    public ResponseEntity<ResourceRecordResponse> createRecord(
        @PathVariable String resource,
        @RequestBody Map<String, Object> payload,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        CatalogResource res = resolveResource(resource);
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(resourceService.createRecord(res, payload, actor, corr));
    }

    @PatchMapping("/{resource}/{key}")
    public ResponseEntity<ResourceRecordResponse> updateRecord(
        @PathVariable String resource,
        @PathVariable String key,
        @RequestHeader(value = "If-Match", required = false) String ifMatch,
        @RequestBody Map<String, Object> payload,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        CatalogResource res = resolveResource(resource);
        Long expectedRev = parseExpectedRevision(payload, ifMatch);
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.ok(resourceService.updateRecord(res, key, expectedRev, payload, actor, corr));
    }

    @GetMapping("/{resource}/{key}/impact")
    public ResponseEntity<DeleteImpactResponse> previewImpact(
        @PathVariable String resource,
        @PathVariable String key
    ) {
        CatalogResource res = resolveResource(resource);
        return ResponseEntity.ok(resourceService.previewDeleteImpact(res, key));
    }

    @DeleteMapping("/{resource}/{key}")
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<Map<String, String>> deleteRecord(
        @PathVariable String resource,
        @PathVariable String key,
        @RequestHeader(value = "If-Match", required = false) String ifMatch,
        @RequestHeader(value = "X-Admin-Reauth", required = false) String reauthToken,
        @RequestParam(required = false) String reason,
        @RequestParam(required = false) Long expectedRevision,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        CatalogResource res = resolveResource(resource);
        Long effectiveRev = expectedRevision != null ? expectedRevision : parseHeaderRev(ifMatch);
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        resourceService.deleteRecord(res, key, effectiveRev, reauthToken, reason, actor, corr);
        return ResponseEntity.ok(Map.of("status", "deleted", "resource", res.getResourceName(), "key", key));
    }

    private CatalogResource resolveResource(String resource) {
        return CatalogResource.fromPath(resource)
            .orElseThrow(() -> new ResourceNotFoundException("Unknown catalog resource: " + resource));
    }

    private Long parseExpectedRevision(Map<String, Object> payload, String ifMatch) {
        Object raw = payload.get("expectedRevision");
        if (raw instanceof Number n) return n.longValue();
        if (raw instanceof String s && !s.isBlank()) {
            try { return Long.parseLong(s.trim()); } catch (NumberFormatException ignored) {}
        }
        return parseHeaderRev(ifMatch);
    }

    private Long parseHeaderRev(String ifMatch) {
        if (ifMatch == null || ifMatch.isBlank()) return null;
        try {
            return Long.parseLong(ifMatch.replace("\"", "").replace("W/", "").trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
