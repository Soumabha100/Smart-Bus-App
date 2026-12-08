package com.smartbus.ai.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbus.ai.dto.AiChatRequest;
import com.smartbus.ai.dto.AiChatRequest.GuestContextMessage;
import com.smartbus.ai.dto.AiChatResponse;
import com.smartbus.ai.dto.AiSuggestionGroupDto;
import com.smartbus.ai.dto.BusRecommendationDto;
import com.smartbus.ai.dto.ChatMessageResponse;
import com.smartbus.ai.dto.ConversationResponse;
import com.smartbus.ai.dto.CreateConversationRequest;
import com.smartbus.ai.dto.SearchPrefillDto;
import com.smartbus.ai.entity.AiChatMessage;
import com.smartbus.ai.service.BusKnowledgeRagService.RetrievedChunk;
import com.smartbus.ai.service.BusTransitQueryService.StructuredQueryResult;
import com.smartbus.ai.service.ConversationMemoryService.ConversationState;
import com.smartbus.ai.service.ConversationMemoryService.PendingSlot;
import com.smartbus.ai.service.QueryUnderstandingService.ParsedQuery;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Orchestrates One Go Bus AI Assistant: NLU parsing, multi-turn clarification,
 * live PostgreSQL route/fare retrieval, hybrid Vector RAG lookup, and grounded answer generation.
 */
@Service
public class AiAssistantService {

    private static final ZoneId KOLKATA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final int MAX_CONTEXT_MESSAGES = 6;

    private final ConversationMemoryService memoryService;
    private final QueryUnderstandingService queryUnderstandingService;
    private final BusTransitQueryService transitQueryService;
    private final BusKnowledgeRagService ragService;
    private final GeminiLlmClient geminiLlmClient;
    private final ChatHistoryService chatHistoryService;
    private final TextVectorEmbedder embedder;
    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    public AiAssistantService(
        ConversationMemoryService memoryService,
        QueryUnderstandingService queryUnderstandingService,
        BusTransitQueryService transitQueryService,
        BusKnowledgeRagService ragService,
        GeminiLlmClient geminiLlmClient
    ) {
        this(
            memoryService,
            queryUnderstandingService,
            transitQueryService,
            ragService,
            geminiLlmClient,
            null,
            new TextVectorEmbedder()
        );
    }

    @Autowired
    public AiAssistantService(
        ConversationMemoryService memoryService,
        QueryUnderstandingService queryUnderstandingService,
        BusTransitQueryService transitQueryService,
        BusKnowledgeRagService ragService,
        GeminiLlmClient geminiLlmClient,
        ChatHistoryService chatHistoryService,
        TextVectorEmbedder embedder
    ) {
        this.memoryService = memoryService;
        this.queryUnderstandingService = queryUnderstandingService;
        this.transitQueryService = transitQueryService;
        this.ragService = ragService;
        this.geminiLlmClient = geminiLlmClient;
        this.chatHistoryService = chatHistoryService;
        this.embedder = embedder != null ? embedder : new TextVectorEmbedder();
    }

    public AiChatResponse chat(AiChatRequest request) {
        return chat(request, SecurityContextHolder.getContext().getAuthentication());
    }

