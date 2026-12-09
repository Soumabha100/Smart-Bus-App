package com.smartbus.ai.dto;

import com.smartbus.ai.entity.AiChatMessage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public record ImportGuestConversationsRequest(
    @NotEmpty(message = "At least one conversation is required for import.")
    @Size(max = 25, message = "Cannot import more than 25 conversations at once.")
    List<@Valid GuestConversationImportItem> conversations
) {
    public record GuestConversationImportItem(
        @Size(max = 120)
        String guestId,
        @Size(max = 255, message = "Title cannot exceed 255 characters.")
        String title,
        Instant createdAt,
        Instant updatedAt,
        @NotEmpty(message = "Imported conversation must contain at least one message.")
        @Size(max = 100, message = "Imported conversation cannot exceed 100 messages.")
        List<@Valid GuestMessageImportItem> messages
    ) {
    }

    public record GuestMessageImportItem(
        @NotNull(message = "Message role is required.")
        AiChatMessage.Role role,
        @NotBlank(message = "Message content cannot be blank.")
        @Size(max = 4000, message = "Message content cannot exceed 4000 characters.")
        String content,
        Instant createdAt
    ) {
    }
}
