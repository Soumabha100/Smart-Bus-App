package com.smartbus.ai.dto;

import java.util.List;

public record ImportGuestConversationsResponse(
    int importedCount,
    int skippedDuplicateCount,
    List<ConversationResponse> conversations
) {
}
