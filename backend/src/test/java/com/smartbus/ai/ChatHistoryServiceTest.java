package com.smartbus.ai;

import com.smartbus.ai.dto.ChatMessageResponse;
import com.smartbus.ai.dto.ConversationDetailResponse;
import com.smartbus.ai.dto.ConversationResponse;
import com.smartbus.ai.dto.CreateConversationRequest;
import com.smartbus.ai.dto.ImportGuestConversationsRequest;
import com.smartbus.ai.dto.ImportGuestConversationsResponse;
import com.smartbus.ai.dto.PagedConversationsResponse;
import com.smartbus.ai.dto.RenameConversationRequest;
import com.smartbus.ai.entity.AiChatMessage;
import com.smartbus.ai.entity.AiConversation;
import com.smartbus.ai.repository.AiChatMessageRepository;
import com.smartbus.ai.repository.AiConversationRepository;
import com.smartbus.ai.service.ChatHistoryService;
import com.smartbus.auth.entity.Role;
import com.smartbus.auth.entity.User;
import com.smartbus.auth.repository.UserRepository;
import com.smartbus.common.exception.InvalidCredentialsException;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ChatHistoryServiceTest {

    private AiConversationRepository conversationRepository;
    private AiChatMessageRepository messageRepository;
    private UserRepository userRepository;
    private ChatHistoryService chatHistoryService;

    private User ownerUser;
    private UUID ownerId;
    private UUID otherUserId;
    private Authentication ownerAuth;

    @BeforeEach
    void setUp() {
        conversationRepository = mock(AiConversationRepository.class);
        messageRepository = mock(AiChatMessageRepository.class);
        userRepository = mock(UserRepository.class);
        chatHistoryService = new ChatHistoryService(conversationRepository, messageRepository, userRepository);

        ownerId = UUID.randomUUID();
        otherUserId = UUID.randomUUID();

        ownerUser = new User("Soumabha", "Majumder", "owner@example.com", "+91 9830011223", "hash", Role.PASSENGER);
        ownerUser.setId(ownerId);

        ownerAuth = new UsernamePasswordAuthenticationToken(
            ownerUser,
            null,
            List.of(new SimpleGrantedAuthority("ROLE_PASSENGER"))
        );
        SecurityContextHolder.getContext().setAuthentication(ownerAuth);

        when(userRepository.findById(ownerId)).thenReturn(Optional.of(ownerUser));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Creates conversation scoped to authenticated Spring Security user")
    void createConversationUsesAuthenticatedUser() {
        when(conversationRepository.save(any(AiConversation.class))).thenAnswer(inv -> {
            AiConversation conv = inv.getArgument(0);
            conv.setId(UUID.randomUUID());
            conv.setCreatedAt(LocalDateTime.now());
            conv.setUpdatedAt(LocalDateTime.now());
            return conv;
        });

        ConversationResponse response = chatHistoryService.createConversation(
            new CreateConversationRequest(null, "Find buses from Kolkata to Digha")
        );

        assertThat(response.id()).isNotNull();
        assertThat(response.title()).isEqualTo("Kolkata to Digha");
        assertThat(response.messageCount()).isZero();
    }

    @Test
    @DisplayName("Saves user and assistant messages and auto-titles default conversations")
    void saveUserAndAssistantMessages() {
        UUID convId = UUID.randomUUID();
        AiConversation conversation = new AiConversation(ownerUser, "New Conversation");
        conversation.setId(convId);
        conversation.setCreatedAt(LocalDateTime.now());
        conversation.setUpdatedAt(LocalDateTime.now());

        when(conversationRepository.findByIdAndUserId(convId, ownerId)).thenReturn(Optional.of(conversation));
        when(conversationRepository.save(any(AiConversation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(messageRepository.save(any(AiChatMessage.class))).thenAnswer(inv -> {
            AiChatMessage msg = inv.getArgument(0);
            msg.setId(UUID.randomUUID());
            msg.setCreatedAt(LocalDateTime.now());
            return msg;
        });

        ChatMessageResponse userMsg = chatHistoryService.saveUserMessage(convId, "How can I travel to Darjeeling?");
        ChatMessageResponse aiMsg = chatHistoryService.saveAssistantMessage(convId, "Take a bus to Siliguri TNCBT first.");

        assertThat(userMsg.role()).isEqualTo(AiChatMessage.Role.USER);
        assertThat(userMsg.conversationId()).isEqualTo(convId);
        assertThat(aiMsg.role()).isEqualTo(AiChatMessage.Role.ASSISTANT);
        assertThat(conversation.getTitle()).isEqualTo("Travel to Darjeeling");
    }

    @Test
    @DisplayName("Retrieves user conversations with message counts and ordered messages")
    void retrieveConversationsAndMessages() {
        UUID convId = UUID.randomUUID();
        AiConversation conversation = new AiConversation(ownerUser, "Kolkata to Digha");
        conversation.setId(convId);
        conversation.setCreatedAt(LocalDateTime.now());
        conversation.setUpdatedAt(LocalDateTime.now());

        AiChatMessage m1 = new AiChatMessage(conversation, AiChatMessage.Role.USER, "Find buses from Kolkata to Digha");
        m1.setId(UUID.randomUUID());
        m1.setCreatedAt(LocalDateTime.now());

        when(conversationRepository.findByUserIdOrderByUpdatedAtDesc(ownerId)).thenReturn(List.of(conversation));
        when(messageRepository.countMessagesByUserId(ownerId)).thenReturn(List.<Object[]>of(new Object[]{convId, 2L}));
        when(conversationRepository.findByIdAndUserId(convId, ownerId)).thenReturn(Optional.of(conversation));
        when(messageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(convId, ownerId))
            .thenReturn(List.of(m1));

        List<ConversationResponse> list = chatHistoryService.getConversations();
        assertThat(list).hasSize(1);
        assertThat(list.get(0).messageCount()).isEqualTo(2L);

        List<ChatMessageResponse> messages = chatHistoryService.getMessages(convId);
        assertThat(messages).hasSize(1);
        assertThat(messages.get(0).content()).isEqualTo("Find buses from Kolkata to Digha");
    }

    @Test
    @DisplayName("Renames and deletes owned conversation")
    void renameAndDeleteConversation() {
        UUID convId = UUID.randomUUID();
        AiConversation conversation = new AiConversation(ownerUser, "Old Title");
        conversation.setId(convId);
        conversation.setCreatedAt(LocalDateTime.now());
        conversation.setUpdatedAt(LocalDateTime.now());

        when(conversationRepository.findByIdAndUserId(convId, ownerId)).thenReturn(Optional.of(conversation));
        when(conversationRepository.save(any(AiConversation.class))).thenAnswer(inv -> inv.getArgument(0));
        when(messageRepository.countByConversationIdAndUserId(convId, ownerId)).thenReturn(3L);

        ConversationResponse renamed = chatHistoryService.renameConversation(
            convId,
            new RenameConversationRequest("Digha Weekend Plan")
        );
        assertThat(renamed.title()).isEqualTo("Digha Weekend Plan");
        assertThat(renamed.messageCount()).isEqualTo(3L);

        chatHistoryService.deleteConversation(convId);
        verify(conversationRepository).delete(conversation);
    }

    @Test
    @DisplayName("Prevents cross-user access and handles missing conversations cleanly")
    void enforcesOwnershipAndRejectsMissingOrUnauthenticated() {
        UUID otherConvId = UUID.randomUUID();
        when(conversationRepository.findByIdAndUserId(otherConvId, ownerId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> chatHistoryService.getMessages(otherConvId))
            .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> chatHistoryService.renameConversation(otherConvId, new RenameConversationRequest("Hacked")))
            .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> chatHistoryService.deleteConversation(otherConvId))
            .isInstanceOf(ResourceNotFoundException.class);
        verify(conversationRepository, never()).delete(any());

        // Also test unauthenticated / anonymous rejection
        SecurityContextHolder.clearContext();
        assertThatThrownBy(() -> chatHistoryService.getConversations())
            .isInstanceOf(InvalidCredentialsException.class);

        Authentication anon = new AnonymousAuthenticationToken(
            "anonKey",
            "anonymousUser",
            List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS"))
        );
        assertThatThrownBy(() -> chatHistoryService.createConversation(anon, new CreateConversationRequest("Test", null)))
            .isInstanceOf(InvalidCredentialsException.class);

        // Verify different authenticated user ID resolves independently
        User secondUser = new User("Other", "User", "other@example.com", "+91 9999999999", "h", Role.PASSENGER);
        ReflectionTestUtils.setField(secondUser, "id", otherUserId);
        when(userRepository.findById(otherUserId)).thenReturn(Optional.of(secondUser));
        Authentication otherAuth = new UsernamePasswordAuthenticationToken(secondUser, null, List.of());
        when(conversationRepository.findByIdAndUserId(otherConvId, otherUserId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> chatHistoryService.saveUserMessage(otherAuth, otherConvId, "hi"))
            .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("Generates clean titles matching expected prompt patterns")
    void generatesExpectedTitles() {
        assertThat(chatHistoryService.generateTitle("Find buses from Kolkata to Digha"))
            .isEqualTo("Kolkata to Digha");
        assertThat(chatHistoryService.generateTitle("How can I travel to Darjeeling?"))
            .isEqualTo("Travel to Darjeeling");
        assertThat(chatHistoryService.generateTitle("Student concession policy"))
            .isEqualTo("Student Concession Policy");
    }

    @Test
    @DisplayName("Paginates user conversations safely and returns conversation detail with messages")
    void returnsPagedConversationsAndDetailWithMessages() {
        UUID convId = UUID.randomUUID();
        AiConversation conversation = new AiConversation(ownerUser, "Kolkata to Digha");
        ReflectionTestUtils.setField(conversation, "id", convId);
        LocalDateTime now = LocalDateTime.now();
        ReflectionTestUtils.setField(conversation, "createdAt", now);
        ReflectionTestUtils.setField(conversation, "updatedAt", now);

        when(conversationRepository.findByUserIdOrderByUpdatedAtDesc(ownerId, PageRequest.of(0, 50)))
            .thenReturn(new PageImpl<>(List.of(conversation), PageRequest.of(0, 50), 1L));
        when(messageRepository.countMessagesByUserId(ownerId))
            .thenReturn(List.<Object[]>of(new Object[]{convId, 2L}));

        PagedConversationsResponse paged = chatHistoryService.getConversations(ownerAuth, -2, 200);
        assertThat(paged.page()).isEqualTo(0);
        assertThat(paged.size()).isEqualTo(50);
        assertThat(paged.totalElements()).isEqualTo(1L);
        assertThat(paged.items()).hasSize(1);
        assertThat(paged.items().get(0).messageCount()).isEqualTo(2L);

        AiChatMessage m1 = new AiChatMessage(conversation, AiChatMessage.Role.USER, "First question");
        ReflectionTestUtils.setField(m1, "id", UUID.randomUUID());
        ReflectionTestUtils.setField(m1, "createdAt", now);
        when(conversationRepository.findByIdAndUserId(convId, ownerId)).thenReturn(Optional.of(conversation));
        when(messageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(convId, ownerId))
            .thenReturn(List.of(m1));

        ConversationDetailResponse detail = chatHistoryService.getConversationDetail(ownerAuth, convId);
        assertThat(detail.id()).isEqualTo(convId);
        assertThat(detail.title()).isEqualTo("Kolkata to Digha");
        assertThat(detail.messageCount()).isEqualTo(1L);
        assertThat(detail.messages()).hasSize(1);
        assertThat(detail.messages().get(0).content()).isEqualTo("First question");
    }

    @Test
    @DisplayName("Imports guest conversations preserving message order, timestamps, ownership, and deduplication")
    void importsGuestConversationsSafelyWithoutDuplicates() {
        UUID existingConvId = UUID.randomUUID();
        AiConversation existingConv = new AiConversation(ownerUser, "Already Imported");
        ReflectionTestUtils.setField(existingConv, "id", existingConvId);
        when(conversationRepository.findByUserIdOrderByUpdatedAtDesc(ownerId))
            .thenReturn(List.of(existingConv));

        AiChatMessage existingMsg = new AiChatMessage(existingConv, AiChatMessage.Role.USER, "Duplicate question");
        when(messageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(existingConvId, ownerId))
            .thenReturn(List.of(existingMsg));

        when(conversationRepository.save(any(AiConversation.class))).thenAnswer(inv -> {
            AiConversation saved = inv.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", UUID.randomUUID());
            return saved;
        });

        Instant t1 = Instant.parse("2026-12-01T10:00:00Z");
        Instant t2 = Instant.parse("2026-12-01T10:01:00Z");
        Instant futureTs = Instant.now().plusSeconds(3600);

        ImportGuestConversationsRequest request = new ImportGuestConversationsRequest(List.of(
            // Duplicate of existing DB thread
            new ImportGuestConversationsRequest.GuestConversationImportItem(
                "guest-dup",
                "Already Imported",
                t1,
                t1,
                List.of(new ImportGuestConversationsRequest.GuestMessageImportItem(AiChatMessage.Role.USER, "Duplicate question", t1))
            ),
            // New valid thread with out-of-order/future timestamp that must be sanitized & ordered
            new ImportGuestConversationsRequest.GuestConversationImportItem(
                "guest-new-1",
                null,
                t1,
                t2,
                List.of(
                    new ImportGuestConversationsRequest.GuestMessageImportItem(AiChatMessage.Role.USER, "Find buses from Kolkata to Digha", t2),
                    new ImportGuestConversationsRequest.GuestMessageImportItem(AiChatMessage.Role.ASSISTANT, "SBSTC starts at 04:00.", futureTs)
                )
            ),
            // Duplicate within the same incoming batch
            new ImportGuestConversationsRequest.GuestConversationImportItem(
                "guest-new-1-copy",
                "Kolkata to Digha",
                t1,
                t2,
                List.of(
                    new ImportGuestConversationsRequest.GuestMessageImportItem(AiChatMessage.Role.USER, "Find buses from Kolkata to Digha", t2),
                    new ImportGuestConversationsRequest.GuestMessageImportItem(AiChatMessage.Role.ASSISTANT, "SBSTC starts at 04:00.", futureTs)
                )
            )
        ));

        ImportGuestConversationsResponse result = chatHistoryService.importGuestConversations(ownerAuth, request);

        assertThat(result.importedCount()).isEqualTo(1);
        assertThat(result.skippedDuplicateCount()).isEqualTo(2);
        assertThat(result.conversations()).hasSize(1);
        assertThat(result.conversations().get(0).title()).isEqualTo("Kolkata to Digha");
        assertThat(result.conversations().get(0).messageCount()).isEqualTo(2L);

        ArgumentCaptor<AiConversation> captor = ArgumentCaptor.forClass(AiConversation.class);
        verify(conversationRepository).save(captor.capture());
        AiConversation persisted = captor.getValue();
        assertThat(persisted.getUser().getId()).isEqualTo(ownerId);
        assertThat(persisted.getCreatedAt()).isEqualTo(LocalDateTime.ofInstant(t1, ZoneId.systemDefault()));
        assertThat(persisted.getMessages()).hasSize(2);
        assertThat(persisted.getMessages().get(0).getRole()).isEqualTo(AiChatMessage.Role.USER);
        assertThat(persisted.getMessages().get(1).getRole()).isEqualTo(AiChatMessage.Role.ASSISTANT);
        assertThat(persisted.getMessages().get(1).getCreatedAt()).isBeforeOrEqualTo(LocalDateTime.now());
    }
}