    public AiChatResponse chat(AiChatRequest request, Authentication authentication) {
        boolean authenticated = chatHistoryService != null && isAuthenticatedUser(authentication);
        UUID persistentConvId = null;
        ConversationState state;

        if (authenticated) {
            UUID requestedUuid = parseUuidOrNull(request.conversationId());
            List<ChatMessageResponse> priorMessages;
            if (requestedUuid != null) {
                // Step 1 & 3: Verify ownership before saving/loading and fetch prior turns
                priorMessages = chatHistoryService.getMessages(authentication, requestedUuid);
                persistentConvId = requestedUuid;
            } else {
                ConversationResponse created = chatHistoryService.createConversation(
                    authentication,
                    new CreateConversationRequest(null, request.message())
                );
                persistentConvId = created.id();
                priorMessages = List.of();
            }

            // Step 2: Save user's message in PostgreSQL
            chatHistoryService.saveUserMessage(authentication, persistentConvId, request.message());

            state = memoryService.getOrCreate(persistentConvId.toString());
            if (!state.hasContext() && !priorMessages.isEmpty()) {
                // Step 4: Reconstruct context from bounded recent persisted messages
                reconstructContextFromHistory(state, sliceRecentMessages(priorMessages));
            }
        } else {
            // Guest user: never persists to PostgreSQL; uses temporary memory + optional client context
            state = memoryService.getOrCreate(request.conversationId());
            if (!state.hasContext() && request.recentContext() != null && !request.recentContext().isEmpty()) {
                reconstructContextFromGuestTurns(state, sliceRecentGuestTurns(request.recentContext()));
            }
        }

        PendingSlot previousPending = state.getPendingSlot();

        ParsedQuery parsed = queryUnderstandingService.parse(
            request.message(),
            state,
            request.originContext(),
            request.destinationContext(),
            request.dateContext()
        );

        String lastUpdated = ragService.getFormattedLastUpdated();
        state.recordTurn("User", parsed.rawSanitized());

        // Check multi-turn clarification flow for trip-planning queries
        if (shouldAskOrigin(parsed, previousPending)) {
            state.setDestination(parsed.destination());
            state.setDateIso(parsed.dateIso());
            state.setPendingSlot(PendingSlot.ORIGIN);
            state.setLastIntent("FOLLOWUP_CLARIFICATION");
            String reply = "I can help you plan a bus trip to **" + parsed.destination()
                + "**. Where will you start your journey from? (For example: Kolkata, Howrah, or Durgapur)";
            state.recordTurn("Assistant", reply);
            if (authenticated) {
                chatHistoryService.saveAssistantMessage(authentication, persistentConvId, reply);
            }
            return new AiChatResponse(
                state.getConversationId(),
                reply,
                "FOLLOWUP_CLARIFICATION",
                "One Go Bus Conversational Planner",
                "Waiting for your starting city/stop before querying live catalog schedules.",
                lastUpdated,
                true,
                "origin",
                new SearchPrefillDto(null, parsed.destination(), parsed.dateIso(), null, null, null),
                List.of(),
                List.of("Kolkata", "Howrah", "Durgapur", "Salt Lake Karunamoyee")
            );
        }

        if (shouldAskDateAfterOriginClarification(parsed, previousPending)) {
            state.setOrigin(parsed.origin());
            state.setDestination(parsed.destination());
            state.setPendingSlot(PendingSlot.DATE);
            state.setLastIntent("FOLLOWUP_CLARIFICATION");
            String reply = "Got it — starting from **" + parsed.origin() + "** to **" + parsed.destination()
                + "**. What date would you like to travel? (You can say Today, Tomorrow, or a specific date)";
            state.recordTurn("Assistant", reply);
            if (authenticated) {
                chatHistoryService.saveAssistantMessage(authentication, persistentConvId, reply);
            }
            return new AiChatResponse(
                state.getConversationId(),
                reply,
                "FOLLOWUP_CLARIFICATION",
                "One Go Bus Conversational Planner",
                "Waiting for your travel date to check weekday/daily schedules and fares.",
                lastUpdated,
                true,
                "date",
                new SearchPrefillDto(parsed.origin(), parsed.destination(), null, null, null, null),
                List.of(),
                List.of("Today", "Tomorrow", "This Weekend")
            );
        }

        // Update active conversation state
        if (parsed.origin() != null) state.setOrigin(parsed.origin());
        if (parsed.destination() != null) state.setDestination(parsed.destination());
        if (parsed.dateIso() != null) state.setDateIso(parsed.dateIso());
        if (parsed.isAc() != null) state.setIsAc(parsed.isAc());
        if (parsed.serviceType() != null) state.setServiceType(parsed.serviceType());
        if (parsed.maxFareInr() != null) state.setMaxPriceInr(parsed.maxFareInr());
        if (parsed.timeSlot() != null) state.setTimeSlot(parsed.timeSlot());
        if (parsed.operatorKeyword() != null) state.setOperatorKeyword(parsed.operatorKeyword());
        state.setPendingSlot(PendingSlot.NONE);
        state.setLastIntent(parsed.intent());

        List<RetrievedChunk> ragChunks = ragService.retrieveRelevantChunks(parsed.rawSanitized(), 4);

        boolean policyOnly = isPolicyIntent(parsed.intent())
            && parsed.origin() == null && parsed.destination() == null;

        StructuredQueryResult dbResult = policyOnly
            ? new StructuredQueryResult(List.of(), List.of(), null, false, false, false, "", List.of())
            : transitQueryService.queryCorridor(parsed, lastUpdated);

        String nearestStopNote = (parsed.nearLocation() != null)
            ? transitQueryService.findNearestStopsAdvisory(parsed.nearLocation())
            : "";

        String reply = buildGroundedReply(parsed, dbResult, ragChunks, nearestStopNote, state, lastUpdated);
        state.recordTurn("Assistant", reply);

        if (authenticated) {
            chatHistoryService.saveAssistantMessage(authentication, persistentConvId, reply);
        }

        List<BusRecommendationDto> combinedRecs = mergeRecommendations(dbResult);
        String sourceSummary = buildSourceSummary(dbResult, ragChunks);
        String verificationNote = buildVerificationNote(parsed, dbResult, policyOnly);
        SearchPrefillDto prefill = buildSearchPrefill(parsed, dbResult);
        List<String> followUps = buildFollowUps(parsed, dbResult);

        return new AiChatResponse(
            state.getConversationId(),
            reply,
            parsed.intent(),
            sourceSummary,
            verificationNote,
            lastUpdated,
            false,
            null,
            prefill,
            combinedRecs,
            followUps
        );
    }

