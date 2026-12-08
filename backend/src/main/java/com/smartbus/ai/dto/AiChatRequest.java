package com.smartbus.ai.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

public record AiChatRequest(
    @NotBlank(message = "Please enter a question or message for the assistant.")
    @Size(max = 1000, message = "Message cannot exceed 1000 characters.")
    String message,
    @Size(max = 100)
    String conversationId,
    @Size(max = 120)
    String originContext,
    @Size(max = 120)
    String destinationContext,
    @Size(max = 20)
    String dateContext,
    @Size(max = 12, message = "Guest context cannot exceed 12 recent turns.")
    List<@Valid GuestContextMessage> recentContext
) {
    public AiChatRequest(
        String message,
        String conversationId,
        String originContext,
        String destinationContext,
        String dateContext
    ) {
        this(message, conversationId, originContext, destinationContext, dateContext, null);
    }

    public record GuestContextMessage(
        @Size(max = 20)
        String role,
        @Size(max = 1000)
        String content
    ) {
    }
}
