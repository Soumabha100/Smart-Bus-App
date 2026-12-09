package com.smartbus.ai.dto;

import com.smartbus.ai.entity.AiConversation;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record ConversationDetailResponse(
    UUID id,
    String title,
    LocalDateTime createdAt,
    LocalDateTime updatedAt,
    long messageCount,
    List<ChatMessageResponse> messages
) {
    public static ConversationDetailResponse fromEntity(
        AiConversation conversation,
        List<ChatMessageResponse> messages
    ) {
        return new ConversationDetailResponse(
            conversation.getId(),
            conversation.getTitle(),
            conversation.getCreatedAt(),
            conversation.getUpdatedAt(),
            messages.size(),
            messages
        );
    }
}