    public void resetConversation(String conversationId) {
        memoryService.reset(conversationId);
    }

    public List<AiSuggestionGroupDto> getStarterSuggestions() {
        return List.of(
            new AiSuggestionGroupDto("Bus Routes & Connections", List.of(
                "How can I travel from Kolkata to Darjeeling by bus?",
                "Are there buses available from Kolkata to Digha?",
                "Which bus should I take to reach Esplanade?"
            )),
            new AiSuggestionGroupDto("Fares & Operators", List.of(
                "What is the cheapest bus from Kolkata to Digha?",
                "Compare government and private bus fares from Kolkata to Siliguri",
                "Which bus operator is better from Kolkata to Asansol?"
            )),
            new AiSuggestionGroupDto("Schedules & Stops", List.of(
                "What time does the first bus depart from Kolkata to Digha?",
                "What is the last bus timing from Kolkata to Siliguri?",
                "What are the boarding and dropping points for Kolkata to Durgapur?"
            )),
            new AiSuggestionGroupDto("Booking & Policies", List.of(
                "How can I book a bus ticket?",
                "How can I cancel my ticket and get a refund?",
                "What information is required for booking?"
            ))
        );
    }

    private boolean shouldAskOrigin(ParsedQuery parsed, PendingSlot previousPending) {
        if (!"ROUTE_SEARCH".equals(parsed.intent()) && !"INTERCHANGE_PLAN".equals(parsed.intent())
            && !"FARE_COMPARISON".equals(parsed.intent())) {
            return false;
        }
        if (parsed.origin() != null || parsed.destination() == null) {
            return false;
        }
        String lower = parsed.rawSanitized().toLowerCase();
        boolean tripPlanningPhrase = lower.contains("i want to go") || lower.contains("want to travel")
            || lower.contains("plan a trip") || lower.contains("going to");
        return tripPlanningPhrase && previousPending == PendingSlot.NONE;
    }

    private boolean shouldAskDateAfterOriginClarification(ParsedQuery parsed, PendingSlot previousPending) {
        return previousPending == PendingSlot.ORIGIN
            && parsed.origin() != null
            && parsed.destination() != null
            && parsed.dateIso() == null;
    }

    private boolean isPolicyIntent(String intent) {
        return "BOOKING_HELP".equals(intent)
            || "CANCELLATION_POLICY".equals(intent)
            || "BAGGAGE_POLICY".equals(intent)
            || "FARE_CONCESSION".equals(intent);
    }

    private String buildGroundedReply(
        ParsedQuery parsed,
        StructuredQueryResult dbResult,
        List<RetrievedChunk> ragChunks,
        String nearestStopNote,
        ConversationState state,
        String lastUpdated
    ) {
        if (geminiLlmClient.isConfigured()) {
            try {
                String factsJson = objectMapper.writeValueAsString(dbResult);
                List<String> snippets = ragChunks.stream()
                    .map(rc -> "[" + rc.chunk().title() + "] " + rc.chunk().content()
                        + " (Source: " + rc.chunk().source() + ")")
                    .toList();
                Optional<String> llmText = geminiLlmClient.generateGroundedAnswer(
                    parsed.rawSanitized(),
                    factsJson,
                    snippets,
                    state.getRecentTurns()
                );
                if (llmText.isPresent()) {
                    return llmText.get();
                }
            } catch (Exception ignored) {
                // Fall back seamlessly to deterministic grounded synthesis
            }
        }
        return synthesizeDeterministicReply(parsed, dbResult, ragChunks, nearestStopNote, lastUpdated);
    }

