package com.smartbus.admin;

import com.smartbus.admin.audit.AdminAuditService;
import com.smartbus.admin.auth.AdminAuthService;
import com.smartbus.admin.auth.AdminPrincipal;
import com.smartbus.admin.auth.AdminRole;
import com.smartbus.admin.catalog.AdminCatalogResourceService;
import com.smartbus.admin.catalog.AdminCatalogValidator;
import com.smartbus.admin.catalog.CatalogResource;
import com.smartbus.admin.checks.AdminDataChecksService;
import com.smartbus.admin.checks.AdminIntegrityDtos.DataCheckDto;
import com.smartbus.admin.customfields.AdminCustomFieldService;
import com.smartbus.admin.revision.RevisionService;
import com.smartbus.admin.web.AdminExceptionHandler;
import com.smartbus.admin.web.AdminExceptionHandler.BlockedOperationException;
import com.smartbus.common.exception.ResourceNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminStopCityMappingTest {

    private NamedParameterJdbcTemplate jdbc;
    private RevisionService revisionService;
    private AdminAuditService auditService;
    private AdminAuthService authService;
    private AdminCatalogResourceService service;
    private AdminPrincipal owner;

    @BeforeEach
    void setUp() {
        jdbc = mock(NamedParameterJdbcTemplate.class);
        revisionService = mock(RevisionService.class);
        auditService = mock(AdminAuditService.class);
        authService = mock(AdminAuthService.class);
        AdminCustomFieldService customFieldService = mock(AdminCustomFieldService.class);
        service = new AdminCatalogResourceService(
            jdbc,
            new AdminCatalogValidator(),
            revisionService,
            auditService,
            customFieldService,
            authService
        );
        owner = new AdminPrincipal(
            UUID.randomUUID(),
            "owner_test",
            "Owner Test",
            AdminRole.OWNER,
            "jti",
            "local-dev"
        );
    }

    @Test
    @DisplayName("Composite stop-city key roundtrips cleanly and rejects malformed tokens")
    void compositeKeyRoundtripAndValidation() {
        String encoded = AdminCatalogResourceService.encodeCompositeStopCity("KTRS_04c2373cc4e50b95ae", "CITY_KOLKATA");
        String[] parts = AdminCatalogResourceService.parseCompositeStopCity(encoded);
        assertThat(parts).containsExactly("KTRS_04c2373cc4e50b95ae", "CITY_KOLKATA");

        assertThatThrownBy(() -> AdminCatalogResourceService.parseCompositeStopCity(""))
            .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> AdminCatalogResourceService.parseCompositeStopCity("not-valid-base64-key!"))
            .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("Duplicate or concurrent stop-city link throws 409 BlockedOperationException via ON CONFLICT")
    void duplicateStopCityLinkRejectedCleanly() {
        when(jdbc.queryForObject(
            argThat((String sql) -> sql != null && sql.contains("FROM public.bus_stops WHERE stop_id")),
            anyMap(),
            eq(Long.class)
        )).thenReturn(1L);
        when(jdbc.queryForObject(
            argThat((String sql) -> sql != null && sql.contains("FROM public.bus_cities WHERE city_id")),
            anyMap(),
            eq(Long.class)
        )).thenReturn(1L);
        when(jdbc.update(
            argThat((String sql) -> sql != null && sql.contains("ON CONFLICT (stop_id, city_id) DO NOTHING")),
            anyMap()
        )).thenReturn(0);

        assertThatThrownBy(() -> service.createRecord(
            CatalogResource.BUS_STOP_CITIES,
            Map.of("stop_id", "KTRS_04c2373cc4e50b95ae", "city_id", "CITY_KOLKATA"),
            owner,
            "corr-dup-1"
        ))
            .isInstanceOf(BlockedOperationException.class)
            .hasMessageContaining("already exists");
    }

    @Test
    @DisplayName("Valid multi-city stop link succeeds for same stop across distinct canonical cities")
    void multiCityStopAssociationSucceeds() {
        when(jdbc.queryForObject(
            argThat((String sql) -> sql != null && sql.contains("FROM public.bus_stops WHERE stop_id")),
            anyMap(),
            eq(Long.class)
        )).thenReturn(1L);
        when(jdbc.queryForObject(
            argThat((String sql) -> sql != null && sql.contains("FROM public.bus_cities WHERE city_id")),
            anyMap(),
            eq(Long.class)
        )).thenReturn(1L);
        when(jdbc.update(
            argThat((String sql) -> sql != null && sql.contains("ON CONFLICT (stop_id, city_id) DO NOTHING")),
            anyMap()
        )).thenReturn(1);
        when(jdbc.queryForList(
            argThat((String sql) -> sql != null && sql.contains("FROM public.bus_stop_cities WHERE stop_id = :sid AND city_id = :cid")),
            anyMap()
        )).thenReturn(List.of(Map.of("stop_id", "STP_AIRPORT", "city_id", "CITY_SALT_LAKE")));
        when(revisionService.currentRevision(eq("bus_stop_cities"), anyString())).thenReturn(1L);

        var created = service.createRecord(
            CatalogResource.BUS_STOP_CITIES,
            Map.of("stop_id", "STP_AIRPORT", "city_id", "CITY_SALT_LAKE"),
            owner,
            "corr-multi-1"
        );

        assertThat(created.key()).isEqualTo(
            AdminCatalogResourceService.encodeCompositeStopCity("STP_AIRPORT", "CITY_SALT_LAKE")
        );
        verify(auditService).recordCatalogMutation(
            eq("corr-multi-1"), eq(owner), eq("bus_stop_cities"), anyString(), eq("CREATE"),
            any(), any(), anyString()
        );
    }

    @Test
    @DisplayName("Duplicate canonical city name in same district throws BlockedOperationException")
    void duplicateCityInSameDistrictRejected() {
        when(jdbc.queryForObject(
            argThat((String sql) -> sql != null && sql.contains("FROM public.bus_cities") && sql.contains("LOWER(TRIM(city_name))")),
            anyMap(),
            eq(Integer.class)
        )).thenReturn(1);

        assertThatThrownBy(() -> service.createRecord(
            CatalogResource.BUS_CITIES,
            Map.of("city_name", "Asansol", "district", "Paschim Bardhaman", "state", "West Bengal"),
            owner,
            "corr-city-dup"
        ))
            .isInstanceOf(BlockedOperationException.class)
            .hasMessageContaining("already exists");
    }

    @Test
    @DisplayName("Unlinking a stop-city association removes only bus_stop_cities row and preserves master stop & city")
    void unlinkRemovesAssociationOnly() {
        String key = AdminCatalogResourceService.encodeCompositeStopCity("KTRS_04c2373cc4e50b95ae", "CITY_ASANSOL");
        when(jdbc.queryForList(
            argThat((String sql) -> sql != null && sql.contains("FROM public.bus_stop_cities WHERE stop_id = :sid AND city_id = :cid")),
            anyMap()
        )).thenReturn(List.of(Map.of("stop_id", "KTRS_04c2373cc4e50b95ae", "city_id", "CITY_ASANSOL")));
        when(revisionService.currentRevision("bus_stop_cities", key)).thenReturn(1L);

        service.deleteRecord(
            CatalogResource.BUS_STOP_CITIES,
            key,
            1L,
            "valid-reauth",
            "Remove erroneous cross-district mapping",
            owner,
            "corr-unlink-1"
        );

        verify(authService).verifyAndConsumeReauthToken(owner, "valid-reauth", "DELETE:bus_stop_cities", key);
        verify(jdbc).update(
            eq("DELETE FROM public.bus_stop_cities WHERE stop_id = :sid AND city_id = :cid"),
            eq(Map.of("sid", "KTRS_04c2373cc4e50b95ae", "cid", "CITY_ASANSOL"))
        );
        verify(jdbc, never()).update(argThat((String sql) -> sql != null && sql.contains("DELETE FROM public.bus_stops")), anyMap());
        verify(jdbc, never()).update(argThat((String sql) -> sql != null && sql.contains("DELETE FROM public.bus_cities")), anyMap());
        verify(jdbc, never()).update(argThat((String sql) -> sql != null && sql.contains("DELETE FROM public.bus_routes")), anyMap());
    }

    @Test
    @DisplayName("AdminExceptionHandler maps database uniqueness violations to 409 Conflict")
    void exceptionHandlerMapsDataIntegrityViolationToConflict() {
        AdminExceptionHandler handler = new AdminExceptionHandler();
        HttpServletRequest req = mock(HttpServletRequest.class);
        when(req.getAttribute("adminCorrelationId")).thenReturn("corr-409");

        var resp = handler.handleDataIntegrity(new DuplicateKeyException("duplicate key"), req);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(resp.getBody()).isNotNull();
        assertThat(resp.getBody().status()).isEqualTo(409);
    }

    @Test
    @DisplayName("AdminDataChecksService includes cross-district city mapping audit check")
    void dataChecksIncludesCrossDistrictCityMappingsCheck() {
        NamedParameterJdbcTemplate checkJdbc = mock(NamedParameterJdbcTemplate.class);
        when(checkJdbc.queryForObject(anyString(), anyMap(), eq(Long.class))).thenReturn(0L);
        when(checkJdbc.queryForList(anyString(), anyMap())).thenReturn(List.of());
        when(checkJdbc.query(anyString(), anyMap(), any(RowMapper.class))).thenReturn(List.of());

        AdminDataChecksService checksService = new AdminDataChecksService(checkJdbc);
        var report = checksService.runAllChecks();

        assertThat(report.checks())
            .extracting(DataCheckDto::id)
            .contains("cross-district-city-mappings", "stops-unmapped-to-city");
    }
}
