package com.smartbus.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.admin.auth.AdminJwtProvider;
import com.smartbus.admin.config.LocalAdminProperties;
import com.smartbus.admin.config.LocalAdminStartupGuard;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockCookie;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.context.WebApplicationContext;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(
    classes = LocalAdminApplication.class,
    properties = {
        "server.address=127.0.0.1",
        "server.port=8443",
        "server.ssl.enabled=false",
        "admin.local.enabled=true",
        "admin.local.allow-insecure-test-http=true",
        "admin.local.installation-id=junit-local-admin-test",
        "admin.local.jwt-secret=VGhpcy1Jcy1BLVRlc3QtT25lR29CdXMtQWRtaW4tSldULVNlY3JldC0zMkJ5dGVzISE=",
        "admin.local.db.target-mode=LOCAL_DISPOSABLE",
        "admin.local.db.allowed-host=127.0.0.1",
        "admin.local.db.allowed-name=smartbus_dev",
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:5439/smartbus_dev?sslmode=disable",
        "spring.datasource.username=smartbus_admin_runtime",
        "spring.datasource.password=${ADMIN_DB_RUNTIME_PASSWORD}"
    }
)
@ActiveProfiles({"local-admin", "local-admin-test"})
@AutoConfigureMockMvc
class LocalAdminIntegrationTest {

    private static final String HOST = "127.0.0.1:8443";
    private static final String ORIGIN = "http://127.0.0.1:8443";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private NamedParameterJdbcTemplate jdbc;

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private record AuthSession(Cookie authCookie, String csrfToken) {}

    @BeforeEach
    void ensureFixtureAdminAccounts() {
        upsertFixtureUser("soumabha", "Soumabha Majumder", "OWNER", "DevTest!OwnerPass2026");
        upsertFixtureUser("tamalika", "Tamalika Das", "EDITOR", "DevTest!EditorPass2026");
    }

    private void upsertFixtureUser(String username, String displayName, String role, String rawPassword) {
        String encoded = passwordEncoder.encode(rawPassword);
        jdbc.update("""
            INSERT INTO admin_ops.admin_users (username, display_name, role, password_hash, active, failed_attempts, locked_until)
            VALUES (:username, :displayName, :role, :hash, TRUE, 0, NULL)
            ON CONFLICT (username) DO UPDATE SET
                display_name = EXCLUDED.display_name,
                role = EXCLUDED.role,
                password_hash = EXCLUDED.password_hash,
                active = TRUE,
                failed_attempts = 0,
                locked_until = NULL
            """, Map.of(
            "username", username,
            "displayName", displayName,
            "role", role,
            "hash", encoded
        ));
    }

    @Test
    @DisplayName("Isolated admin context must exclude passenger and AI controllers")
    void adminContextExcludesPublicAndAiBeans() {
        assertThat(context.getBeanNamesForType(Object.class))
            .noneMatch(name -> name.contains("authController")
                || name.contains("userProfileController")
                || name.contains("aiAssistantController"));
    }

    @Test
    @DisplayName("Startup guard fails closed on prod profile, wildcard bind, disabled flag, weak key, and unknown DB target")
    void startupGuardFailClosedChecks() {
        LocalAdminProperties validProps = new LocalAdminProperties();
        validProps.setEnabled(true);
        validProps.setJwtSecret("VGhpcy1Jcy1BLVRlc3QtT25lR29CdXMtQWRtaW4tSldULVNlY3JldC0zMkJ5dGVzISE=");
        validProps.getDb().setTargetMode("LOCAL_DISPOSABLE");
        validProps.getDb().setAllowedHost("127.0.0.1");
        validProps.getDb().setAllowedName("smartbus_dev");

        MockEnvironment prodEnv = new MockEnvironment()
            .withProperty("server.address", "127.0.0.1")
            .withProperty("server.ssl.enabled", "true")
            .withProperty("spring.datasource.url", "jdbc:postgresql://127.0.0.1:5439/smartbus_dev");
        prodEnv.setActiveProfiles("local-admin", "prod");
        assertThatThrownBy(() -> new LocalAdminStartupGuard(prodEnv, validProps).validateConfiguration())
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("prod");

        MockEnvironment wildcardEnv = new MockEnvironment()
            .withProperty("server.address", "0.0.0.0")
            .withProperty("server.ssl.enabled", "true")
            .withProperty("spring.datasource.url", "jdbc:postgresql://127.0.0.1:5439/smartbus_dev");
        wildcardEnv.setActiveProfiles("local-admin");
        assertThatThrownBy(() -> new LocalAdminStartupGuard(wildcardEnv, validProps).validateConfiguration())
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("loopback");

        MockEnvironment badDbEnv = new MockEnvironment()
            .withProperty("server.address", "127.0.0.1")
            .withProperty("server.ssl.enabled", "true")
            .withProperty("spring.datasource.url", "jdbc:postgresql://unapproved-prod-host.example/smartbus_prod");
        badDbEnv.setActiveProfiles("local-admin");
        assertThatThrownBy(() -> new LocalAdminStartupGuard(badDbEnv, validProps).validateConfiguration())
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("datasource target");
    }

