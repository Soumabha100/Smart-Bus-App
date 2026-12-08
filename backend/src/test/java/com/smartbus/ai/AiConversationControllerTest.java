package com.smartbus.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.ai.controller.AiConversationController;
import com.smartbus.ai.dto.AiChatRequest;
import com.smartbus.ai.dto.AiChatResponse;
import com.smartbus.ai.dto.ChatMessageResponse;
import com.smartbus.ai.dto.ConversationDetailResponse;
import com.smartbus.ai.dto.ConversationResponse;
import com.smartbus.ai.dto.CreateConversationRequest;
import com.smartbus.ai.dto.ImportGuestConversationsRequest;
import com.smartbus.ai.dto.ImportGuestConversationsResponse;
import com.smartbus.ai.dto.PagedConversationsResponse;
import com.smartbus.ai.dto.RenameConversationRequest;
import com.smartbus.ai.dto.SendConversationMessageRequest;
import com.smartbus.ai.entity.AiChatMessage;
import com.smartbus.ai.service.AiAssistantService;
import com.smartbus.ai.service.ChatHistoryService;
import com.smartbus.auth.entity.Role;
import com.smartbus.auth.entity.User;
import com.smartbus.auth.jwt.JwtAuthenticationFilter;
import com.smartbus.auth.jwt.JwtTokenProvider;
import com.smartbus.common.exception.GlobalExceptionHandler;
import com.smartbus.common.exception.ResourceNotFoundException;
import com.smartbus.config.SecurityConfig;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AiConversationController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtTokenProvider.class, GlobalExceptionHandler.class})
class AiConversationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @Value("${security.jwt.secret:404E635266556A586E3272357538782F413F4428472B4B6250645367566B5970}")
    private String jwtSecret;

    @MockitoBean
    private ChatHistoryService chatHistoryService;

    @MockitoBean
    private AiAssistantService aiAssistantService;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    private String issueBearerToken(String email) {
        User user = new User("Soumabha", "Majumder", email, "9830124567", "hash", Role.PASSENGER);
        user.setId(UUID.randomUUID());
        return "Bearer " + jwtTokenProvider.generateToken(user);
    }

    @Test
    @DisplayName("GET /api/v1/ai/conversations returns paginated conversations for authenticated user")
    void listConversationsReturnsPagedItems() throws Exception {
        UUID convId = UUID.randomUUID();
        LocalDateTime now = LocalDateTime.now();
        PagedConversationsResponse paged = new PagedConversationsResponse(
            List.of(new ConversationResponse(convId, "Kolkata to Digha", now, now, 4L)),
            1,
            10,
            11L,
            2,
            false,
            true
        );

        given(chatHistoryService.getConversations(any(Authentication.class), eq(1), eq(10)))
            .willReturn(paged);

        mockMvc.perform(get("/api/v1/ai/conversations")
                .param("page", "1")
                .param("size", "10")
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].id").value(convId.toString()))
            .andExpect(jsonPath("$.items[0].title").value("Kolkata to Digha"))
            .andExpect(jsonPath("$.items[0].messageCount").value(4))
            .andExpect(jsonPath("$.page").value(1))
            .andExpect(jsonPath("$.size").value(10))
            .andExpect(jsonPath("$.totalElements").value(11))
            .andExpect(jsonPath("$.hasPrevious").value(true));
    }

    @Test
    @DisplayName("POST /api/v1/ai/conversations creates conversation with 201 Created")
    void createConversationReturnsCreated() throws Exception {
        UUID convId = UUID.randomUUID();
        LocalDateTime now = LocalDateTime.now();
        ConversationResponse created = new ConversationResponse(convId, "Travel to Darjeeling", now, now, 0L);

        given(chatHistoryService.createConversation(any(Authentication.class), any(CreateConversationRequest.class)))
            .willReturn(created);

        CreateConversationRequest request = new CreateConversationRequest(null, "How can I travel to Darjeeling?");

        mockMvc.perform(post("/api/v1/ai/conversations")
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(convId.toString()))
            .andExpect(jsonPath("$.title").value("Travel to Darjeeling"))
            .andExpect(jsonPath("$.messageCount").value(0));
    }

    @Test
    @DisplayName("POST /api/v1/ai/conversations validates overlong title")
    void createConversationRejectsOverlongTitle() throws Exception {
        String longTitle = "A".repeat(256);
        CreateConversationRequest request = new CreateConversationRequest(longTitle, null);

        mockMvc.perform(post("/api/v1/ai/conversations")
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.validationErrors.title").exists());
    }

    @Test
    @DisplayName("GET /api/v1/ai/conversations/{id} returns conversation details and ordered messages")
    void getConversationReturnsDetail() throws Exception {
        UUID convId = UUID.randomUUID();
        UUID msg1 = UUID.randomUUID();
        UUID msg2 = UUID.randomUUID();
        LocalDateTime now = LocalDateTime.now();

        ConversationDetailResponse detail = new ConversationDetailResponse(
            convId,
            "Kolkata to Digha",
            now,
            now,
            2L,
            List.of(
                new ChatMessageResponse(msg1, convId, AiChatMessage.Role.USER, "Find buses from Kolkata to Digha", now),
                new ChatMessageResponse(msg2, convId, AiChatMessage.Role.ASSISTANT, "SBSTC buses depart from Esplanade.", now)
            )
        );

        given(chatHistoryService.getConversationDetail(any(Authentication.class), eq(convId)))
            .willReturn(detail);

        mockMvc.perform(get("/api/v1/ai/conversations/{id}", convId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(convId.toString()))
            .andExpect(jsonPath("$.messageCount").value(2))
            .andExpect(jsonPath("$.messages[0].role").value("USER"))
            .andExpect(jsonPath("$.messages[1].role").value("ASSISTANT"));
    }

    @Test
    @DisplayName("GET /api/v1/ai/conversations/{id} returns 404 when missing or owned by another user")
    void getConversationReturnsNotFoundWhenUnownedOrMissing() throws Exception {
        UUID otherConvId = UUID.randomUUID();
        given(chatHistoryService.getConversationDetail(any(Authentication.class), eq(otherConvId)))
            .willThrow(new ResourceNotFoundException("Conversation not found"));

        mockMvc.perform(get("/api/v1/ai/conversations/{id}", otherConvId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com")))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("Conversation not found"));
    }

    @Test
    @DisplayName("GET /api/v1/ai/conversations/{id} returns 400 on malformed UUID")
    void getConversationRejectsInvalidUuid() throws Exception {
        mockMvc.perform(get("/api/v1/ai/conversations/not-a-valid-uuid")
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com")))
            .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("PATCH /api/v1/ai/conversations/{id} renames owned conversation and validates blank title")
    void renameConversationUpdatesTitleAndValidatesInput() throws Exception {
        UUID convId = UUID.randomUUID();
        LocalDateTime now = LocalDateTime.now();
        ConversationResponse renamed = new ConversationResponse(convId, "Weekend Digha Trip", now, now, 2L);

        given(chatHistoryService.renameConversation(
            any(Authentication.class),
            eq(convId),
            eq(new RenameConversationRequest("Weekend Digha Trip"))
        )).willReturn(renamed);

        mockMvc.perform(patch("/api/v1/ai/conversations/{id}", convId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new RenameConversationRequest("Weekend Digha Trip"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("Weekend Digha Trip"));

        mockMvc.perform(patch("/api/v1/ai/conversations/{id}", convId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"   \"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.validationErrors.title").exists());
    }

    @Test
    @DisplayName("DELETE /api/v1/ai/conversations/{id} deletes conversation and resets transient session")
    void deleteConversationReturnsNoContent() throws Exception {
        UUID convId = UUID.randomUUID();
        doNothing().when(chatHistoryService).deleteConversation(any(Authentication.class), eq(convId));

        mockMvc.perform(delete("/api/v1/ai/conversations/{id}", convId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com")))
            .andExpect(status().isNoContent());

        verify(chatHistoryService).deleteConversation(any(Authentication.class), eq(convId));
        verify(aiAssistantService).resetConversation(convId.toString());
    }

    @Test
    @DisplayName("DELETE /api/v1/ai/conversations/{id} returns 404 for unowned conversation without resetting memory")
    void deleteConversationReturnsNotFoundWhenUnowned() throws Exception {
        UUID otherConvId = UUID.randomUUID();
        doThrow(new ResourceNotFoundException("Conversation not found"))
            .when(chatHistoryService).deleteConversation(any(Authentication.class), eq(otherConvId));

        mockMvc.perform(delete("/api/v1/ai/conversations/{id}", otherConvId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com")))
            .andExpect(status().isNotFound());

        verify(aiAssistantService, never()).resetConversation(any());
    }

    @Test
    @DisplayName("POST /api/v1/ai/conversations/{id}/messages sends message through AI engine with ownership check")
    void sendMessageReturnsAiResponseAndValidatesBody() throws Exception {
        UUID convId = UUID.randomUUID();
        AiChatResponse response = new AiChatResponse(
            convId.toString(),
            "SBSTC buses depart Kolkata for Digha starting at 04:00.",
            "SCHEDULE_LOOKUP",
            "One Go Bus PostgreSQL Catalog",
            "Verified schedule.",
            "06 Dec 2026",
            false,
            null,
            null,
            List.of(),
            List.of("Compare government and private fares")
        );

        given(aiAssistantService.chat(any(AiChatRequest.class), any(Authentication.class)))
            .willReturn(response);

        SendConversationMessageRequest request = new SendConversationMessageRequest(
            "What time does the first bus leave?",
            "Kolkata",
            "Digha",
            "2026-12-10"
        );

        mockMvc.perform(post("/api/v1/ai/conversations/{id}/messages", convId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.conversationId").value(convId.toString()))
            .andExpect(jsonPath("$.intent").value("SCHEDULE_LOOKUP"))
            .andExpect(jsonPath("$.reply").value("SBSTC buses depart Kolkata for Digha starting at 04:00."));

        verify(aiAssistantService).chat(
            argThat(req ->
                req.conversationId().equals(convId.toString())
                    && req.message().equals("What time does the first bus leave?")
                    && "Kolkata".equals(req.originContext())
                    && "Digha".equals(req.destinationContext())
                    && "2026-12-10".equals(req.dateContext())
            ),
            argThat(auth -> auth != null && auth.isAuthenticated())
        );

        mockMvc.perform(post("/api/v1/ai/conversations/{id}/messages", convId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"message\":\"\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.validationErrors.message").exists());
    }

    @Test
    @DisplayName("POST /api/v1/ai/conversations/{id}/messages returns 404 when conversation not owned")
    void sendMessageReturnsNotFoundWhenUnowned() throws Exception {
        UUID otherConvId = UUID.randomUUID();
        given(aiAssistantService.chat(any(AiChatRequest.class), any(Authentication.class)))
            .willThrow(new ResourceNotFoundException("Conversation not found"));

        mockMvc.perform(post("/api/v1/ai/conversations/{id}/messages", otherConvId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"message\":\"Hello\"}"))
            .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("All /api/v1/ai/conversations endpoints reject anonymous/unauthenticated requests")
    void rejectsUnauthenticatedRequestsOnAllConversationEndpoints() throws Exception {
        UUID convId = UUID.randomUUID();

        mockMvc.perform(get("/api/v1/ai/conversations"))
            .andExpect(status().is4xxClientError());
        mockMvc.perform(post("/api/v1/ai/conversations")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Trip\"}"))
            .andExpect(status().is4xxClientError());
        mockMvc.perform(get("/api/v1/ai/conversations/{id}", convId))
            .andExpect(status().is4xxClientError());
        mockMvc.perform(patch("/api/v1/ai/conversations/{id}", convId)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Renamed\"}"))
            .andExpect(status().is4xxClientError());
        mockMvc.perform(delete("/api/v1/ai/conversations/{id}", convId))
            .andExpect(status().is4xxClientError());
        mockMvc.perform(post("/api/v1/ai/conversations/{id}/messages", convId)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"message\":\"Hi\"}"))
            .andExpect(status().is4xxClientError());
        mockMvc.perform(post("/api/v1/ai/conversations/import")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"conversations\":[]}"))
            .andExpect(status().is4xxClientError());
    }

    @Test
    @DisplayName("PATCH /api/v1/ai/conversations/{id} returns 404 when unowned")
    void renameConversationReturnsNotFoundWhenUnowned() throws Exception {
        UUID otherConvId = UUID.randomUUID();
        given(chatHistoryService.renameConversation(any(Authentication.class), eq(otherConvId), any()))
            .willThrow(new ResourceNotFoundException("Conversation not found"));

        mockMvc.perform(patch("/api/v1/ai/conversations/{id}", otherConvId)
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("user-b@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Hijacked\"}"))
            .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Expired JWT tokens are rejected cleanly on /api/v1/ai/conversations")
    void rejectsExpiredJwtToken() throws Exception {
        JwtTokenProvider expiredProvider = new JwtTokenProvider(jwtSecret, -1000L);
        User expiredUser = new User("Old", "Token", "expired@example.com", "9830124567", "hash", Role.PASSENGER);
        expiredUser.setId(UUID.randomUUID());
        String expiredToken = expiredProvider.generateToken(expiredUser);

        mockMvc.perform(get("/api/v1/ai/conversations")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + expiredToken))
            .andExpect(status().is4xxClientError());
    }

    @Test
    @DisplayName("POST /api/v1/ai/conversations/import imports validated guest conversations and ignores injected userId")
    void importGuestConversationsValidatesAndAssociatesAuthenticatedUser() throws Exception {
        UUID importedId = UUID.randomUUID();
        LocalDateTime now = LocalDateTime.now();
        ImportGuestConversationsResponse mockResp = new ImportGuestConversationsResponse(
            1,
            0,
            List.of(new ConversationResponse(importedId, "Kolkata to Digha", now, now, 2L))
        );

        given(chatHistoryService.importGuestConversations(any(Authentication.class), any(ImportGuestConversationsRequest.class)))
            .willReturn(mockResp);

        String maliciousPayloadWithUserId = """
            {
              "userId": "00000000-0000-0000-0000-000000000999",
              "conversations": [
                {
                  "guestId": "guest-1",
                  "title": "Kolkata to Digha",
                  "createdAt": "2026-12-01T10:00:00Z",
                  "updatedAt": "2026-12-01T10:02:00Z",
                  "messages": [
                    { "role": "USER", "content": "Buses from Kolkata to Digha", "createdAt": "2026-12-01T10:00:00Z" },
                    { "role": "ASSISTANT", "content": "SBSTC departs from Esplanade.", "createdAt": "2026-12-01T10:02:00Z" }
                  ]
                }
              ]
            }
            """;

        mockMvc.perform(post("/api/v1/ai/conversations/import")
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(maliciousPayloadWithUserId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.importedCount").value(1))
            .andExpect(jsonPath("$.skippedDuplicateCount").value(0))
            .andExpect(jsonPath("$.conversations[0].id").value(importedId.toString()));

        verify(chatHistoryService).importGuestConversations(
            argThat(auth -> auth != null
                && auth.isAuthenticated()
                && auth.getPrincipal() instanceof User u
                && "auth@example.com".equals(u.getEmail())),
            any(ImportGuestConversationsRequest.class)
        );

        mockMvc.perform(post("/api/v1/ai/conversations/import")
                .header(HttpHeaders.AUTHORIZATION, issueBearerToken("auth@example.com"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"conversations\":[]}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.validationErrors.conversations").exists());
    }
}
