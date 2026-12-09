package com.smartbus.ai.controller;

import com.smartbus.ai.dto.AiChatRequest;
import com.smartbus.ai.dto.AiChatResponse;
import com.smartbus.ai.dto.ConversationDetailResponse;
import com.smartbus.ai.dto.ConversationResponse;
import com.smartbus.ai.dto.CreateConversationRequest;
import com.smartbus.ai.dto.ImportGuestConversationsRequest;
import com.smartbus.ai.dto.ImportGuestConversationsResponse;
import com.smartbus.ai.dto.PagedConversationsResponse;
import com.smartbus.ai.dto.RenameConversationRequest;
import com.smartbus.ai.dto.SendConversationMessageRequest;
import com.smartbus.ai.service.AiAssistantService;
import com.smartbus.ai.service.ChatHistoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/ai/conversations")
@Tag(name = "AI Chat History", description = "Authenticated persistent AI conversation management")
public class AiConversationController {

    private final ChatHistoryService chatHistoryService;
    private final AiAssistantService aiAssistantService;

    public AiConversationController(
        ChatHistoryService chatHistoryService,
        AiAssistantService aiAssistantService
    ) {
        this.chatHistoryService = chatHistoryService;
        this.aiAssistantService = aiAssistantService;
    }

    @GetMapping
    @Operation(summary = "List AI conversations", description = "Returns paginated AI conversation threads belonging to the authenticated user")
    public ResponseEntity<PagedConversationsResponse> listConversations(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size,
        Authentication authentication
    ) {
        return ResponseEntity.ok(chatHistoryService.getConversations(authentication, page, size));
    }

    @PostMapping
    @Operation(summary = "Create AI conversation", description = "Creates a new persistent AI conversation for the authenticated user")
    public ResponseEntity<ConversationResponse> createConversation(
        @Valid @RequestBody(required = false) CreateConversationRequest request,
        Authentication authentication
    ) {
        ConversationResponse created = chatHistoryService.createConversation(authentication, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/import")
    @Operation(summary = "Import guest AI conversations", description = "Imports browser guest AI conversations into the authenticated user's account without duplicates")
    public ResponseEntity<ImportGuestConversationsResponse> importGuestConversations(
        @Valid @RequestBody ImportGuestConversationsRequest request,
        Authentication authentication
    ) {
        return ResponseEntity.ok(chatHistoryService.importGuestConversations(authentication, request));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get AI conversation details", description = "Returns metadata and ordered messages for an owned conversation")
    public ResponseEntity<ConversationDetailResponse> getConversation(
        @PathVariable UUID id,
        Authentication authentication
    ) {
        return ResponseEntity.ok(chatHistoryService.getConversationDetail(authentication, id));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Rename AI conversation", description = "Updates the title of an owned AI conversation")
    public ResponseEntity<ConversationResponse> renameConversation(
        @PathVariable UUID id,
        @Valid @RequestBody RenameConversationRequest request,
        Authentication authentication
    ) {
        return ResponseEntity.ok(chatHistoryService.renameConversation(authentication, id, request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete AI conversation", description = "Deletes an owned AI conversation and its messages")
    public ResponseEntity<Void> deleteConversation(
        @PathVariable UUID id,
        Authentication authentication
    ) {
        chatHistoryService.deleteConversation(authentication, id);
        aiAssistantService.resetConversation(id.toString());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/messages")
    @Operation(summary = "Send message to AI conversation", description = "Sends a user message inside an owned conversation and returns the AI response")
    public ResponseEntity<AiChatResponse> sendMessage(
        @PathVariable UUID id,
        @Valid @RequestBody SendConversationMessageRequest request,
        Authentication authentication
    ) {
        AiChatRequest chatRequest = new AiChatRequest(
            request.message(),
            id.toString(),
            request.originContext(),
            request.destinationContext(),
            request.dateContext()
        );
        return ResponseEntity.ok(aiAssistantService.chat(chatRequest, authentication));
    }
}
