package com.smartbus.catalog;

import com.smartbus.auth.jwt.JwtAuthenticationFilter;
import com.smartbus.auth.jwt.JwtTokenProvider;
import com.smartbus.catalog.controller.BusCatalogController;
import com.smartbus.catalog.dto.CatalogStatsResponse;
import com.smartbus.catalog.service.BusCatalogService;
import com.smartbus.catalog.service.TripSearchService;
import com.smartbus.config.PublicAdminBlockFilter;
import com.smartbus.config.SecurityConfig;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(BusCatalogController.class)
@Import({
    SecurityConfig.class,
    JwtAuthenticationFilter.class,
    JwtTokenProvider.class,
    PublicAdminBlockFilter.class
})
class PublicAdminExclusionTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private BusCatalogService busCatalogService;

    @MockitoBean
    private TripSearchService tripSearchService;

    @Test
    @DisplayName("Public ingress must return 404 JSON on all /admin and /api/v1/admin paths")
    void publicIngressBlocksAdminRoutes() throws Exception {
        for (String path : new String[]{
            "/admin",
            "/admin/",
            "/admin/login",
            "/admin/services",
            "/admin/tables/bus_services",
            "/api/v1/admin/overview",
            "/api/v1/admin/auth/csrf"
        }) {
            mockMvc.perform(get(path))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"));
        }

        mockMvc.perform(post("/api/v1/admin/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"soumabha\",\"password\":\"invalid_attempt_12345\"}"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    @DisplayName("Public catalog stats remain reachable while admin routes are blocked")
    void publicCatalogRemainsHealthy() throws Exception {
        given(busCatalogService.getStats()).willReturn(new CatalogStatsResponse(15, 360, 236, 236, 698));
        mockMvc.perform(get("/api/v1/catalog/stats"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.routes").value(236));
    }
}
