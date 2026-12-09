package com.smartbus.ai.repository;

import com.smartbus.ai.entity.AiConversation;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AiConversationRepository extends JpaRepository<AiConversation, UUID> {

    @Query("""
        SELECT c FROM AiConversation c
        WHERE c.user.id = :userId
        ORDER BY c.updatedAt DESC, c.createdAt DESC
        """)
    List<AiConversation> findByUserIdOrderByUpdatedAtDesc(@Param("userId") UUID userId);

    @Query(
        value = """
            SELECT c FROM AiConversation c
            WHERE c.user.id = :userId
            ORDER BY c.updatedAt DESC, c.createdAt DESC
            """,
        countQuery = """
            SELECT COUNT(c) FROM AiConversation c
            WHERE c.user.id = :userId
            """
    )
    Page<AiConversation> findByUserIdOrderByUpdatedAtDesc(
        @Param("userId") UUID userId,
        Pageable pageable
    );

    @Query("""
        SELECT c FROM AiConversation c
        WHERE c.id = :conversationId AND c.user.id = :userId
        """)
    Optional<AiConversation> findByIdAndUserId(
        @Param("conversationId") UUID conversationId,
        @Param("userId") UUID userId
    );

    @Query("""
        SELECT CASE WHEN COUNT(c) > 0 THEN TRUE ELSE FALSE END
        FROM AiConversation c
        WHERE c.id = :conversationId AND c.user.id = :userId
        """)
    boolean existsByIdAndUserId(
        @Param("conversationId") UUID conversationId,
        @Param("userId") UUID userId
    );
}
