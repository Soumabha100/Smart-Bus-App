package com.smartbus.admin.catalog;

import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.audit.AdminAuditService.PagedAuditResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/activity")
public class AdminActivityController {

    private final AdminAuditService auditService;

    public AdminActivityController(AdminAuditService auditService) {
        this.auditService = auditService;
    }

    @GetMapping
    public ResponseEntity<PagedAuditResponse> getActivity(
        @RequestParam(required = false) String actor,
        @RequestParam(required = false) String resource,
        @RequestParam(required = false) String date,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "25") int size
    ) {
        return ResponseEntity.ok(auditService.listEvents(actor, resource, date, page, size));
    }
}
