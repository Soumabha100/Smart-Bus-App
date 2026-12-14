package com.smartbus.admin.schema;

import com.smartbus.admin.auth.AdminAuthenticationFilter;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.schema.AdminSchemaDraftService.CreateSchemaDraftRequest;
import com.smartbus.admin.schema.AdminSchemaDraftService.SchemaDraftDto;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.List;

@RestController
@RequestMapping("/api/v1/admin/schema/drafts")
@PreAuthorize("hasRole('OWNER')")
public class AdminSchemaDraftController {

    private final AdminSchemaDraftService draftService;

    public AdminSchemaDraftController(AdminSchemaDraftService draftService) {
        this.draftService = draftService;
    }

    @GetMapping
    public ResponseEntity<List<SchemaDraftDto>> listDrafts() {
        return ResponseEntity.ok(draftService.listDrafts());
    }

    @GetMapping("/{id}")
    public ResponseEntity<SchemaDraftDto> getDraft(@PathVariable String id) {
        return ResponseEntity.ok(draftService.getDraft(id));
    }

    @PostMapping
    public ResponseEntity<SchemaDraftDto> createDraft(
        @RequestBody CreateSchemaDraftRequest req,
        @RequestHeader(value = "X-Admin-Reauth", required = false) String reauthToken,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(draftService.createDraft(req, actor, reauthToken, corr));
    }

    @GetMapping("/{id}/export")
    public ResponseEntity<byte[]> exportSql(
        @PathVariable String id,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        SchemaDraftDto draft = draftService.exportDraft(id, actor, corr);
        String filename = draft.migrationFilename().replaceAll("[^A-Za-z0-9._-]", "_");
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
            .contentType(MediaType.TEXT_PLAIN)
            .body(draft.sqlPreview().getBytes(StandardCharsets.UTF_8));
    }

    @PostMapping("/{id}/verify-db")
    public ResponseEntity<SchemaDraftDto> verifyDb(
        @PathVariable String id,
        @RequestHeader(value = "X-Admin-Reauth", required = false) String reauthToken,
        @AuthenticationPrincipal AdminPrincipal actor,
        HttpServletRequest httpReq
    ) {
        String corr = String.valueOf(httpReq.getAttribute(AdminAuthenticationFilter.CORRELATION_ATTR));
        return ResponseEntity.ok(draftService.verifyInDatabase(id, actor, reauthToken, corr));
    }
}
