package com.smartbus.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RenameConversationRequest(
    @NotBlank(message = "Conversation title is required")
    @Size(max = 255, message = "Title cannot exceed 255 characters")
    String title
) {
}
