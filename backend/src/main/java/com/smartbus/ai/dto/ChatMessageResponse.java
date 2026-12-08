package com.smartbus.ai.dto;

import com.smartbus.ai.entity.AiChatMessage;

import java.time.LocalDateTime;
import java.util.UUID;

public record ChatMessageResponse(
    UUID id,
    UUID conversationId,
    AiChatMessage.Role role,
    String content,
    LocalDateTime createdAt
) {
    public static ChatMessageResponse fromEntity(AiChatMessage message) {
        return new ChatMessageResponse(
            message.getId(),
            message.getConversation().getId(),
            message.getRole(),
            message.getContent(),
            message.getCreatedAt()
        );
    }
}
