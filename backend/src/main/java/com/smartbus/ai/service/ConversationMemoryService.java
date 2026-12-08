package com.smartbus.ai.service;

import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Maintains multi-turn transit context (origin, destination, date, filters, pending clarifications)
 * without storing passenger PII.
 */
@Service
public class ConversationMemoryService {

    private static final Duration SESSION_TTL = Duration.ofMinutes(30);
    private static final int MAX_SESSIONS = 1000;
    private static final int MAX_HISTORY_TURNS = 6;

    public enum PendingSlot {
        NONE,
        ORIGIN,
        DESTINATION,
        DATE
    }

    public static class ConversationState {
        private final String conversationId;
        private String origin;
        private String destination;
        private String dateIso;
        private PendingSlot pendingSlot = PendingSlot.NONE;
        private String lastIntent;
        private Boolean isAc;
        private String serviceType;
        private Integer maxPriceInr;
        private String timeSlot;
        private String operatorKeyword;
        private final Deque<String> recentTurns = new ArrayDeque<>();
        private Instant lastUpdated = Instant.now();

        public ConversationState(String conversationId) {
            this.conversationId = conversationId;
        }

        public String getConversationId() { return conversationId; }
        public String getOrigin() { return origin; }
        public void setOrigin(String origin) { this.origin = origin; }
        public String getDestination() { return destination; }
        public void setDestination(String destination) { this.destination = destination; }
        public String getDateIso() { return dateIso; }
        public void setDateIso(String dateIso) { this.dateIso = dateIso; }
        public PendingSlot getPendingSlot() { return pendingSlot; }
        public void setPendingSlot(PendingSlot pendingSlot) { this.pendingSlot = pendingSlot; }
        public String getLastIntent() { return lastIntent; }
        public void setLastIntent(String lastIntent) { this.lastIntent = lastIntent; }
        public Boolean getIsAc() { return isAc; }
        public void setIsAc(Boolean isAc) { this.isAc = isAc; }
        public String getServiceType() { return serviceType; }
        public void setServiceType(String serviceType) { this.serviceType = serviceType; }
        public Integer getMaxPriceInr() { return maxPriceInr; }
        public void setMaxPriceInr(Integer maxPriceInr) { this.maxPriceInr = maxPriceInr; }
        public String getTimeSlot() { return timeSlot; }
        public void setTimeSlot(String timeSlot) { this.timeSlot = timeSlot; }
        public String getOperatorKeyword() { return operatorKeyword; }
        public void setOperatorKeyword(String operatorKeyword) { this.operatorKeyword = operatorKeyword; }
        public Instant getLastUpdated() { return lastUpdated; }
        public void touch() { this.lastUpdated = Instant.now(); }

        public void recordTurn(String role, String sanitizedSummary) {
            if (sanitizedSummary == null || sanitizedSummary.isBlank()) return;
            String clipped = sanitizedSummary.length() > 220
                ? sanitizedSummary.substring(0, 220) + "..."
                : sanitizedSummary;
            recentTurns.addLast(role + ": " + clipped);
            while (recentTurns.size() > MAX_HISTORY_TURNS) {
                recentTurns.removeFirst();
            }
        }

        public List<String> getRecentTurns() {
            return new ArrayList<>(recentTurns);
        }

        public boolean hasContext() {
            return origin != null
                || destination != null
                || dateIso != null
                || pendingSlot != PendingSlot.NONE
                || !recentTurns.isEmpty();
        }
    }

    private final Map<String, ConversationState> sessions = new ConcurrentHashMap<>();

    public ConversationState getOrCreate(String requestedId) {
        evictStale();
        String id = (requestedId != null && !requestedId.isBlank())
            ? requestedId.trim()
            : "onego-ai-" + UUID.randomUUID().toString().substring(0, 8);
        ConversationState state = sessions.computeIfAbsent(id, ConversationState::new);
        state.touch();
        return state;
    }

    public void reset(String conversationId) {
        if (conversationId != null && !conversationId.isBlank()) {
            sessions.remove(conversationId.trim());
        }
    }

    private void evictStale() {
        Instant cutoff = Instant.now().minus(SESSION_TTL);
        sessions.entrySet().removeIf(entry -> entry.getValue().getLastUpdated().isBefore(cutoff));
        if (sessions.size() > MAX_SESSIONS) {
            sessions.entrySet().stream()
                .sorted(Map.Entry.comparingByValue((a, b) -> a.getLastUpdated().compareTo(b.getLastUpdated())))
                .limit(sessions.size() - MAX_SESSIONS)
                .map(Map.Entry::getKey)
                .toList()
                .forEach(sessions::remove);
        }
    }
}
