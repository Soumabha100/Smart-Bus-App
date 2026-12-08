package com.smartbus.ai.dto;

import java.util.List;

public record AiChatResponse(
    String conversationId,
    String reply,
    String intent,
    String informationSource,
    String verificationNote,
    String lastUpdated,
    boolean awaitingClarification,
    String missingSlot,
    SearchPrefillDto searchPrefill,
    List<BusRecommendationDto> recommendations,
    List<String> followUpSuggestions
) {
}
