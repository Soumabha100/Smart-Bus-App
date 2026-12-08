package com.smartbus.ai.dto;

import jakarta.validation.constraints.Size;

public record AiResetRequest(
    @Size(max = 100)
    String conversationId
) {
}