    private String synthesizeDeterministicReply(
        ParsedQuery parsed,
        StructuredQueryResult dbResult,
        List<RetrievedChunk> ragChunks,
        String nearestStopNote,
        String lastUpdated
    ) {
        if (isPolicyIntent(parsed.intent()) || ("OPERATOR_INFO".equals(parsed.intent()) && dbResult.recommendations().isEmpty())) {
            if (!ragChunks.isEmpty()) {
                RetrievedChunk primary = ragChunks.get(0);
                StringBuilder sb = new StringBuilder();
                sb.append("**").append(primary.chunk().title()).append("**\n\n");
                sb.append(primary.chunk().content());
                if ("OPERATOR_INFO".equals(parsed.intent())) {
                    List<String> ops = transitQueryService.listOperatorSummaries();
                    if (!ops.isEmpty()) {
                        sb.append("\n\n**Verified Operators in Catalog:**\n");
                        ops.stream().limit(6).forEach(op -> sb.append("• ").append(op).append("\n"));
                    }
                }
                sb.append("\n\n• **Source:** ").append(primary.chunk().source());
                sb.append("\n• **Last Updated:** ").append(lastUpdated);
                return sb.toString().trim();
            }
        }

        if (dbResult.darjeelingGatewayUsed()) {
            StringBuilder sb = new StringBuilder();
            sb.append("There is **no direct bus schedule to Darjeeling hill town** in the current One Go Bus catalog.\n\n");
            if (!dbResult.recommendations().isEmpty()) {
                sb.append("However, you can travel from **").append(parsed.origin()).append("** to **Siliguri Tenzing Norgay Central Bus Terminus** (the main gateway hub in Darjeeling district) via these verified services:\n");
                appendBulletHighlights(sb, dbResult.recommendations(), 4);
                sb.append("\n• **Connection Note:** After reaching Siliguri TNCBT, onward shared/hill transport to Darjeeling must be arranged locally (verified hill bus schedules in our database currently cover Siliguri → Kalimpong via Sevoke & Teesta Bazaar).");
            } else {
                sb.append("Verified long-distance services to Siliguri from ").append(parsed.origin())
                    .append(" were not found for those exact filters.");
            }
            return sb.toString();
        }

        if (!dbResult.hasDirectRoutes() && !dbResult.secondLegRecommendations().isEmpty()) {
            StringBuilder sb = new StringBuilder();
            sb.append("No single direct bus runs from **").append(parsed.origin()).append("** to **")
                .append(parsed.destination()).append("** in our catalog, so you will need **1 bus change at ")
                .append(dbResult.interchangeHub()).append("**:\n\n");
            sb.append("**Leg 1 (to ").append(dbResult.interchangeHub()).append("):**\n");
            appendBulletHighlights(sb, dbResult.recommendations(), 3);
            sb.append("\n**Leg 2 (from ").append(dbResult.interchangeHub()).append(" onward):**\n");
            appendBulletHighlights(sb, dbResult.secondLegRecommendations(), 3);
            return sb.toString().trim();
        }

        if (!dbResult.recommendations().isEmpty()) {
            String dateLabel = parsed.dateIso() != null
                ? parsed.dateIso()
                : LocalDate.now(KOLKATA_ZONE).toString() + " (catalog schedule)";
            StringBuilder sb = new StringBuilder();

            if (parsed.origin() != null && parsed.destination() != null) {
                sb.append("Here are verified catalog options for **").append(parsed.origin())
                    .append(" → ").append(parsed.destination()).append("** on **").append(dateLabel).append("**:\n");
            } else if (parsed.destination() != null) {
                sb.append("Here are verified buses serving **").append(parsed.destination()).append("**:\n");
            } else if (parsed.origin() != null) {
                sb.append("Here are verified buses departing from **").append(parsed.origin()).append("**:\n");
            } else {
                sb.append("Here are verified budget & express bus options matching your request:\n");
            }

            if (!dbResult.summaryStats().isBlank()) {
                sb.append("• **Summary:** ").append(dbResult.summaryStats()).append("\n");
            }

            if (parsed.firstBusRequested()) {
                BusRecommendationDto first = dbResult.recommendations().get(0);
                sb.append("• **Earliest Departure:** ").append(first.departure())
                    .append(" by ").append(first.operatorName()).append(" (₹").append(first.fareInr()).append(")\n");
            }
            if (parsed.lastBusRequested()) {
                BusRecommendationDto last = dbResult.recommendations().get(0);
                sb.append("• **Latest Scheduled Departure:** ").append(last.lastDeparture())
                    .append(" by ").append(last.operatorName()).append(" (₹").append(last.fareInr()).append(")\n");
            }
            if ("BOARDING_DROPPING".equals(parsed.intent()) && !dbResult.stopDetails().isEmpty()) {
                sb.append("\n**Key Boarding & Stopping Corridor:**\n");
                dbResult.stopDetails().stream().limit(3).forEach(line -> sb.append("• ").append(line).append("\n"));
            }
            if (!nearestStopNote.isBlank()) {
                sb.append("• ").append(nearestStopNote).append("\n");
            }
            if (parsed.compareGovtVsPrivate()) {
                sb.append("• **Comparison Tip:** Government services (WBTC / SBSTC / NBSTC) typically offer the lowest starting fares, while Private operators (Green Line, Shyamoli, Royal Cruiser) specialize in Volvo/Scania Multi-Axle AC coaches.\n");
            }

            sb.append("\nSee the verified schedule & fare breakdown below.");
            return sb.toString().trim();
        }

        // Fallback to top RAG knowledge or honest no-data explanation
        if (!ragChunks.isEmpty() && parsed.origin() == null && parsed.destination() == null) {
            RetrievedChunk top = ragChunks.get(0);
            return "**" + top.chunk().title() + "**\n\n" + top.chunk().content()
                + "\n\n• **Source:** " + top.chunk().source()
                + "\n• **Last Updated:** " + lastUpdated;
        }

        return "I checked the One Go Bus PostgreSQL catalog, and there are **no verified bus schedules** matching `"
            + (parsed.origin() != null ? parsed.origin() : "your origin")
            + " → "
            + (parsed.destination() != null ? parsed.destination() : "your destination")
            + "` with the selected filters.\n\n"
            + "• Try removing price or AC filters, or ask about major West Bengal corridors like **Kolkata ↔ Digha**, **Kolkata ↔ Siliguri**, **Kolkata ↔ Durgapur**, **Kolkata ↔ Asansol**, or **Kolkata city buses (Esplanade, Howrah, Sector V)**.";
    }

