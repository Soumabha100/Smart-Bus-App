package com.smartbus.catalog;

import com.smartbus.auth.jwt.JwtAuthenticationFilter;
import com.smartbus.auth.jwt.JwtTokenProvider;
import com.smartbus.catalog.controller.BusCatalogController;
import com.smartbus.catalog.dto.BusOperatorDto;
import com.smartbus.catalog.dto.BusRouteDetailDto;
import com.smartbus.catalog.dto.BusRouteDetailDto.BookingHandoffDto;
import com.smartbus.catalog.dto.BusRouteDetailDto.OppositeDirectionDto;
import com.smartbus.catalog.dto.BusRouteDetailDto.RouteStopVisitDto;
import com.smartbus.catalog.dto.BusRouteStopDetailDto;
import com.smartbus.catalog.dto.BusRouteSummaryDto;
import com.smartbus.catalog.dto.BusStopDto;
import com.smartbus.catalog.dto.LocationOptionDto;
import com.smartbus.catalog.dto.CatalogStatsResponse;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.CitySuggestionItem;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.DistrictSuggestionItem;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.RouteSuggestionItem;
import com.smartbus.catalog.dto.CatalogSuggestionsResponse.StopSuggestionItem;
import com.smartbus.catalog.dto.BusTripResultDto;
import com.smartbus.catalog.dto.PagedBusRoutesResponse;
import com.smartbus.catalog.dto.TripFareCalendarItemDto;
import com.smartbus.catalog.dto.TripSearchResponse;
import com.smartbus.catalog.service.BusCatalogService;
import com.smartbus.catalog.service.TripSearchService;
import com.smartbus.common.exception.ResourceNotFoundException;
import com.smartbus.config.SecurityConfig;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;