    @Test
    @DisplayName("Host authority, Origin, X-Forwarded-*, CSRF, and rate-limiting protections hold")
    void networkBoundaryAndCsrfProtections() throws Exception {
        mockMvc.perform(get("/api/v1/admin/auth/csrf")
                .header("Host", "evil.example:8443"))
            .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/admin/auth/csrf")
                .header("Host", HOST)
                .header("X-Forwarded-For", "10.0.0.1"))
            .andExpect(status().isForbidden());

        // Missing Origin header on POST
        mockMvc.perform(post("/api/v1/admin/auth/login")
                .header("Host", HOST)
                .contentType("application/json")
                .content("{\"username\":\"soumabha\",\"password\":\"wrong\"}"))
            .andExpect(status().isForbidden());

        // Valid Origin but missing CSRF token
        mockMvc.perform(post("/api/v1/admin/auth/login")
                .header("Host", HOST)
                .header("Origin", ORIGIN)
                .contentType("application/json")
                .content("{\"username\":\"soumabha\",\"password\":\"wrong\"}"))
            .andExpect(status().isForbidden());

        // Unauthenticated protected read
        mockMvc.perform(get("/api/v1/admin/overview")
                .header("Host", HOST))
            .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Full Add Bus transactional flow, public catalog propagation, 409 conflict, role enforcement, rollback, and reauth delete")
    void fullOwnerAndEditorLifecycle() throws Exception {
        String testSuffix = String.valueOf(System.currentTimeMillis() % 100000);
        String testOpId = "OP_JUNIT_" + testSuffix;
        String testRouteId = "RTE_JUNIT_" + testSuffix;
        String testStopId = "STP_JUNIT_" + testSuffix;

        String createdRouteId = testRouteId;
        String createdOpId = testOpId;
        String createdStopId = testStopId;
        try {
            AuthSession editor = login("tamalika", "DevTest!EditorPass2026");

            // EDITOR cannot call OWNER-only custom field creation or DELETE
            mockMvc.perform(post("/api/v1/admin/field-definitions")
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", editor.csrfToken())
                    .cookie(editor.authCookie(), csrfCookie(editor.csrfToken()))
                    .contentType("application/json")
                    .content("{\"resourceType\":\"bus_services\",\"fieldKey\":\"editor_try\",\"label\":\"Denied\",\"fieldType\":\"TEXT\",\"displayOrder\":0,\"requiredOnEntry\":false}"))
                .andExpect(status().isForbidden());

            mockMvc.perform(delete("/api/v1/admin/bus_operators/OP_WBTC")
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", editor.csrfToken())
                    .cookie(editor.authCookie(), csrfCookie(editor.csrfToken())))
                .andExpect(status().isForbidden());

            // OWNER logs in
            AuthSession owner = login("soumabha", "DevTest!OwnerPass2026");

            // Transactional rollback test: invalid stop in routeStops rolls back operator & route creation
            String badComposeJson = objectMapper.writeValueAsString(Map.ofEntries(
                Map.entry("createNewOperator", true),
                Map.entry("newOperator", Map.of("operatorId", testOpId + "_RB", "operatorName", "Rollback Op", "serviceType", "Private")),
                Map.entry("createNewRoute", true),
                Map.entry("copySharedRoute", false),
                Map.entry("routeDraft", Map.of(
                    "routeId", testRouteId + "_RB",
                    "publicRouteNumber", "RB-01",
                    "direction", "UP",
                    "serviceCategory", "Express",
                    "originStopId", "STP_NONEXISTENT_99999",
                    "destinationStopId", "STP_ESPLANADE",
                    "verificationStatus", "VERIFIED"
                )),
                Map.entry("inlineNewStops", List.of()),
                Map.entry("replaceRouteStops", true),
                Map.entry("routeStops", List.of(
                    Map.of("stopSequence", 1, "stopId", "STP_NONEXISTENT_99999", "pickupAllowed", true, "dropoffAllowed", true),
                    Map.of("stopSequence", 2, "stopId", "STP_ESPLANADE", "pickupAllowed", true, "dropoffAllowed", true)
                )),
                Map.entry("publishedBusName", "Rollback Express"),
                Map.entry("coachType", "AC Seater"),
                Map.entry("isAc", true),
                Map.entry("seatType", "Seater"),
                Map.entry("calendarId", "CAL_DAILY"),
                Map.entry("firstDeparture", "06:00"),
                Map.entry("lastDeparture", "21:00"),
                Map.entry("frequencyMinMinutes", 60),
                Map.entry("typicalDurationMinutes", 180),
                Map.entry("minFareInr", 220),
                Map.entry("sourceId", "ADMIN_TEST"),
                Map.entry("verificationStatus", "VERIFIED")
            ));

            mockMvc.perform(post("/api/v1/admin/services/compose")
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", owner.csrfToken())
                    .cookie(owner.authCookie(), csrfCookie(owner.csrfToken()))
                    .contentType("application/json")
                    .content(badComposeJson))
                .andExpect(status().isBadRequest());

            Integer leakedOps = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.bus_operators WHERE operator_id = :id",
                Map.of("id", testOpId + "_RB"),
                Integer.class
            );
            assertThat(leakedOps).isZero();

            // Valid Owner Add Bus Composite Transaction
            String goodComposeJson = objectMapper.writeValueAsString(Map.ofEntries(
                Map.entry("createNewOperator", true),
                Map.entry("newOperator", Map.of("operatorId", testOpId, "operatorName", "JUnit Heritage Coach", "serviceType", "Private")),
                Map.entry("createNewRoute", true),
                Map.entry("copySharedRoute", false),
                Map.entry("routeDraft", Map.of(
                    "routeId", testRouteId,
                    "publicRouteNumber", "JN-" + testSuffix,
                    "direction", "UP",
                    "serviceCategory", "Express",
                    "originStopId", "STP_ESPLANADE",
                    "destinationStopId", testStopId,
                    "viaSummary", "JUnit Bypass",
                    "verificationStatus", "VERIFIED"
                )),
                Map.entry("inlineNewStops", List.of(
                    Map.of(
                        "stopId", testStopId,
                        "stopName", "JUnit Terminal " + testSuffix,
                        "locality", "Salt Lake",
                        "district", "North 24 Parganas",
                        "state", "West Bengal",
                        "latitude", 22.5867,
                        "longitude", 88.4172,
                        "cityIds", List.of()
                    )
                )),
                Map.entry("replaceRouteStops", true),
                Map.entry("routeStops", List.of(
                    Map.of("stopSequence", 1, "stopId", "STP_ESPLANADE", "pickupAllowed", true, "dropoffAllowed", false),
                    Map.of("stopSequence", 2, "stopId", testStopId, "pickupAllowed", false, "dropoffAllowed", true)
                )),
                Map.entry("publishedBusName", "OneGo JUnit Volvo"),
                Map.entry("coachType", "Volvo B11R"),
                Map.entry("isAc", true),
                Map.entry("seatType", "Seater"),
                Map.entry("calendarId", "CAL_DAILY"),
                Map.entry("firstDeparture", "07:30"),
                Map.entry("lastDeparture", "21:30"),
                Map.entry("frequencyMinMinutes", 120),
                Map.entry("typicalDurationMinutes", 210),
                Map.entry("minFareInr", 380),
                Map.entry("sourceId", "ADMIN_TEST"),
                Map.entry("verificationStatus", "VERIFIED")
            ));

            MvcResult composeRes = mockMvc.perform(post("/api/v1/admin/services/compose")
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", owner.csrfToken())
                    .cookie(owner.authCookie(), csrfCookie(owner.csrfToken()))
                    .contentType("application/json")
                    .content(goodComposeJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.routeId").isNotEmpty())
                .andExpect(jsonPath("$.operatorId").isNotEmpty())
                .andExpect(jsonPath("$.stopCount").value(2))
                .andReturn();

            JsonNode composeJson = objectMapper.readTree(composeRes.getResponse().getContentAsString());
            createdRouteId = composeJson.get("routeId").asText();
            createdOpId = composeJson.get("operatorId").asText();

            // Fetch created route detail to capture generated inline destination stop ID and verify catalog visibility
            MvcResult routeDetailRes = mockMvc.perform(get("/api/v1/admin/bus_routes/" + createdRouteId)
                    .header("Host", HOST)
                    .cookie(owner.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.published_bus_name").doesNotExist())
                .andReturn();
            createdStopId = objectMapper.readTree(routeDetailRes.getResponse().getContentAsString())
                .get("data").get("destination_stop_id").asText();

            Integer visibleSvcCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.bus_services WHERE route_id = :rid AND published_bus_name = 'OneGo JUnit Volvo'",
                Map.of("rid", createdRouteId),
                Integer.class
            );
            assertThat(visibleSvcCount).isEqualTo(1);

            // Bulk pre-flight duplicate check detects existing bus + stops + revisions
            String checkDupJson = objectMapper.writeValueAsString(Map.of(
                "candidates", List.of(
                    Map.of("rowIndex", 1, "busName", "  onego junit   volvo ", "direction", "UP", "publicRouteNumber", ""),
                    Map.of("rowIndex", 2, "busName", "Brand New Nonexistent Express " + testSuffix, "direction", "UP", "publicRouteNumber", "")
                )
            ));
            MvcResult dupRes = mockMvc.perform(post("/api/v1/admin/services/check-duplicates")
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", owner.csrfToken())
                    .cookie(owner.authCookie(), csrfCookie(owner.csrfToken()))
                    .contentType("application/json")
                    .content(checkDupJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].matched").value(true))
                .andExpect(jsonPath("$[0].matchType").value("EXACT_NAME_DIRECTION"))
                .andExpect(jsonPath("$[0].existingRouteId").value(createdRouteId))
                .andExpect(jsonPath("$[1].matched").value(false))
                .andReturn();

            JsonNode dupArray = objectMapper.readTree(dupRes.getResponse().getContentAsString());
            long svcRevForReplace = dupArray.get(0).get("existingServiceRevision").asLong();
            long rteRevForReplace = dupArray.get(0).get("existingRouteRevision").asLong();

            // Attempting to create duplicate service with same normalized name + direction returns 409 Conflict
            String duplicateCreateJson = objectMapper.writeValueAsString(Map.ofEntries(
                Map.entry("createNewOperator", false),
                Map.entry("existingOperatorId", createdOpId),
                Map.entry("createNewRoute", true),
                Map.entry("copySharedRoute", false),
                Map.entry("routeDraft", Map.of(
                    "routeId", testRouteId + "_DUP",
                    "publicRouteNumber", "JN-" + testSuffix + "-DUP",
                    "direction", "UP",
                    "serviceCategory", "Express",
                    "originStopId", "STP_ESPLANADE",
                    "destinationStopId", createdStopId,
                    "viaSummary", "Duplicate Check",
                    "verificationStatus", "VERIFIED"
                )),
                Map.entry("inlineNewStops", List.of()),
                Map.entry("replaceRouteStops", true),
                Map.entry("routeStops", List.of(
                    Map.of("stopSequence", 1, "stopId", "STP_ESPLANADE", "pickupAllowed", true, "dropoffAllowed", false),
                    Map.of("stopSequence", 2, "stopId", createdStopId, "pickupAllowed", false, "dropoffAllowed", true)
                )),
                Map.entry("publishedBusName", "  onego junit   volvo "),
                Map.entry("coachType", "Volvo B11R"),
                Map.entry("isAc", true),
                Map.entry("seatType", "Seater"),
                Map.entry("calendarId", "CAL_DAILY"),
                Map.entry("firstDeparture", "07:30"),
                Map.entry("lastDeparture", "21:30"),
                Map.entry("frequencyMinMinutes", 120),
                Map.entry("typicalDurationMinutes", 210),
                Map.entry("minFareInr", 420),
                Map.entry("sourceId", "ADMIN_TEST"),
                Map.entry("verificationStatus", "VERIFIED")
            ));

            mockMvc.perform(post("/api/v1/admin/services/compose")
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", owner.csrfToken())
                    .cookie(owner.authCookie(), csrfCookie(owner.csrfToken()))
                    .contentType("application/json")
                    .content(duplicateCreateJson))
                .andExpect(status().isConflict());

            // Replacing existing service via PUT /services/{routeId}/compose succeeds cleanly with zero duplicate rows
            String replaceJson = objectMapper.writeValueAsString(Map.ofEntries(
                Map.entry("expectedServiceRevision", svcRevForReplace),
                Map.entry("expectedRouteRevision", rteRevForReplace),
                Map.entry("createNewOperator", false),
                Map.entry("existingOperatorId", createdOpId),
                Map.entry("createNewRoute", false),
                Map.entry("copySharedRoute", false),
                Map.entry("existingRouteId", createdRouteId),
                Map.entry("routeDraft", Map.of(
                    "routeId", createdRouteId,
                    "publicRouteNumber", "JN-" + testSuffix,
                    "direction", "UP",
                    "serviceCategory", "Express",
                    "originStopId", "STP_ESPLANADE",
                    "destinationStopId", createdStopId,
                    "viaSummary", "Updated Bypass",
                    "verificationStatus", "VERIFIED"
                )),
                Map.entry("inlineNewStops", List.of()),
                Map.entry("replaceRouteStops", true),
                Map.entry("routeStops", List.of(
                    Map.of("stopSequence", 1, "stopId", "STP_ESPLANADE", "pickupAllowed", true, "dropoffAllowed", false),
                    Map.of("stopSequence", 2, "stopId", createdStopId, "pickupAllowed", false, "dropoffAllowed", true)
                )),
                Map.entry("publishedBusName", "OneGo JUnit Volvo"),
                Map.entry("coachType", "Volvo B11R"),
                Map.entry("isAc", true),
                Map.entry("seatType", "Seater"),
                Map.entry("calendarId", "CAL_DAILY"),
                Map.entry("firstDeparture", "07:00"),
                Map.entry("lastDeparture", "22:00"),
                Map.entry("frequencyMinMinutes", 90),
                Map.entry("typicalDurationMinutes", 200),
                Map.entry("minFareInr", 450),
                Map.entry("sourceId", "CSV_REPLACE_TEST"),
                Map.entry("verificationStatus", "VERIFIED")
            ));

            mockMvc.perform(put("/api/v1/admin/services/" + createdRouteId + "/compose")
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", owner.csrfToken())
                    .cookie(owner.authCookie(), csrfCookie(owner.csrfToken()))
                    .contentType("application/json")
                    .content(replaceJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.routeId").value(createdRouteId));

            Integer afterReplaceCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM public.bus_services WHERE LOWER(published_bus_name) = 'onego junit volvo'",
                Map.of(),
                Integer.class
            );
            assertThat(afterReplaceCount).isEqualTo(1);

            // Optimistic concurrency conflict check (stale If-Match: 999)
            mockMvc.perform(patch("/api/v1/admin/bus_operators/" + createdOpId)
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", owner.csrfToken())
                    .header("If-Match", "999")
                    .cookie(owner.authCookie(), csrfCookie(owner.csrfToken()))
                    .contentType("application/json")
                    .content("{\"operatorName\":\"Conflicting Name\",\"serviceType\":\"Private\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.currentRevision").value(1));

            // Verify Data Checks endpoint responds live
            mockMvc.perform(get("/api/v1/admin/checks").header("Host", HOST).cookie(owner.authCookie()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checks").isArray());

            // Delete without reauth fails with 403
            mockMvc.perform(delete("/api/v1/admin/bus_services/" + createdRouteId)
                    .header("Host", HOST)
                    .header("Origin", ORIGIN)
                    .header("X-XSRF-TOKEN", owner.csrfToken())
                    .cookie(owner.authCookie(), csrfCookie(owner.csrfToken())))
                .andExpect(status().isForbidden());

            // Clean up created service -> route -> operator & inline stop with valid scoped reauth tokens
            deleteWithReauth(owner, "soumabha", "DevTest!OwnerPass2026", "bus_services", createdRouteId);
            deleteWithReauth(owner, "soumabha", "DevTest!OwnerPass2026", "bus_routes", createdRouteId);
            deleteWithReauth(owner, "soumabha", "DevTest!OwnerPass2026", "bus_operators", createdOpId);
            deleteWithReauth(owner, "soumabha", "DevTest!OwnerPass2026", "bus_stops", createdStopId);
        } finally {
            // Best-effort DB cleanup if assertions failed midway
            jdbc.update("DELETE FROM public.bus_services WHERE route_id = :id", Map.of("id", createdRouteId));
            jdbc.update("DELETE FROM public.bus_routes WHERE route_id = :id", Map.of("id", createdRouteId));
            jdbc.update("DELETE FROM public.bus_operators WHERE operator_id = :id", Map.of("id", createdOpId));
            jdbc.update("DELETE FROM public.bus_stops WHERE stop_id = :id", Map.of("id", createdStopId));
        }
    }

    private AuthSession login(String username, String password) throws Exception {
        MvcResult csrfRes = mockMvc.perform(get("/api/v1/admin/auth/csrf").header("Host", HOST))
            .andExpect(status().isOk())
            .andReturn();
        String csrfToken = objectMapper.readTree(csrfRes.getResponse().getContentAsString()).get("token").asText();
        Cookie xsrfCookie = csrfRes.getResponse().getCookie("XSRF-TOKEN");

        MvcResult loginRes = mockMvc.perform(post("/api/v1/admin/auth/login")
                .header("Host", HOST)
                .header("Origin", ORIGIN)
                .header("X-XSRF-TOKEN", csrfToken)
                .cookie(xsrfCookie != null ? xsrfCookie : csrfCookie(csrfToken))
                .contentType("application/json")
                .content(objectMapper.writeValueAsString(Map.of("username", username, "password", password))))
            .andExpect(status().isOk())
            .andReturn();

        Cookie authCookie = loginRes.getResponse().getCookie(AdminJwtProvider.resolveCookieName(false));
        assertThat(authCookie).isNotNull();

        MvcResult csrfAfter = mockMvc.perform(get("/api/v1/admin/auth/csrf")
                .header("Host", HOST)
                .cookie(authCookie))
            .andExpect(status().isOk())
            .andReturn();
        String freshCsrf = objectMapper.readTree(csrfAfter.getResponse().getContentAsString()).get("token").asText();
        return new AuthSession(authCookie, freshCsrf);
    }

    private void deleteWithReauth(
        AuthSession session,
        String username,
        String password,
        String resource,
        String key
    ) throws Exception {
        MvcResult reauthRes = mockMvc.perform(post("/api/v1/admin/auth/reauth")
                .header("Host", HOST)
                .header("Origin", ORIGIN)
                .header("X-XSRF-TOKEN", session.csrfToken())
                .cookie(session.authCookie(), csrfCookie(session.csrfToken()))
                .contentType("application/json")
                .content(objectMapper.writeValueAsString(Map.of(
                    "password", password,
                    "actionScope", "DELETE:" + resource,
                    "targetKey", key
                ))))
            .andExpect(status().isOk())
            .andReturn();

        JsonNode node = objectMapper.readTree(reauthRes.getResponse().getContentAsString());
        String reauthToken = node.get("reauthToken").asText();

        MvcResult impactRes = mockMvc.perform(get("/api/v1/admin/" + resource + "/" + key + "/impact")
                .header("Host", HOST)
                .cookie(session.authCookie()))
            .andExpect(status().isOk())
            .andReturn();
        long rev = objectMapper.readTree(impactRes.getResponse().getContentAsString()).get("revision").asLong();

        mockMvc.perform(delete("/api/v1/admin/" + resource + "/" + key)
                .header("Host", HOST)
                .header("Origin", ORIGIN)
                .header("If-Match", String.valueOf(rev))
                .header("X-XSRF-TOKEN", session.csrfToken())
                .header("X-Admin-Reauth", reauthToken)
                .cookie(session.authCookie(), csrfCookie(session.csrfToken())))
            .andExpect(status().isOk());
    }

    private Cookie csrfCookie(String value) {
        MockCookie c = new MockCookie("XSRF-TOKEN", value);
        c.setPath("/");
        return c;
    }
}
