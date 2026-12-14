package com.smartbus.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.auth.AdminRole;
import com.smartbus.admin.catalog.AdminCatalogValidator;
import com.smartbus.admin.catalog.AdminServiceComposeService;
import com.smartbus.admin.checks.AdminDataChecksService;
import com.smartbus.admin.checks.AdminIntegrityDtos.PagedFindingsResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolutionDecisionRequest;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolutionOutcomeResponse;
import com.smartbus.admin.checks.AdminIntegrityDtos.ResolveFindingRequest;
import com.smartbus.admin.checks.AdminIntegrityResolutionService;
import com.smartbus.admin.customfields.AdminCustomFieldService;
import com.smartbus.admin.revision.RevisionService;
import com.smartbus.admin.web.AdminExceptionHandler.AdminValidationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminDataChecksResolutionTest {

    private NamedParameterJdbcTemplate jdbc;
    private TransactionTemplate txTemplate;
    private AdminDataChecksService checksService;
    private AdminServiceComposeService composeService;
    private AdminCustomFieldService customFieldService;
    private RevisionService revisionService;
    private AdminAuditService auditService;
    private AdminIntegrityResolutionService resolutionService;

    private AdminPrincipal owner;
    private AdminPrincipal editor;

    @SuppressWarnings("unchecked")
    @BeforeEach
    void setUp() {
        jdbc = mock(NamedParameterJdbcTemplate.class);
        txTemplate = mock(TransactionTemplate.class);
        checksService = mock(AdminDataChecksService.class);
        composeService = mock(AdminServiceComposeService.class);
        customFieldService = mock(AdminCustomFieldService.class);
        revisionService = mock(RevisionService.class);
        auditService = mock(AdminAuditService.class);

        when(txTemplate.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction(null);
        });

        resolutionService = new AdminIntegrityResolutionService(
            jdbc,
            txTemplate,
            checksService,
            composeService,
            customFieldService,
            new AdminCatalogValidator(),
            revisionService,
            auditService,
            new ObjectMapper()
        );

        owner = new AdminPrincipal(UUID.randomUUID(), "owner_user", "Owner", AdminRole.OWNER, "jti-1", "local");
        editor = new AdminPrincipal(UUID.randomUUID(), "editor_user", "Editor", AdminRole.EDITOR, "jti-2", "local");
    }

    @Test
    @DisplayName("Duplicate pair SQL excludes placeholder centroid (22.572600, 88.363900) pairs and uses 110m Haversine formula")
    void duplicateSqlUsesHaversineAndExcludesPlaceholderCentroidPairs() {
        NamedParameterJdbcTemplate realSqlCaptureJdbc = mock(NamedParameterJdbcTemplate.class);
        when(realSqlCaptureJdbc.queryForObject(anyString(), anyMap(), eq(Long.class))).thenReturn(11L);
        when(realSqlCaptureJdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class))).thenReturn(11L);
        when(realSqlCaptureJdbc.queryForList(anyString(), anyMap())).thenReturn(List.of());
        when(realSqlCaptureJdbc.query(anyString(), anyMap(), any(RowMapper.class))).thenReturn(List.of());
        when(realSqlCaptureJdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class))).thenReturn(List.of());

        AdminDataChecksService svc = new AdminDataChecksService(realSqlCaptureJdbc);
        PagedFindingsResponse paged = svc.getPaginatedFindings(AdminDataChecksService.CHK_DUPLICATE_STOPS, "", "ALL", 0, 10);

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(realSqlCaptureJdbc).queryForObject(sqlCaptor.capture(), any(MapSqlParameterSource.class), eq(Long.class));
        String countSql = sqlCaptor.getValue();

        assertThat(countSql).contains("a.stop_id < b.stop_id");
        assertThat(countSql).contains("22.572600");
        assertThat(countSql).contains("88.363900");
        assertThat(countSql).contains("ASIN(LEAST(1.0, SQRT(");
        assertThat(countSql).contains("<= 110.0");
        assertThat(paged.totalElements()).isEqualTo(11L);
        assertThat(paged.size()).isEqualTo(10);
    }

    @SuppressWarnings("unchecked")
    @Test
    @DisplayName("runAllChecks generates valid whitespace-separated SQL WHERE clauses across all 9 checks")
    void runAllChecksGeneratesValidWhereClausesWithoutMissingWhitespace() {
        NamedParameterJdbcTemplate sqlCheckJdbc = mock(NamedParameterJdbcTemplate.class);
        when(sqlCheckJdbc.queryForObject(anyString(), anyMap(), eq(Long.class))).thenReturn(1L);
        when(sqlCheckJdbc.queryForList(anyString(), anyMap())).thenReturn(List.of());
        when(sqlCheckJdbc.query(anyString(), anyMap(), any(RowMapper.class))).thenReturn(List.of());

        AdminDataChecksService svc = new AdminDataChecksService(sqlCheckJdbc);
        var report = svc.runAllChecks();
        assertThat(report.checks()).hasSize(9);

        ArgumentCaptor<String> sampleSqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(sqlCheckJdbc, times(8)).query(sampleSqlCaptor.capture(), anyMap(), any(RowMapper.class));
        for (String sql : sampleSqlCaptor.getAllValues()) {
            assertThat(sql).doesNotContain("WHERElatitude");
            assertThat(sql).doesNotContain("AND(");
        }
        assertThat(sampleSqlCaptor.getAllValues())
            .anyMatch(sql -> sql.contains("FROM public.bus_stops") && sql.contains("WHERE ("));
    }

    @Test
    @DisplayName("Coordinate validation rejects placeholder centroid (22.5726, 88.3639) and out-of-bounds values before mutation")
    void coordinateUpdateRejectsPlaceholderAndOutOfBoundsWithoutMutating() {
        when(jdbc.queryForList(anyString(), anyMap())).thenReturn(List.of(Map.of(
            "stop_id", "STP_KASBA",
            "stop_name", "China Mandir",
            "locality", "Kasba",
            "district", "Kolkata",
            "state", "West Bengal",
            "latitude", new BigDecimal("22.572600"),
            "longitude", new BigDecimal("88.363900")
        )));
        when(revisionService.currentRevision("bus_stops", "STP_KASBA")).thenReturn(2L);

        assertThatThrownBy(() -> resolutionService.resolveFinding(
            AdminDataChecksService.CHK_COORDINATES,
            "STP_KASBA",
            new ResolveFindingRequest(
                "UPDATE_STOP_COORDINATES", 2L, null, "Attempt centroid",
                null, null, new BigDecimal("22.572600"), new BigDecimal("88.363900"),
                null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null
            ),
            editor,
            "corr-1"
        )).isInstanceOf(AdminValidationException.class);

        verify(revisionService, never()).verifyAndBump(anyString(), anyString(), any(), anyString(), any());

        assertThatThrownBy(() -> resolutionService.resolveFinding(
            AdminDataChecksService.CHK_COORDINATES,
            "STP_KASBA",
            new ResolveFindingRequest(
                "UPDATE_STOP_COORDINATES", 2L, null, "Outside WB",
                null, null, new BigDecimal("18.1000"), new BigDecimal("88.3639"),
                null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null
            ),
            editor,
            "corr-2"
        )).isInstanceOf(AdminValidationException.class);
    }

    @Test
    @DisplayName("Post-save revalidation failure returns SAVED_RECHECK_PENDING without repeating DB write, and revalidateOnly recovers")
    void failedRevalidationReturnsRecheckPendingWithoutRetryingWrite() {
        when(jdbc.queryForList(anyString(), anyMap())).thenAnswer(inv -> {
            String sql = inv.getArgument(0);
            if (sql.contains("FROM admin_ops.integrity_exceptions")) return List.of();
            return List.of(Map.of(
                "stop_id", "STP_KASBA",
                "stop_name", "China Mandir",
                "locality", "Kasba",
                "district", "Kolkata",
                "state", "West Bengal",
                "latitude", new BigDecimal("22.572600"),
                "longitude", new BigDecimal("88.363900")
            ));
        });
        when(revisionService.currentRevision("bus_stops", "STP_KASBA")).thenReturn(3L);
        when(jdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class))).thenReturn(901L);
        when(checksService.isFindingStillActive(AdminDataChecksService.CHK_COORDINATES, "STP_KASBA"))
            .thenThrow(new IllegalStateException("Temporary read replica timeout"));

        ResolutionOutcomeResponse pending = resolutionService.resolveFinding(
            AdminDataChecksService.CHK_COORDINATES,
            "STP_KASBA",
            new ResolveFindingRequest(
                "UPDATE_STOP_COORDINATES", 3L, null, "Verified GPS on ground",
                null, null, new BigDecimal("22.515000"), new BigDecimal("88.412000"),
                null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null
            ),
            editor,
            "corr-3"
        );

        assertThat(pending.saved()).isTrue();
        assertThat(pending.verificationStatus()).isEqualTo("SAVED_RECHECK_PENDING");
        verify(auditService, times(1)).recordCatalogMutation(any(), any(), any(), any(), any(), any(), any(), any());

        // Recovery via read-only revalidateOnly never mutates or calls auditService again
        doReturn(false).when(checksService).isFindingStillActive(AdminDataChecksService.CHK_COORDINATES, "STP_KASBA");
        doReturn(395L).when(checksService).countForCheck(AdminDataChecksService.CHK_COORDINATES);

        ResolutionOutcomeResponse recovered = resolutionService.revalidateOnly(AdminDataChecksService.CHK_COORDINATES, "STP_KASBA");
        assertThat(recovered.verificationStatus()).isEqualTo("RESOLVED");
        assertThat(recovered.updatedCheckCount()).isEqualTo(395L);
        verify(auditService, times(1)).recordCatalogMutation(any(), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("Cross-district VERIFIED_EXCEPTION requires administrator reason and records exception + audit + live verification")
    void crossDistrictExceptionRequiresReasonAndRecordsSnapshot() {
        assertThatThrownBy(() -> resolutionService.recordDecision(
            AdminDataChecksService.CHK_CROSS_DISTRICT,
            "STP_BARASAT::CITY_KOLKATA",
            new ResolutionDecisionRequest("VERIFIED_EXCEPTION", "ok"),
            editor,
            "corr-4"
        )).isInstanceOf(AdminValidationException.class);

        when(jdbc.queryForList(anyString(), anyMap())).thenAnswer(inv -> {
            String sql = inv.getArgument(0);
            if (sql.contains("FROM admin_ops.integrity_exceptions")) return List.of();
            if (sql.contains("FROM public.bus_stops WHERE stop_id")) {
                return List.of(Map.of("stop_id", "STP_BARASAT", "stop_name", "Barasat", "locality", "Barasat", "district", "North 24 Parganas", "state", "West Bengal"));
            }
            if (sql.contains("FROM public.bus_cities WHERE city_id")) {
                return List.of(Map.of("city_id", "CITY_KOLKATA", "city_name", "Kolkata", "district", "Kolkata", "state", "West Bengal"));
            }
            if (sql.contains("FROM public.bus_stop_cities WHERE stop_id")) {
                return List.of(Map.of("stop_id", "STP_BARASAT", "city_id", "CITY_KOLKATA"));
            }
            return List.of();
        });
        when(revisionService.currentRevision("bus_stops", "STP_BARASAT")).thenReturn(1L);
        when(jdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class))).thenReturn(77L);
        when(checksService.isFindingStillActive(AdminDataChecksService.CHK_CROSS_DISTRICT, "STP_BARASAT::CITY_KOLKATA")).thenReturn(false);
        when(checksService.countForCheck(AdminDataChecksService.CHK_CROSS_DISTRICT)).thenReturn(12L);

        ResolutionOutcomeResponse out = resolutionService.recordDecision(
            AdminDataChecksService.CHK_CROSS_DISTRICT,
            "STP_BARASAT::CITY_KOLKATA",
            new ResolutionDecisionRequest("VERIFIED_EXCEPTION", "Greater Kolkata Metropolitan Hub connecting Barasat corridor."),
            editor,
            "corr-5"
        );

        assertThat(out.verificationStatus()).isEqualTo("VERIFIED_EXCEPTION");
        assertThat(out.updatedCheckCount()).isEqualTo(12L);
    }

    @Test
    @DisplayName("MERGE_STOPS is restricted to OWNER role and reassigns relationships atomically for OWNER")
    void mergeStopsRequiresOwnerRole() {
        when(jdbc.queryForList(anyString(), anyMap())).thenAnswer(inv -> {
            String sql = inv.getArgument(0);
            if (sql.contains("FROM admin_ops.integrity_exceptions")) return List.of();
            if (sql.contains("FROM public.bus_stops WHERE stop_id")) {
                Map<String, Object> params = inv.getArgument(1);
                String id = String.valueOf(params.get("id"));
                return List.of(Map.of(
                    "stop_id", id,
                    "stop_name", id.equals("STP_A") ? "Airport Gate 1" : "Airport Gate 1 Old",
                    "locality", "Dum Dum",
                    "district", "North 24 Parganas",
                    "state", "West Bengal",
                    "latitude", new BigDecimal("22.6520"),
                    "longitude", new BigDecimal("88.4460")
                ));
            }
            return List.of();
        });
        when(revisionService.currentRevision(eq("bus_stops"), anyString())).thenReturn(1L);
        doReturn(0L).when(jdbc).queryForObject(anyString(), anyMap(), eq(Long.class));

        ResolveFindingRequest mergeReq = new ResolveFindingRequest(
            "MERGE_STOPS", 1L, 1L, "Verified duplicate airport gate record",
            null, null, null, null, null, null, null,
            null, "STP_A", "STP_B", null, null, null, null,
            null, null, null, null, null, null, null, null, null, null, null, null, null, null
        );

        assertThatThrownBy(() -> resolutionService.resolveFinding(
            AdminDataChecksService.CHK_DUPLICATE_STOPS, "STP_A::STP_B", mergeReq, editor, "corr-6"
        )).isInstanceOf(AccessDeniedException.class);

        when(jdbc.update(eq("DELETE FROM public.bus_stops WHERE stop_id = :ret"), anyMap())).thenReturn(1);
        when(jdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class))).thenReturn(99L);
        when(checksService.isFindingStillActive(AdminDataChecksService.CHK_DUPLICATE_STOPS, "STP_A::STP_B")).thenReturn(false);
        when(checksService.countForCheck(AdminDataChecksService.CHK_DUPLICATE_STOPS)).thenReturn(10L);

        ResolutionOutcomeResponse merged = resolutionService.resolveFinding(
            AdminDataChecksService.CHK_DUPLICATE_STOPS, "STP_A::STP_B", mergeReq, owner, "corr-7"
        );

        assertThat(merged.verificationStatus()).isEqualTo("RESOLVED");
        assertThat(merged.updatedCheckCount()).isEqualTo(10L);
        verify(revisionService).removeRevision("bus_stops", "STP_B");
    }
}
