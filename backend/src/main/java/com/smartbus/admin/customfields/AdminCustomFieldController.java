package com.smartbus.admin.customfields;

import com.smartbus.admin.auth.AdminAuthenticationFilter;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.customfields.AdminCustomFieldService.CreateFieldDefinitionRequest;
import com.smartbus.admin.customfields.AdminCustomFieldService.CustomFieldDefinitionDto;
import com.smartbus.admin.customfields.AdminCustomFieldService.UpdateFieldDefinitionRequest;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/admin/field-definitions")
public class AdminCustomFieldController {

    private final AdminCustomFieldService customFieldService;

    public AdminCustomFieldController(AdminCustomFieldService customFieldService) {
        this.customFieldService = customFieldService;
    }

    @GetMapping
    public ResponseEntity<List<CustomFieldDefinitionDto>> listDefinitions(
        @RequestParam(required = false) String resource
    ) {
        return ResponseEntity.ok(customFieldService.listDefinitions(resource));
    }

    @PostMapping
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<CustomFieldDefinitionDto> createDefinition(
        @RequestBody CreateFieldDefinitionRequest req,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(customFieldService.createDefinition(req, actor, corr));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<CustomFieldDefinitionDto> updateDefinition(
        @PathVariable String id,
        @RequestBody UpdateFieldDefinitionRequest req,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.ok(customFieldService.updateDefinition(id, req, actor, corr));
    }
}