    private void appendBulletHighlights(StringBuilder sb, List<BusRecommendationDto> list, int max) {
        list.stream().limit(max).forEach(r -> sb.append("• **")
            .append(r.operatorName()).append("** (").append(r.serviceType()).append(" · ").append(r.coachType()).append(") — ")
            .append("Departs **").append(r.departure()).append("**, Arrives **").append(r.arrival()).append("** (")
            .append(r.duration()).append(") · From **₹").append(r.fareInr()).append("**\n"));
    }

    private List<BusRecommendationDto> mergeRecommendations(StructuredQueryResult dbResult) {
        if (dbResult.secondLegRecommendations().isEmpty()) {
            return dbResult.recommendations();
        }
        List<BusRecommendationDto> merged = new ArrayList<>(dbResult.recommendations());
        merged.addAll(dbResult.secondLegRecommendations());
        return merged;
    }

    private String buildSourceSummary(StructuredQueryResult dbResult, List<RetrievedChunk> ragChunks) {
        if (!dbResult.recommendations().isEmpty()) {
            return "One Go Bus PostgreSQL Catalog (bus_routes, bus_services, bus_stops, bus_operators)";
        }
        if (!ragChunks.isEmpty()) {
            return ragChunks.get(0).chunk().source();
        }
        return "One Go Bus Transit Knowledge Base";
    }

    private String buildVerificationNote(ParsedQuery parsed, StructuredQueryResult dbResult, boolean policyOnly) {
        if (policyOnly) {
            return "Policy information retrieved from verified One Go Bus documentation.";
        }
        if (dbResult.recommendations().isEmpty()) {
            return "Live availability cannot be verified because no matching route record was found in the catalog.";
        }
        if (dbResult.hasBookableCorridor()) {
            return "Catalog schedules and minimum fares are verified from PostgreSQL. Live per-seat availability is verified when selecting seats on the Results page.";
        }
        return "Route stops and typical timetable are retrieved from the One Go Bus directory; real-time seat inventory is unavailable for directory-only local routes.";
    }

    private SearchPrefillDto buildSearchPrefill(ParsedQuery parsed, StructuredQueryResult dbResult) {
        if (parsed.origin() == null || parsed.destination() == null || !dbResult.hasBookableCorridor()) {
            return null;
        }
        String effectiveDest = dbResult.darjeelingGatewayUsed() ? "Siliguri" : parsed.destination();
        String date = parsed.dateIso() != null ? parsed.dateIso() : LocalDate.now(KOLKATA_ZONE).toString();
        return new SearchPrefillDto(
            parsed.origin(),
            effectiveDest,
            date,
            parsed.maxFareInr(),
            parsed.isAc(),
            parsed.serviceType()
        );
    }

