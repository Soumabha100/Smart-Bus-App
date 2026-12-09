package com.smartbus.ai.service;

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
import com.smartbus.auth.entity.User;
import com.smartbus.auth.repository.UserRepository;
import com.smartbus.common.exception.InvalidCredentialsException;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Manages persistent AI conversation threads and turns for authenticated users.
 * User identity is resolved exclusively from Spring Security authentication context.
 */
@Service
public class ChatHistoryService {

    private static final String DEFAULT_TITLE = "New Conversation";
    private static final int MAX_TITLE_LENGTH = 80;
    private static final List<String> LEADING_PREFIXES = List.of(
        "are there buses available from ",
        "are there any buses from ",
        "are there buses from ",
        "show me buses from ",
        "search buses from ",
        "find a bus from ",
        "find buses from ",
        "could you tell me ",
        "can you tell me ",
        "tell me about ",
        "how can i ",
        "how do i ",
        "how to ",
        "what are the ",
        "what is the ",
        "i want to ",
        "could you ",
        "can you ",
        "please ",
        "show me ",
        "find "
    );
    private static final Set<String> LOWERCASE_CONNECTORS = Set.of(
        "to", "from", "and", "or", "in", "on", "at", "for", "of", "by", "via", "with"
    );

    private final AiConversationRepository conversationRepository;
    private final AiChatMessageRepository messageRepository;
    private final UserRepository userRepository;

    public ChatHistoryService(
        AiConversationRepository conversationRepository,
        AiChatMessageRepository messageRepository,
        UserRepository userRepository
    ) {
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public ConversationResponse createConversation(CreateConversationRequest request) {
        return createConversation(currentAuthentication(), request);
    }

    @Transactional
    public ConversationResponse createConversation(Authentication authentication, CreateConversationRequest request) {
        User owner = requireAuthenticatedUser(authentication);
        String resolvedTitle = resolveInitialTitle(request);
        AiConversation conversation = new AiConversation(owner, resolvedTitle);
        AiConversation saved = conversationRepository.save(conversation);
        return ConversationResponse.fromEntity(saved, 0L);
    }

    @Transactional
    public ChatMessageResponse saveUserMessage(UUID conversationId, String content) {
        return saveUserMessage(currentAuthentication(), conversationId, content);
    }

    @Transactional
    public ChatMessageResponse saveUserMessage(Authentication authentication, UUID conversationId, String content) {
        return saveMessageInternal(authentication, conversationId, AiChatMessage.Role.USER, content);
    }

    @Transactional
    public ChatMessageResponse saveAssistantMessage(UUID conversationId, String content) {
        return saveAssistantMessage(currentAuthentication(), conversationId, content);
    }

    @Transactional
    public ChatMessageResponse saveAssistantMessage(Authentication authentication, UUID conversationId, String content) {
        return saveMessageInternal(authentication, conversationId, AiChatMessage.Role.ASSISTANT, content);
    }

    @Transactional(readOnly = true)
    public List<ConversationResponse> getConversations() {
        return getConversations(currentAuthentication());
    }

    @Transactional(readOnly = true)
    public List<ConversationResponse> getConversations(Authentication authentication) {
        User owner = requireAuthenticatedUser(authentication);
        List<AiConversation> conversations = conversationRepository.findByUserIdOrderByUpdatedAtDesc(owner.getId());
        Map<UUID, Long> counts = loadMessageCounts(owner.getId());

        return conversations.stream()
            .map(c -> ConversationResponse.fromEntity(c, counts.getOrDefault(c.getId(), 0L)))
            .toList();
    }

    @Transactional(readOnly = true)
    public PagedConversationsResponse getConversations(Authentication authentication, int page, int size) {
        User owner = requireAuthenticatedUser(authentication);
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 50);

        Page<AiConversation> conversationPage = conversationRepository.findByUserIdOrderByUpdatedAtDesc(
            owner.getId(),
            PageRequest.of(safePage, safeSize)
        );
        Map<UUID, Long> counts = loadMessageCounts(owner.getId());

        List<ConversationResponse> items = conversationPage.getContent().stream()
            .map(c -> ConversationResponse.fromEntity(c, counts.getOrDefault(c.getId(), 0L)))
            .toList();

        return new PagedConversationsResponse(
            items,
            conversationPage.getNumber(),
            conversationPage.getSize(),
            conversationPage.getTotalElements(),
            conversationPage.getTotalPages(),
            conversationPage.hasNext(),
            conversationPage.hasPrevious()
        );
    }

