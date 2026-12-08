package com.smartbus.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SendConversationMessageRequest(
    @NotBlank(message = "Please enter a question or message for the assistant.")
    @Size(max = 1000, message = "Message cannot exceed 1000 characters.")
    String message,
    @Size(max = 120)
    String originContext,
    @Size(max = 120)
    String destinationContext,
    @Size(max = 20)
    String dateContext
) {
}
