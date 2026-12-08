package com.smartbus.ai.repository;

import com.smartbus.ai.entity.AiKnowledgeDocument;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AiKnowledgeDocumentRepository extends JpaRepository<AiKnowledgeDocument, String> {

    List<AiKnowledgeDocument> findByCategory(String category);
}