    @Transactional(readOnly = true)
    public ConversationDetailResponse getConversationDetail(Authentication authentication, UUID conversationId) {
        User owner = requireAuthenticatedUser(authentication);
        AiConversation conversation = requireOwnedConversation(conversationId, owner.getId());
        List<ChatMessageResponse> messages = loadMessagesForOwnedConversation(conversationId, owner.getId());
        return ConversationDetailResponse.fromEntity(conversation, messages);
    }

    @Transactional(readOnly = true)
    public List<ChatMessageResponse> getMessages(UUID conversationId) {
        return getMessages(currentAuthentication(), conversationId);
    }

    @Transactional(readOnly = true)
    public List<ChatMessageResponse> getMessages(Authentication authentication, UUID conversationId) {
        User owner = requireAuthenticatedUser(authentication);
        requireOwnedConversation(conversationId, owner.getId());
        return loadMessagesForOwnedConversation(conversationId, owner.getId());
    }

    private List<ChatMessageResponse> loadMessagesForOwnedConversation(UUID conversationId, UUID ownerId) {
        return messageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(conversationId, ownerId)
            .stream()
            .map(ChatMessageResponse::fromEntity)
            .toList();
    }

    private Map<UUID, Long> loadMessageCounts(UUID userId) {
        Map<UUID, Long> counts = new HashMap<>();
        for (Object[] row : messageRepository.countMessagesByUserId(userId)) {
            counts.put((UUID) row[0], ((Number) row[1]).longValue());
        }
        return counts;
    }

    @Transactional
    public ConversationResponse renameConversation(UUID conversationId, RenameConversationRequest request) {
        return renameConversation(currentAuthentication(), conversationId, request);
    }

    @Transactional
    public ConversationResponse renameConversation(
        Authentication authentication,
        UUID conversationId,
        RenameConversationRequest request
    ) {
        if (request == null || request.title() == null || request.title().isBlank()) {
            throw new IllegalArgumentException("Conversation title must not be blank");
        }
        User owner = requireAuthenticatedUser(authentication);
        AiConversation conversation = requireOwnedConversation(conversationId, owner.getId());
        conversation.setTitle(request.title().trim());
        conversation.setUpdatedAt(LocalDateTime.now());
        AiConversation saved = conversationRepository.save(conversation);
        long msgCount = messageRepository.countByConversationIdAndUserId(saved.getId(), owner.getId());
        return ConversationResponse.fromEntity(saved, msgCount);
    }

    @Transactional
    public void deleteConversation(UUID conversationId) {
        deleteConversation(currentAuthentication(), conversationId);
    }

    @Transactional
    public void deleteConversation(Authentication authentication, UUID conversationId) {
        User owner = requireAuthenticatedUser(authentication);
        AiConversation conversation = requireOwnedConversation(conversationId, owner.getId());
        conversationRepository.delete(conversation);
    }

    public String generateTitle(String rawPrompt) {
        if (rawPrompt == null || rawPrompt.isBlank()) {
            return DEFAULT_TITLE;
        }
        String cleaned = rawPrompt.trim()
            .replaceAll("\\s+", " ")
            .replaceAll("[?!.]+$", "")
            .trim();
        if (cleaned.isEmpty()) {
            return DEFAULT_TITLE;
        }

        String lower = cleaned.toLowerCase(Locale.ROOT);
        for (String prefix : LEADING_PREFIXES) {
            if (lower.startsWith(prefix) && cleaned.length() > prefix.length()) {
                cleaned = cleaned.substring(prefix.length()).trim();
                break;
            }
        }

        if (cleaned.isEmpty()) {
            return DEFAULT_TITLE;
        }

        String formatted = formatSmartTitleCase(cleaned);
        if (formatted.length() <= MAX_TITLE_LENGTH) {
            return formatted;
        }
        int lastSpace = formatted.lastIndexOf(' ', MAX_TITLE_LENGTH);
        return (lastSpace > 20 ? formatted.substring(0, lastSpace) : formatted.substring(0, MAX_TITLE_LENGTH)).trim();
    }

    private ChatMessageResponse saveMessageInternal(
        Authentication authentication,
        UUID conversationId,
        AiChatMessage.Role role,
        String content
    ) {
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("Message content must not be blank");
        }
        User owner = requireAuthenticatedUser(authentication);
        AiConversation conversation = requireOwnedConversation(conversationId, owner.getId());

        String trimmedContent = content.trim();
        if (role == AiChatMessage.Role.USER && DEFAULT_TITLE.equals(conversation.getTitle())) {
            conversation.setTitle(generateTitle(trimmedContent));
        }

