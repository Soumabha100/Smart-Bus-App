package com.smartbus.ai.dto;

import com.smartbus.ai.entity.AiConversation;

import java.time.LocalDateTime;
import java.util.UUID;

public record ConversationResponse(
    UUID id,
    String title,
    LocalDateTime createdAt,
    LocalDateTime updatedAt,
    long messageCount
) {
    public static ConversationResponse fromEntity(AiConversation conversation, long messageCount) {
        return new ConversationResponse(
            conversation.getId(),
            conversation.getTitle(),
            conversation.getCreatedAt(),
            conversation.getUpdatedAt(),
            messageCount
        );
    }
}
