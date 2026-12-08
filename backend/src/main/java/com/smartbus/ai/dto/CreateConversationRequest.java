package com.smartbus.ai.dto;

import jakarta.validation.constraints.Size;

public record CreateConversationRequest(
    @Size(max = 255, message = "Title cannot exceed 255 characters")
    String title,
    @Size(max = 1000, message = "Initial message cannot exceed 1000 characters")
    String initialMessage
) {
}