import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(BusCatalogController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class})
class BusCatalogControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private BusCatalogService busCatalogService;

    @MockitoBean
    private TripSearchService tripSearchService;

    private BusRouteSummaryDto sampleRoute() {
        return new BusRouteSummaryDto(
            "RT_GL_KOL_SLG_UP",
            "GL-03",
            "UP",
            "Towards Siliguri",
            "Private Long-Distance AC",
            "OP_PVT_GREENLINE",
            "SLS Green Line Paribahan Services Pvt Ltd",
            "Private",
            "Green Line Kolkata - Siliguri Volvo 9600 Sleeper",
            "STP_ESPLANADE",
            "Esplanade",
            "Kolkata",
            "STP_SILIGURI_TNCBT",
            "Siliguri Tenzing Norgay Central Bus Terminus",
            "Darjeeling",
            "Airport Gate 1, Barasat, Krishnanagar, Malda",
            "Volvo 9600 Multi-Axle AC Sleeper (2+1)",
            true,
            "Sleeper",
            "CAL_DAILY",
            LocalTime.of(19, 0),
            LocalTime.of(19, 0),
            1440,
            780,
            1000,
            "VERIFIED",
            8,
            List.of("Esplanade", "Airport Gate No. 1 Terminal", "Barasat Chapadali More"),
            "Stops at Barasat Chapadali More",
            "RECORDED_STOP",
            "STP_BARASAT",
            "Barasat Chapadali More",
            "Intermediate stop",
            "Boarding only"
        );
    }

    @Test
    @DisplayName("GET /api/v1/catalog/stats returns public catalog row counts")
    void shouldReturnCatalogStats() throws Exception {
        given(busCatalogService.getStats())
            .willReturn(new CatalogStatsResponse(15, 360, 236, 236, 698));

        mockMvc.perform(get("/api/v1/catalog/stats").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.operators").value(15))
            .andExpect(jsonPath("$.stops").value(360))
            .andExpect(jsonPath("$.routes").value(236));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/operators returns operator list")
    void shouldReturnOperators() throws Exception {
        given(busCatalogService.listOperators())
            .willReturn(List.of(new BusOperatorDto("OP_PVT_GREENLINE", "SLS Green Line Paribahan Services Pvt Ltd", "Private", 8)));

        mockMvc.perform(get("/api/v1/catalog/operators").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].operatorId").value("OP_PVT_GREENLINE"));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/suggestions returns labeled Route, Stop, City, and District suggestions")
    void shouldReturnGroupedSuggestions() throws Exception {
        given(busCatalogService.getSuggestions("barasat"))
            .willReturn(new CatalogSuggestionsResponse(
                List.of(new RouteSuggestionItem("RT_GL_KOL_SLG_UP", "GL-03", "UP", "Towards Siliguri", "Green Line", "Esplanade", "Siliguri TNCBT", false)),
                List.of(new StopSuggestionItem("STP_BARASAT", "Barasat Chapadali More", "Barasat", "North 24 Parganas")),
                List.of(new CitySuggestionItem("CITY_BARASAT", "Barasat", "North 24 Parganas", 2)),
                List.of(new DistrictSuggestionItem("North 24 Parganas", 64))
            ));

        mockMvc.perform(get("/api/v1/catalog/suggestions").param("q", "barasat").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.routes[0].directionLabel").value("Towards Siliguri"))
            .andExpect(jsonPath("$.stops[0].stopId").value("STP_BARASAT"))
            .andExpect(jsonPath("$.cities[0].cityId").value("CITY_BARASAT"))
            .andExpect(jsonPath("$.districts[0].district").value("North 24 Parganas"));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/locations returns cities and stops from database")
    void shouldReturnLocations() throws Exception {
        given(busCatalogService.listSearchLocations())
            .willReturn(List.of(
                new LocationOptionDto("CITY_KOLKATA", "CITY", "Kolkata", "Esplanade / Babughat", "Kolkata"),
                new LocationOptionDto("STP_SILIGURI_TNCBT", "STOP", "Siliguri Tenzing Norgay Central Bus Terminus", "Siliguri, Darjeeling", "Darjeeling")
            ));

        mockMvc.perform(get("/api/v1/catalog/locations").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].name").value("Kolkata"))
            .andExpect(jsonPath("$[1].kind").value("STOP"));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/stops returns stops with coordinates")
    void shouldReturnStops() throws Exception {
        given(busCatalogService.listStops("Kolkata", "Esplanade"))
            .willReturn(List.of(
                new BusStopDto(
                    "STP_ESPLANADE",
                    "Esplanade",
                    "Dharmatala",
                    "Kolkata",
                    "West Bengal",
                    new BigDecimal("22.564900"),
                    new BigDecimal("88.351700")
                )
            ));

        mockMvc.perform(get("/api/v1/catalog/stops")
                .param("district", "Kolkata")
                .param("q", "Esplanade")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].stopId").value("STP_ESPLANADE"));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/routes filters AC services cleanly")
    void shouldSearchRoutes() throws Exception {
        given(busCatalogService.searchRoutes("Siliguri", null, true))
            .willReturn(List.of(sampleRoute()));

        mockMvc.perform(get("/api/v1/catalog/routes")
                .param("q", "Siliguri")
                .param("isAc", "true")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].routeId").value("RT_GL_KOL_SLG_UP"));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/routes/paged returns stop match permissions and pagination metadata")
    void shouldReturnPagedRoutesWithStopContext() throws Exception {
        given(busCatalogService.getPagedRoutes(0, 6, null, "STP_BARASAT", null, null, null, null, null, null, null))
            .willReturn(new PagedBusRoutesResponse(
                List.of(sampleRoute()),
                0,
                6,
                16,
                3,
                true,
                false
            ));

        mockMvc.perform(get("/api/v1/catalog/routes/paged")
                .param("page", "0")
                .param("size", "6")
                .param("stopId", "STP_BARASAT")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(16))
            .andExpect(jsonPath("$.items[0].directionLabel").value("Towards Siliguri"))
            .andExpect(jsonPath("$.items[0].matchedStopBoardingLabel").value("Boarding only"))
            .andExpect(jsonPath("$.items[0].previewStops[1]").value("Airport Gate No. 1 Terminal"));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/routes/{routeId} returns ordered visits, opposite direction, and booking handoff")
    void shouldReturnRouteDetail() throws Exception {
        given(busCatalogService.getRouteDetail("RT_GL_KOL_SLG_UP"))
            .willReturn(new BusRouteDetailDto(
                "RT_GL_KOL_SLG_UP",
                "GL-03",
                "UP",
                "Towards Siliguri",
                "Private Long-Distance AC",
                "VERIFIED",
                "SRC_056",
                "OP_PVT_GREENLINE",
                "SLS Green Line Paribahan Services Pvt Ltd",
                "Private",
                "Green Line Kolkata - Siliguri Volvo 9600 Sleeper",
                "Volvo 9600 Multi-Axle AC Sleeper (2+1)",
                true,
                "Sleeper",
                "CAL_DAILY",
                LocalTime.of(19, 0),
                LocalTime.of(19, 0),
                1440,
                780,
                1000,
                "STP_ESPLANADE",
                "Esplanade",
                "Dharmatala",
                "Kolkata",
                "STP_SILIGURI_TNCBT",
                "Siliguri Tenzing Norgay Central Bus Terminus",
                "Siliguri",
                "Darjeeling",
                "Airport Gate 1, Barasat, Krishnanagar, Malda",
                "RECORDED",
                1,
                List.of(new RouteStopVisitDto(
                    3,
                    "STP_BARASAT",
                    "Barasat Chapadali More",
                    "Barasat",
                    "North 24 Parganas",
                    new BigDecimal("22.722800"),
                    new BigDecimal("88.481200"),
                    true,
                    false,
                    "Intermediate stop",
                    "Boarding only"
                )),
                List.of(),
                new OppositeDirectionDto("RT_GL_SLG_KOL_DN", "GL-03", "DOWN", "Towards Esplanade", 6),
                new BookingHandoffDto(true, "Kolkata", "Siliguri", "Search Kolkata -> Siliguri buses", "Searches dated trips.")
            ));

        mockMvc.perform(get("/api/v1/catalog/routes/RT_GL_KOL_SLG_UP").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.directionLabel").value("Towards Siliguri"))
            .andExpect(jsonPath("$.stops[0].boardingLabel").value("Boarding only"))
            .andExpect(jsonPath("$.reverseDirection.routeId").value("RT_GL_SLG_KOL_DN"))
            .andExpect(jsonPath("$.bookingHandoff.supported").value(true));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/routes/{routeId} returns 404 when routeId is unknown")
    void shouldReturn404WhenRouteMissing() throws Exception {
        given(busCatalogService.getRouteDetail("UNKNOWN_ROUTE"))
            .willThrow(new ResourceNotFoundException("Route not found: UNKNOWN_ROUTE"));

        mockMvc.perform(get("/api/v1/catalog/routes/UNKNOWN_ROUTE").accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/routes/{routeId}/stops returns ordered stops")
    void shouldReturnRouteStops() throws Exception {
        given(busCatalogService.getRouteStops("RT_GL_KOL_SLG_UP"))
            .willReturn(List.of(
                new BusRouteStopDetailDto(
                    1,
                    "STP_ESPLANADE",
                    "Esplanade",
                    "Dharmatala",
                    "Kolkata",
                    new BigDecimal("22.564900"),
                    new BigDecimal("88.351700"),
                    true,
                    false
                )
            ));

        mockMvc.perform(get("/api/v1/catalog/routes/RT_GL_KOL_SLG_UP/stops")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].stopSequence").value(1))
            .andExpect(jsonPath("$[0].pickupAllowed").value(true));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/trips/search returns ascending fare trips from database")
    void shouldSearchTrips() throws Exception {
        given(tripSearchService.searchTrips("Kolkata", "Siliguri", "2026-12-02"))
            .willReturn(new TripSearchResponse(
                "Kolkata",
                "Siliguri",
                "2026-12-02",
                454,
                1300,
                1,
                List.of(new BusTripResultDto(
                    "RT_NBSTC_KOL_SLG_UP",
                    "NBSTC-KOL-SLG",
                    "UP",
                    "Intercity Long-Distance",
                    "OP_NBSTC",
                    "North Bengal State Transport Corporation (NBSTC)",
                    "Government",
                    "NBSTC Kolkata - Siliguri",
                    "Volvo 9600 AC Sleeper",
                    true,
                    "Sleeper/Seater",
                    "STP_ESPLANADE",
                    "Esplanade",
                    "Dharmatala",
                    "Kolkata",
                    "STP_SILIGURI_TNCBT",
                    "Siliguri Tenzing Norgay Central Bus Terminus",
                    "Siliguri",
                    "Darjeeling",
                    "NH 12, Krishnanagar, Baharampur, Malda",
                    LocalTime.of(6, 30),
                    LocalTime.of(19, 23),
                    0,
                    773,
                    120,
                    454,
                    454,
                    14,
                    "VERIFIED",
                    false
                ))
            ));

        mockMvc.perform(get("/api/v1/catalog/trips/search")
                .param("from", "Kolkata")
                .param("to", "Siliguri")
                .param("date", "2026-12-02")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.minPriceInr").value(454))
            .andExpect(jsonPath("$.maxPriceInr").value(1300))
            .andExpect(jsonPath("$.buses[0].fareInr").value(454));
    }

    @Test
    @DisplayName("GET /api/v1/catalog/trips/fare-calendar returns lowest fares per date")
    void shouldReturnFareCalendar() throws Exception {
        given(tripSearchService.getFareCalendar("Kolkata", "Siliguri", "2026-12-02", 6))
            .willReturn(List.of(new TripFareCalendarItemDto("2026-12-02", 454, 5)));

        mockMvc.perform(get("/api/v1/catalog/trips/fare-calendar")
                .param("from", "Kolkata")
                .param("to", "Siliguri")
                .param("startDate", "2026-12-02")
                .param("days", "6")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].lowestFareInr").value(454))
            .andExpect(jsonPath("$[0].busCount").value(5));
    }
}
