package com.smartbus.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.ai.controller.AiAssistantController;
import com.smartbus.ai.dto.AiChatRequest;
import com.smartbus.ai.dto.AiChatResponse;
import com.smartbus.ai.dto.AiSuggestionGroupDto;
import com.smartbus.ai.dto.BusRecommendationDto;
import com.smartbus.ai.dto.SearchPrefillDto;
import com.smartbus.ai.service.AiAssistantService;
import com.smartbus.auth.entity.Role;
import com.smartbus.auth.entity.User;
import com.smartbus.auth.jwt.JwtAuthenticationFilter;
import com.smartbus.auth.jwt.JwtTokenProvider;
import com.smartbus.config.SecurityConfig;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AiAssistantController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class})
class AiAssistantControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @MockitoBean
    private AiAssistantService aiAssistantService;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Test
    @DisplayName("POST /api/v1/ai/chat returns grounded bus recommendations publicly")
    void chatReturnsGroundedResponse() throws Exception {
        BusRecommendationDto rec = new BusRecommendationDto(
            "RT_SBSTC_KOL_DGH_UP",
            "SBSTC-KOL-DGH",
            "SBSTC Kolkata - Digha",
            "South Bengal State Transport Corporation (SBSTC)",
            "Government",
            "04:00",
            "08:14",
            "23:45",
            "Esplanade (Dharmatala)",
            "Digha Bus Stand (Old Digha)",
            155,
            "4h 14m",
            "Every 30 mins (04:00 - 23:45)",
            "Non-AC Seater (2+3) / AC Seater",
            true,
            "Seater",
            "Kolaghat, Mecheda, Nandakumar, Contai",
            "PARTIAL",
            true,
            "One Go Bus PostgreSQL Catalog (SRC_011, PARTIAL)",
            "04 Dec 2026, 01:00 AM IST"
        );

        AiChatResponse mockResponse = new AiChatResponse(
            "conv-1",
            "Verified buses from Kolkata to Digha start at INR 155.",
            "FARE_COMPARISON",
            "One Go Bus PostgreSQL Catalog",
            "Catalog schedules and minimum fares are verified from PostgreSQL.",
            "04 Dec 2026, 01:00 AM IST",
            false,
            null,
            new SearchPrefillDto("Kolkata", "Digha", "2026-12-04", null, null, null),
            List.of(rec),
            List.of("What is the last bus timing?")
        );

        given(aiAssistantService.chat(any(AiChatRequest.class), isNull())).willReturn(mockResponse);

        AiChatRequest request = new AiChatRequest("Cheapest bus from Kolkata to Digha", "conv-1", null, null, null);

        mockMvc.perform(post("/api/v1/ai/chat")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.conversationId").value("conv-1"))
            .andExpect(jsonPath("$.intent").value("FARE_COMPARISON"))
            .andExpect(jsonPath("$.recommendations[0].fareInr").value(155))
            .andExpect(jsonPath("$.recommendations[0].operatorName").value("South Bengal State Transport Corporation (SBSTC)"))
            .andExpect(jsonPath("$.searchPrefill.from").value("Kolkata"))
            .andExpect(jsonPath("$.searchPrefill.to").value("Digha"));
    }

    @Test
    @DisplayName("POST /api/v1/ai/chat resolves JWT authentication when Bearer token is provided")
    void chatPassesAuthenticatedPrincipalWhenJwtPresent() throws Exception {
        UUID userId = UUID.randomUUID();
        User authUser = new User("Soumabha", "Majumder", "auth@example.com", "+91 9830011223", "hash", Role.PASSENGER);
        authUser.setId(userId);
        String token = jwtTokenProvider.generateToken(authUser);

        UUID dbConvId = UUID.randomUUID();
        AiChatResponse mockResponse = new AiChatResponse(
            dbConvId.toString(),
            "Here are verified options.",
            "ROUTE_SEARCH",
            "One Go Bus PostgreSQL Catalog",
            "Verified.",
            "06 Dec 2026",
            false,
            null,
            null,
            List.of(),
            List.of()
        );

        given(aiAssistantService.chat(any(AiChatRequest.class), any(Authentication.class))).willReturn(mockResponse);

        AiChatRequest request = new AiChatRequest("Buses from Kolkata to Digha", null, null, null, null);

        mockMvc.perform(post("/api/v1/ai/chat")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.conversationId").value(dbConvId.toString()));

        verify(aiAssistantService).chat(
            any(AiChatRequest.class),
            argThat(auth -> auth != null && auth.isAuthenticated())
        );
    }

    @Test
    @DisplayName("POST /api/v1/ai/chat validates blank message")
    void chatRejectsBlankMessage() throws Exception {
        AiChatRequest request = new AiChatRequest("   ", "conv-1", null, null, null);

        mockMvc.perform(post("/api/v1/ai/chat")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST /api/v1/ai/reset clears conversation session")
    void resetClearsSession() throws Exception {
        mockMvc.perform(post("/api/v1/ai/reset")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"conversationId\":\"conv-1\"}"))
            .andExpect(status().isNoContent());

        verify(aiAssistantService).resetConversation("conv-1");
    }

    @Test
    @DisplayName("GET /api/v1/ai/suggestions returns grouped starter prompts")
    void suggestionsReturnsGroups() throws Exception {
        given(aiAssistantService.getStarterSuggestions()).willReturn(List.of(
            new AiSuggestionGroupDto("Bus Routes", List.of("Are there buses available from Kolkata to Digha?"))
        ));

        mockMvc.perform(get("/api/v1/ai/suggestions"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].category").value("Bus Routes"));
    }
}
