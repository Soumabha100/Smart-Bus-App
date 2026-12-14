package com.smartbus.admin.checks;

import com.smartbus.admin.auth.AdminAuthenticationFilter;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.checks.AdminIntegrityDtos.DataChecksReportDto;
import com.smartbus.admin.checks.AdminIntegrityDtos.FindingDetailResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.PagedFindingsResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.PagedResolutionHistoryResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolutionDecisionRequest;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolutionOutcomeResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolveFindingRequest;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/checks")
public class AdminDataChecksController {

    private final AdminDataChecksService dataChecksService;
    private final AdminIntegrityResolutionService resolutionService;

    public AdminDataChecksController(
        AdminDataChecksService dataChecksService,
        AdminIntegrityResolutionService resolutionService
    ) {
        this.dataChecksService = dataChecksService;
        this.resolutionService = resolutionService;
    }

    @GetMapping
    public ResponseEntity<DataChecksReportDto> runChecks() {
        return ResponseEntity.ok(dataChecksService.runAllChecks());
    }

    @GetMapping("/history")
    public ResponseEntity<PagedResolutionHistoryResponse> listHistory(
        @RequestParam(required = false) String checkId,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(resolutionService.listHistory(checkId, page, size));
    }

    @GetMapping("/{checkId}/findings")
    public ResponseEntity<PagedFindingsResponse> listFindings(
        @PathVariable String checkId,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) String status,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "10") int size
    ) {
        return ResponseEntity.ok(dataChecksService.getPaginatedFindings(checkId, q, status, page, size));
    }

    @GetMapping("/{checkId}/finding")
    public ResponseEntity<FindingDetailResponse> getFindingDetail(
        @PathVariable String checkId,
        @RequestParam String findingKey,
        @AuthenticationPrincipal AdminPrincipal actor
    ) {
        return ResponseEntity.ok(resolutionService.getFindingDetail(checkId, findingKey, actor));
    }

    @PostMapping("/{checkId}/finding/decision")
    public ResponseEntity<ResolutionOutcomeResponse> recordDecision(
        @PathVariable String checkId,
        @RequestParam String findingKey,
        @RequestBody ResolutionDecisionRequest req,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.ok(resolutionService.recordDecision(checkId, findingKey, req, actor, corr));
    }

    @PostMapping("/{checkId}/finding/resolve")
    public ResponseEntity<ResolutionOutcomeResponse> resolveFinding(
        @PathVariable String checkId,
        @RequestParam String findingKey,
        @RequestBody ResolveFindingRequest req,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.ok(resolutionService.resolveFinding(checkId, findingKey, req, actor, corr));
    }

    @PostMapping("/{checkId}/finding/revalidate")
    public ResponseEntity<ResolutionOutcomeResponse> revalidateFinding(
        @PathVariable String checkId,
        @RequestParam String findingKey
    ) {
        return ResponseEntity.ok(resolutionService.revalidateOnly(checkId, findingKey));
    }
}
