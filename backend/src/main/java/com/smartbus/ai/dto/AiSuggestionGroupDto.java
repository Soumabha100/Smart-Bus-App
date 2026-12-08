package com.smartbus.ai.dto;

import java.util.List;

public record AiSuggestionGroupDto(
    String category,
    List<String> prompts
) {
}
