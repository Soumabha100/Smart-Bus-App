package com.smartbus.ai.controller;

import com.smartbus.ai.dto.AiChatRequest;
import com.smartbus.ai.dto.AiChatResponse;
import com.smartbus.ai.dto.AiResetRequest;
import com.smartbus.ai.dto.AiSuggestionGroupDto;
import com.smartbus.ai.service.AiAssistantService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/ai")
@Tag(name = "AI Transit Assistant", description = "Context-aware RAG + database-grounded bus travel assistant")
public class AiAssistantController {

    private final AiAssistantService aiAssistantService;

    public AiAssistantController(AiAssistantService aiAssistantService) {
        this.aiAssistantService = aiAssistantService;
    }

    @PostMapping("/chat")
    @Operation(summary = "Ask One Go Bus AI Assistant", description = "Answers transit questions using live PostgreSQL bus catalog queries, Vector RAG knowledge retrieval, and multi-turn conversation memory")
    public ResponseEntity<AiChatResponse> chat(
        @Valid @RequestBody AiChatRequest request,
        Authentication authentication
    ) {
        return ResponseEntity.ok(aiAssistantService.chat(request, authentication));
    }

    @PostMapping("/reset")
    @Operation(summary = "Reset AI conversation context", description = "Clears multi-turn context for the given conversation ID")
    public ResponseEntity<Void> reset(@Valid @RequestBody(required = false) AiResetRequest request) {
        if (request != null && request.conversationId() != null) {
            aiAssistantService.resetConversation(request.conversationId());
        }
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/suggestions")
    @Operation(summary = "Get starter AI prompts", description = "Returns categorized sample questions supported by the One Go Bus catalog")
    public ResponseEntity<List<AiSuggestionGroupDto>> getSuggestions() {
        return ResponseEntity.ok(aiAssistantService.getStarterSuggestions());
    }
}
