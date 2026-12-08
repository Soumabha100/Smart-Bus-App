package com.smartbus.ai.dto;

import java.util.List;

public record PagedConversationsResponse(
    List<ConversationResponse> items,
    int page,
    int size,
    long totalElements,
    int totalPages,
    boolean hasNext,
    boolean hasPrevious
) {
}
