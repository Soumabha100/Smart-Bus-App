package com.smartbus.ai.repository;

import com.smartbus.ai.entity.AiChatMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface AiChatMessageRepository extends JpaRepository<AiChatMessage, UUID> {

    @Query("""
        SELECT m FROM AiChatMessage m
        WHERE m.conversation.id = :conversationId
          AND m.conversation.user.id = :userId
        ORDER BY m.createdAt ASC, m.id ASC
        """)
    List<AiChatMessage> findByConversationIdAndUserIdOrderByCreatedAtAsc(
        @Param("conversationId") UUID conversationId,
        @Param("userId") UUID userId
    );

    @Query("""
        SELECT m.conversation.id, COUNT(m)
        FROM AiChatMessage m
        WHERE m.conversation.user.id = :userId
        GROUP BY m.conversation.id
        """)
    List<Object[]> countMessagesByUserId(@Param("userId") UUID userId);

    @Query("""
        SELECT COUNT(m)
        FROM AiChatMessage m
        WHERE m.conversation.id = :conversationId
          AND m.conversation.user.id = :userId
        """)
    long countByConversationIdAndUserId(
        @Param("conversationId") UUID conversationId,
        @Param("userId") UUID userId
    );
}
