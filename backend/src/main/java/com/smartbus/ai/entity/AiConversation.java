package com.smartbus.ai.entity;

import com.smartbus.auth.entity.User;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Persistent AI conversation thread owned by an authenticated One Go Bus user.
 * Guest conversations are stored exclusively in browser localStorage.
 */
@Entity
@Table(name = "ai_conversations")
public class AiConversation {

    private static final String DEFAULT_TITLE = "New Conversation";

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = true)
    @JoinColumn(name = "user_id", nullable = true)
    private User user;

    @Column(name = "title", nullable = false, length = 255)
    private String title = DEFAULT_TITLE;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @OneToMany(
        mappedBy = "conversation",
        cascade = CascadeType.ALL,
        orphanRemoval = true,
        fetch = FetchType.LAZY
    )
    @OrderBy("createdAt ASC")
    private List<AiChatMessage> messages = new ArrayList<>();

    public AiConversation() {}

    public AiConversation(User user, String title) {
        this.user = user;
        this.title = normalizeTitle(title);
    }

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        if (this.updatedAt == null) {
            this.updatedAt = now;
        }
        this.title = normalizeTitle(this.title);
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
        this.title = normalizeTitle(this.title);
    }

    public void addMessage(AiChatMessage message) {
        if (message == null) return;
        this.messages.add(message);
        message.setConversation(this);
        this.updatedAt = LocalDateTime.now();
    }

    public void addImportedMessage(AiChatMessage message) {
        if (message == null) return;
        this.messages.add(message);
        message.setConversation(this);
    }

    public void removeMessage(AiChatMessage message) {
        if (message == null) return;
        this.messages.remove(message);
        message.setConversation(null);
        this.updatedAt = LocalDateTime.now();
    }

    private String normalizeTitle(String rawTitle) {
        if (rawTitle == null || rawTitle.isBlank()) {
            return DEFAULT_TITLE;
        }
        String trimmed = rawTitle.trim();
        return trimmed.length() > 255 ? trimmed.substring(0, 255) : trimmed;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = normalizeTitle(title); }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public List<AiChatMessage> getMessages() { return messages; }
    public void setMessages(List<AiChatMessage> messages) { this.messages = messages; }
}