    private boolean isAuthenticatedUser(Authentication authentication) {
        return authentication != null
            && authentication.isAuthenticated()
            && !(authentication instanceof AnonymousAuthenticationToken);
    }

    private UUID parseUuidOrNull(String rawId) {
        if (rawId == null || rawId.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(rawId.trim());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private List<ChatMessageResponse> sliceRecentMessages(List<ChatMessageResponse> messages) {
        if (messages.size() <= MAX_CONTEXT_MESSAGES) {
            return messages;
        }
        return messages.subList(messages.size() - MAX_CONTEXT_MESSAGES, messages.size());
    }

    private List<GuestContextMessage> sliceRecentGuestTurns(List<GuestContextMessage> messages) {
        if (messages.size() <= MAX_CONTEXT_MESSAGES) {
            return messages;
        }
        return messages.subList(messages.size() - MAX_CONTEXT_MESSAGES, messages.size());
    }

    private void reconstructContextFromHistory(ConversationState state, List<ChatMessageResponse> priorMessages) {
        for (ChatMessageResponse msg : priorMessages) {
            boolean isUser = msg.role() == AiChatMessage.Role.USER;
            applyTurnToState(state, isUser, msg.content());
        }
    }

    private void reconstructContextFromGuestTurns(ConversationState state, List<GuestContextMessage> priorTurns) {
        for (GuestContextMessage turn : priorTurns) {
            if (turn == null || turn.content() == null || turn.content().isBlank()) continue;
            String role = turn.role() != null ? turn.role().trim().toUpperCase() : "USER";
            boolean isUser = "USER".equals(role);
            applyTurnToState(state, isUser, turn.content());
        }
    }

    private void applyTurnToState(ConversationState state, boolean isUser, String rawContent) {
        String sanitized = embedder.sanitizeForPrompt(rawContent);
        if (sanitized.isBlank()) return;

        if (isUser) {
            ParsedQuery priorParsed = queryUnderstandingService.parse(sanitized, state, null, null, null);
            if (priorParsed.origin() != null) state.setOrigin(priorParsed.origin());
            if (priorParsed.destination() != null) state.setDestination(priorParsed.destination());
            if (priorParsed.dateIso() != null) state.setDateIso(priorParsed.dateIso());
            if (priorParsed.isAc() != null) state.setIsAc(priorParsed.isAc());
            if (priorParsed.serviceType() != null) state.setServiceType(priorParsed.serviceType());
            if (priorParsed.maxFareInr() != null) state.setMaxPriceInr(priorParsed.maxFareInr());
            if (priorParsed.timeSlot() != null) state.setTimeSlot(priorParsed.timeSlot());
            if (priorParsed.operatorKeyword() != null) state.setOperatorKeyword(priorParsed.operatorKeyword());
            state.setLastIntent(priorParsed.intent());
            state.recordTurn("User", sanitized);
        } else {
            if (sanitized.contains("Where will you start your journey from")) {
                state.setPendingSlot(PendingSlot.ORIGIN);
            } else if (sanitized.contains("What date would you like to travel")) {
                state.setPendingSlot(PendingSlot.DATE);
            } else {
                state.setPendingSlot(PendingSlot.NONE);
            }
            state.recordTurn("Assistant", sanitized);
        }
    }

    private List<String> buildFollowUps(ParsedQuery parsed, StructuredQueryResult dbResult) {
        List<String> suggestions = new ArrayList<>();
        if (!dbResult.recommendations().isEmpty() && parsed.origin() != null && parsed.destination() != null) {
            if (!parsed.compareGovtVsPrivate()) {
                suggestions.add("Compare government and private buses for this route");
            }
            if (!parsed.cheapestRequested()) {
                suggestions.add("What is the cheapest bus option?");
            }
            suggestions.add("What are the boarding and dropping points?");
            suggestions.add("What is the last bus timing?");
        } else {
            suggestions.add("Are there buses available from Kolkata to Digha?");
            suggestions.add("How can I travel from Kolkata to Darjeeling by bus?");
            suggestions.add("How can I cancel my ticket?");
        }
        return suggestions.stream().distinct().limit(3).collect(Collectors.toList());
    }
}