        AiChatMessage message = new AiChatMessage(conversation, role, trimmedContent);
        conversation.addMessage(message);
        AiChatMessage savedMessage = messageRepository.save(message);
        conversation.setUpdatedAt(LocalDateTime.now());
        conversationRepository.save(conversation);
        return ChatMessageResponse.fromEntity(savedMessage);
    }

    private String resolveInitialTitle(CreateConversationRequest request) {
        if (request == null) {
            return DEFAULT_TITLE;
        }
        if (request.title() != null && !request.title().isBlank()) {
            return request.title().trim();
        }
        if (request.initialMessage() != null && !request.initialMessage().isBlank()) {
            return generateTitle(request.initialMessage());
        }
        return DEFAULT_TITLE;
    }

    private String formatSmartTitleCase(String text) {
        String[] words = text.split("\\s+");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < words.length; i++) {
            String w = words[i];
            if (w.isEmpty()) continue;
            if (i > 0) sb.append(' ');

            String lower = w.toLowerCase(Locale.ROOT);
            if (i > 0 && LOWERCASE_CONNECTORS.contains(lower)) {
                sb.append(lower);
            } else if (w.equals(w.toUpperCase(Locale.ROOT)) && w.length() >= 2 && w.length() <= 6) {
                // Preserve uppercase acronyms like WBTC, SBSTC, NBSTC, AC
                sb.append(w);
            } else {
                sb.append(Character.toUpperCase(w.charAt(0)));
                if (w.length() > 1) {
                    sb.append(w.substring(1));
                }
            }
        }
        return sb.toString();
    }

    private AiConversation requireOwnedConversation(UUID conversationId, UUID userId) {
        if (conversationId == null) {
            throw new ResourceNotFoundException("Conversation ID is required");
        }
        return conversationRepository.findByIdAndUserId(conversationId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Conversation not found: " + conversationId));
    }

    private User requireAuthenticatedUser(Authentication authentication) {
        if (authentication == null
            || !authentication.isAuthenticated()
            || authentication instanceof AnonymousAuthenticationToken) {
            throw new InvalidCredentialsException("Authenticated user session is required");
        }

        Object principal = authentication.getPrincipal();
        if (principal instanceof User principalUser) {
            if (principalUser.getId() != null) {
                return userRepository.findById(principalUser.getId())
                    .orElseThrow(() -> new InvalidCredentialsException("Authenticated user not found"));
            }
            if (principalUser.getEmail() != null && !principalUser.getEmail().isBlank()) {
                return userRepository.findByEmail(principalUser.getEmail().trim().toLowerCase(Locale.ROOT))
                    .orElseThrow(() -> new InvalidCredentialsException("Authenticated user not found"));
            }
        }

        String name = authentication.getName();
        if (name == null || name.isBlank()) {
            throw new InvalidCredentialsException("Authenticated user not found");
        }
        return userRepository.findByEmail(name.trim().toLowerCase(Locale.ROOT))
            .orElseThrow(() -> new InvalidCredentialsException("Authenticated user not found"));
    }

    @Transactional
    public ImportGuestConversationsResponse importGuestConversations(
        Authentication authentication,
        ImportGuestConversationsRequest request
    ) {
        User owner = requireAuthenticatedUser(authentication);
        if (request == null || request.conversations() == null || request.conversations().isEmpty()) {
            return new ImportGuestConversationsResponse(0, 0, List.of());
        }

        LocalDateTime now = LocalDateTime.now();
        List<AiConversation> existingConversations = conversationRepository.findByUserIdOrderByUpdatedAtDesc(owner.getId());
        Map<String, List<UUID>> existingByNormalizedTitle = new HashMap<>();
        for (AiConversation existing : existingConversations) {
            String key = normalizeTitleKey(existing.getTitle());
            existingByNormalizedTitle.computeIfAbsent(key, ignored -> new ArrayList<>()).add(existing.getId());
        }

        Set<String> seenFingerprints = new HashSet<>();
        List<ConversationResponse> imported = new ArrayList<>();
        int skippedDuplicates = 0;

        for (ImportGuestConversationsRequest.GuestConversationImportItem item : request.conversations()) {
            if (item == null || item.messages() == null || item.messages().isEmpty()) {
                continue;
            }

            List<ImportGuestConversationsRequest.GuestMessageImportItem> validMessages = item.messages().stream()
                .filter(m -> m != null && m.role() != null && m.content() != null && !m.content().isBlank())
                .toList();
            if (validMessages.isEmpty()) {
                continue;
            }

            String resolvedTitle = resolveImportedTitle(item.title(), validMessages);
            String titleKey = normalizeTitleKey(resolvedTitle);
            String incomingFingerprint = buildFingerprint(
                titleKey,
                validMessages.stream().map(m -> m.role().name() + ":" + m.content().trim()).toList()
            );

            if (!seenFingerprints.add(incomingFingerprint)
                || hasMatchingExistingConversation(existingByNormalizedTitle.get(titleKey), owner.getId(), titleKey, incomingFingerprint)) {
                skippedDuplicates++;
                continue;
            }

            LocalDateTime convCreatedAt = sanitizeTimestamp(item.createdAt(), now, now);
            LocalDateTime prevMsgTime = convCreatedAt;

            AiConversation conversation = new AiConversation(owner, resolvedTitle);
            conversation.setCreatedAt(convCreatedAt);

            for (ImportGuestConversationsRequest.GuestMessageImportItem msgItem : validMessages) {
                LocalDateTime msgCreatedAt = sanitizeTimestamp(msgItem.createdAt(), prevMsgTime, now);
                if (msgCreatedAt.isBefore(prevMsgTime)) {
                    msgCreatedAt = prevMsgTime.plusNanos(1_000_000L);
                    if (msgCreatedAt.isAfter(now)) {
                        msgCreatedAt = prevMsgTime;
                    }
                }
                prevMsgTime = msgCreatedAt;

                AiChatMessage entity = new AiChatMessage(conversation, msgItem.role(), msgItem.content().trim());
                entity.setCreatedAt(msgCreatedAt);
                conversation.addImportedMessage(entity);
            }

            LocalDateTime convUpdatedAt = sanitizeTimestamp(item.updatedAt(), prevMsgTime, now);
            if (convUpdatedAt.isBefore(convCreatedAt)) {
                convUpdatedAt = prevMsgTime;
            }
            conversation.setUpdatedAt(convUpdatedAt);

            AiConversation saved = conversationRepository.save(conversation);
            imported.add(ConversationResponse.fromEntity(saved, validMessages.size()));
        }

        return new ImportGuestConversationsResponse(imported.size(), skippedDuplicates, imported);
    }

    private boolean hasMatchingExistingConversation(
        List<UUID> candidateIds,
        UUID ownerId,
        String titleKey,
        String targetFingerprint
    ) {
        if (candidateIds == null || candidateIds.isEmpty()) {
            return false;
        }
        for (UUID candidateId : candidateIds) {
            List<AiChatMessage> existingMessages = messageRepository.findByConversationIdAndUserIdOrderByCreatedAtAsc(
                candidateId,
                ownerId
            );
            String existingFingerprint = buildFingerprint(
                titleKey,
                existingMessages.stream().map(m -> m.getRole().name() + ":" + m.getContent().trim()).toList()
            );
            if (targetFingerprint.equals(existingFingerprint)) {
                return true;
            }
        }
        return false;
    }

    private String buildFingerprint(String normalizedTitle, List<String> serializedTurns) {
        return normalizedTitle + "|" + String.join("\n", serializedTurns);
    }

    private String normalizeTitleKey(String rawTitle) {
        if (rawTitle == null || rawTitle.isBlank()) {
            return DEFAULT_TITLE.toLowerCase(Locale.ROOT);
        }
        return rawTitle.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    private String resolveImportedTitle(
        String rawTitle,
        List<ImportGuestConversationsRequest.GuestMessageImportItem> messages
    ) {
        if (rawTitle != null && !rawTitle.isBlank() && !DEFAULT_TITLE.equalsIgnoreCase(rawTitle.trim())) {
            String trimmed = rawTitle.trim();
            return trimmed.length() > 255 ? trimmed.substring(0, 255) : trimmed;
        }
        return messages.stream()
            .filter(m -> m.role() == AiChatMessage.Role.USER)
            .map(ImportGuestConversationsRequest.GuestMessageImportItem::content)
            .findFirst()
            .map(this::generateTitle)
            .orElse(DEFAULT_TITLE);
    }

    private LocalDateTime sanitizeTimestamp(Instant rawInstant, LocalDateTime fallback, LocalDateTime upperBound) {
        if (rawInstant == null) {
            return fallback;
        }
        LocalDateTime converted = LocalDateTime.ofInstant(rawInstant, ZoneId.systemDefault());
        return converted.isAfter(upperBound) ? upperBound : converted;
    }

    private Authentication currentAuthentication() {
        return SecurityContextHolder.getContext().getAuthentication();
    }
}
