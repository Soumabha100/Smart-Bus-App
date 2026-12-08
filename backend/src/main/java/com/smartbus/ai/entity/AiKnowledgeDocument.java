package com.smartbus.ai.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

@Entity
@Table(name = "ai_knowledge_documents")
public class AiKnowledgeDocument {

    @Id
    @Column(name = "doc_id", nullable = false, length = 120)
    private String docId;

    @Column(name = "category", nullable = false, length = 64)
    private String category;

    @Column(name = "title", nullable = false, length = 240)
    private String title;

    @Column(name = "content", nullable = false, columnDefinition = "TEXT")
    private String content;

    @Column(name = "tags", length = 500)
    private String tags;

    @Column(name = "source_name", nullable = false, length = 160)
    private String sourceName;

    @Column(name = "verification_status", nullable = false, length = 32)
    private String verificationStatus;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    public AiKnowledgeDocument() {}

    public String getDocId() { return docId; }
    public String getCategory() { return category; }
    public String getTitle() { return title; }
    public String getContent() { return content; }
    public String getTags() { return tags; }
    public String getSourceName() { return sourceName; }
    public String getVerificationStatus() { return verificationStatus; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
