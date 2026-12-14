package com.smartbus.admin.web;

import com.smartbus.admin.auth.AdminAuthService;
import com.smartbus.admin.auth.LoginRateLimiter;
import com.smartbus.admin.revision.RevisionService;
import com.smartbus.common.exception.ResourceNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice(basePackages = "com.smartbus.admin")
public class AdminExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(AdminExceptionHandler.class);

    public record AdminErrorBody(
        int status,
        String error,
        String message,
        String correlationId,
        Map<String, String> fieldErrors,
        Long currentRevision,
        Object currentState,
        Instant timestamp
    ) {}

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<AdminErrorBody> handleValidation(MethodArgumentNotValidException ex, HttpServletRequest req) {
        Map<String, String> fields = new LinkedHashMap<>();
        for (FieldError fe : ex.getBindingResult().getFieldErrors()) {
            fields.put(fe.getField(), fe.getDefaultMessage());
        }
        return build(HttpStatus.BAD_REQUEST, "Validation Error", "One or more fields failed validation.", req, fields, null, null);
    }

    @ExceptionHandler(AdminValidationException.class)
    public ResponseEntity<AdminErrorBody> handleDomainValidation(AdminValidationException ex, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, "Validation Error", ex.getMessage(), req, ex.getFieldErrors(), null, null);
    }

    @ExceptionHandler(AdminAuthService.BadAdminCredentialsException.class)
    public ResponseEntity<AdminErrorBody> handleBadCreds(AdminAuthService.BadAdminCredentialsException ex, HttpServletRequest req) {
        return build(HttpStatus.UNAUTHORIZED, "Unauthorized", "Invalid username or password.", req, null, null, null);
    }

    @ExceptionHandler(AdminAuthService.ReauthRequiredException.class)
    public ResponseEntity<AdminErrorBody> handleReauth(AdminAuthService.ReauthRequiredException ex, HttpServletRequest req) {
        return build(HttpStatus.FORBIDDEN, "Reauthentication Required", ex.getMessage(), req, null, null, null);
    }

    @ExceptionHandler(LoginRateLimiter.TooManyAttemptsException.class)
    public ResponseEntity<AdminErrorBody> handleThrottle(LoginRateLimiter.TooManyAttemptsException ex, HttpServletRequest req) {
        return build(HttpStatus.TOO_MANY_REQUESTS, "Too Many Requests", ex.getMessage(), req, null, null, null);
    }

    @ExceptionHandler(RevisionService.ConflictException.class)
    public ResponseEntity<AdminErrorBody> handleConflict(RevisionService.ConflictException ex, HttpServletRequest req) {
        return build(HttpStatus.CONFLICT, "Conflict", ex.getMessage(), req, null, ex.getCurrentRevision(), ex.getCurrentState());
    }

    @ExceptionHandler(BlockedOperationException.class)
    public ResponseEntity<AdminErrorBody> handleBlocked(BlockedOperationException ex, HttpServletRequest req) {
        return build(HttpStatus.CONFLICT, "Conflict", ex.getMessage(), req, null, null, null);
    }

    @ExceptionHandler({DuplicateKeyException.class, DataIntegrityViolationException.class})
    public ResponseEntity<AdminErrorBody> handleDataIntegrity(DataIntegrityViolationException ex, HttpServletRequest req) {
        return build(HttpStatus.CONFLICT, "Conflict", "Record violates a uniqueness or referential integrity constraint.", req, null, null, null);
    }

    @ExceptionHandler({ResourceNotFoundException.class, NoResourceFoundException.class})
    public ResponseEntity<AdminErrorBody> handleNotFound(Exception ex, HttpServletRequest req) {
        String msg = ex instanceof NoResourceFoundException
            ? "Requested admin endpoint does not exist."
            : ex.getMessage();
        return build(HttpStatus.NOT_FOUND, "Not Found", msg, req, null, null, null);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<AdminErrorBody> handleAccessDenied(AccessDeniedException ex, HttpServletRequest req) {
        return build(HttpStatus.FORBIDDEN, "Forbidden", "You do not have permission for this operation.", req, null, null, null);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<AdminErrorBody> handleUnexpected(Exception ex, HttpServletRequest req) {
        log.error("Unexpected admin exception [corr={}]", req.getAttribute("adminCorrelationId"), ex);
        return build(HttpStatus.INTERNAL_SERVER_ERROR, "Internal Server Error", "Unexpected server error occurred.", req, null, null, null);
    }

    private ResponseEntity<AdminErrorBody> build(
        HttpStatus status,
        String error,
        String message,
        HttpServletRequest req,
        Map<String, String> fieldErrors,
        Long currentRevision,
        Object currentState
    ) {
        String corr = String.valueOf(req.getAttribute("adminCorrelationId"));
        return ResponseEntity.status(status).body(
            new AdminErrorBody(status.value(), error, message, corr, fieldErrors, currentRevision, currentState, Instant.now())
        );
    }

    public static class AdminValidationException extends RuntimeException {
        private final Map<String, String> fieldErrors;

        public AdminValidationException(String message, Map<String, String> fieldErrors) {
            super(message);
            this.fieldErrors = fieldErrors;
        }

        public Map<String, String> getFieldErrors() {
            return fieldErrors;
        }
    }

    public static class BlockedOperationException extends RuntimeException {
        public BlockedOperationException(String message) {
            super(message);
        }
    }
}
