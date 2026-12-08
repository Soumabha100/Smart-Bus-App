package com.smartbus.ai.service;

import com.smartbus.catalog.entity.BusCity;
import com.smartbus.catalog.entity.BusStop;
import com.smartbus.catalog.repository.BusCityRepository;
import com.smartbus.catalog.repository.BusStopRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Understands natural-language transit queries, handles spelling mistakes/aliases,
 * extracts origin/destination/date/fare/coach constraints, and merges multi-turn context.
 */
@Service
public class QueryUnderstandingService {

    private static final ZoneId KOLKATA_ZONE = ZoneId.of("Asia/Kolkata");

    private static final Pattern FROM_TO_PATTERN = Pattern.compile(
        "(?:from|starting\\s+from)\\s+([a-z\\s.-]{2,40}?)\\s+to\\s+([a-z\\s.-]{2,40}?)(?=\\s+(?:by|on|tomorrow|tmrw|today|this|next|under|below|within|in|for|with|morning|afternoon|evening|night|at|via)\\b|[?.!]|$)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DIRECT_TO_PATTERN = Pattern.compile(
        "\\b([a-z][a-z\\s.-]{1,30}?)\\s+to\\s+([a-z][a-z\\s.-]{1,30}?)(?=\\s+(?:by|on|tomorrow|tmrw|today|this|next|under|below|within|in|for|with|morning|afternoon|evening|night|at|via|bus|buses|fare|price|ticket)\\b|[?.!]|$)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DEST_ONLY_PATTERN = Pattern.compile(
        "(?:go\\s+to|travel\\s+to|reach|visit|buses\\s+to|bus\\s+to|to\\s+reach|heading\\s+to|towards)\\s+([a-z][a-z\\s.-]{1,32}?)(?=\\s+(?:by|on|tomorrow|tmrw|today|this|next|under|below|within|for|with|from|morning|afternoon|evening|night)\\b|[?.!]|$)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ORIGIN_ONLY_PATTERN = Pattern.compile(
        "(?:starting\\s+from|departing\\s+from|from)\\s+([a-z][a-z\\s.-]{1,32}?)(?=\\s+(?:tomorrow|tmrw|today|this|next|to|for|with|morning|afternoon|evening|night)\\b|[?.!]|$)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern CLOSEST_TO_PATTERN = Pattern.compile(
        "(?:closest|nearest|near)\\s+(?:to\\s+)?([a-z0-9\\s.-]{2,35}?)(?=\\s+(?:for|on|in)\\b|[?.!]|$)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern BUDGET_PATTERN = Pattern.compile(
        "(?:under|below|within|less\\s+than|max|budget|upto|up\\s+to)\\s*(?:rs\\.?|inr|₹)?\\s*(\\d{2,4})",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ISO_DATE_PATTERN = Pattern.compile("\\b(20\\d{2}-\\d{2}-\\d{2})\\b");
    private static final Pattern DMY_DATE_PATTERN = Pattern.compile("\\b(\\d{1,2})[-/](\\d{1,2})[-/](20\\d{2})\\b");

    private static final Map<String, String> PLACE_ALIASES = Map.ofEntries(
        Map.entry("calcutta", "Kolkata"),
        Map.entry("kalkata", "Kolkata"),
        Map.entry("kolkatta", "Kolkata"),
        Map.entry("kol", "Kolkata"),
        Map.entry("dharmatala", "Esplanade"),
        Map.entry("esplanad", "Esplanade"),
        Map.entry("esplande", "Esplanade"),
        Map.entry("diga", "Digha"),
        Map.entry("degha", "Digha"),
        Map.entry("siligri", "Siliguri"),
        Map.entry("shiliguri", "Siliguri"),
        Map.entry("darjiling", "Darjeeling"),
        Map.entry("darjeling", "Darjeeling"),
        Map.entry("darjelling", "Darjeeling"),
        Map.entry("howra", "Howrah"),
        Map.entry("haora", "Howrah"),
        Map.entry("durgapr", "Durgapur"),
        Map.entry("burdwan", "Bardhaman"),
        Map.entry("baharampur", "Berhampore"),
        Map.entry("berhampur", "Berhampore"),
        Map.entry("saltlake", "Salt Lake"),
        Map.entry("newtown", "New Town"),
        Map.entry("karunamoyi", "Karunamoyee"),
        Map.entry("babu ghat", "Babughat"),
        Map.entry("krishnagar", "Krishnanagar"),
        Map.entry("coochbehar", "Cooch Behar"),
        Map.entry("kochbihar", "Cooch Behar"),
        Map.entry("kalimpong", "Kalimpong"),
        Map.entry("mandarmani", "Mandarmani Beach"),
        Map.entry("mayapur", "Mayapur ISKCON")
    );

    private static final List<String> NOISE_TOKENS = List.of(
        "bus", "buses", "want", "to", "go", "travel", "from", "reach", "how", "can", "i",
        "are", "there", "any", "available", "tomorrow", "tmrw", "today", "morning", "evening",
        "afternoon", "night", "cheapest", "fastest", "first", "last", "please", "tell", "me",
        "find", "show", "get", "take", "which", "should", "need", "book", "ticket", "fare",
        "price", "under", "below", "between", "and", "direct", "change", "for", "a", "the", "my"
    );

    public record ParsedQuery(
        String rawSanitized,
        String intent,
        String origin,
        String destination,
        String nearLocation,
        String dateIso,
        boolean dateExplicitlyProvided,
        String timeSlot,
        boolean firstBusRequested,
        boolean lastBusRequested,
        boolean cheapestRequested,
        boolean fastestRequested,
        boolean compareGovtVsPrivate,
        Integer maxFareInr,
        Boolean isAc,
        String serviceType,
        String operatorKeyword,
        boolean isBareReply
    ) {}

    private final BusCityRepository cityRepository;
    private final BusStopRepository stopRepository;
    private final TextVectorEmbedder embedder;

    private volatile Map<String, String> knownPlaces = Map.of();
    private volatile Instant lastDictionarySync = Instant.EPOCH;

    public QueryUnderstandingService(
        BusCityRepository cityRepository,
        BusStopRepository stopRepository,
        TextVectorEmbedder embedder
    ) {
        this.cityRepository = cityRepository;
        this.stopRepository = stopRepository;
        this.embedder = embedder;
    }

    @Transactional(readOnly = true)
    public ParsedQuery parse(
        String rawMessage,
        ConversationMemoryService.ConversationState state,
        String uiOriginContext,
        String uiDestContext,
        String uiDateContext
    ) {
        ensurePlaceDictionary();
        String sanitized = embedder.sanitizeForPrompt(rawMessage);
        String lower = sanitized.toLowerCase(Locale.ROOT).trim();

        String extractedDate = extractDateIso(lower);
        boolean dateExplicit = extractedDate != null;
        if (extractedDate == null && uiDateContext != null && !uiDateContext.isBlank()
            && isFollowUpAskingTrips(lower)) {
            extractedDate = extractDateIso(uiDateContext.toLowerCase(Locale.ROOT));
        }

        String timeSlot = extractTimeSlot(lower);
        boolean firstBus = lower.contains("first bus") || lower.contains("earliest bus") || lower.contains("earliest");
        boolean lastBus = lower.contains("last bus") || lower.contains("latest bus") || lower.contains("final bus");
        boolean cheapest = lower.contains("cheapest") || lower.contains("lowest") || lower.contains("budget")
            || lower.contains("affordable") || lower.contains("inexpensive") || lower.contains("economical");
        boolean fastest = lower.contains("fastest") || lower.contains("quickest") || lower.contains("shortest time");
        boolean compare = lower.contains("compare") || lower.contains("govt vs private")
            || lower.contains("government and private") || lower.contains("government vs private")
            || (lower.contains("government") && lower.contains("private"));

        Integer maxFare = extractMaxFare(lower);
        Boolean isAc = extractAcPreference(lower);
        String operatorKw = extractOperatorKeyword(lower);
        String serviceType = extractServiceType(lower, operatorKw);

        String origin = null;
        String destination = null;
        String nearLocation = null;

        Matcher mFromTo = FROM_TO_PATTERN.matcher(lower);
        if (mFromTo.find()) {
            origin = resolvePlaceCandidate(mFromTo.group(1));
            destination = resolvePlaceCandidate(mFromTo.group(2));
        } else {
            Matcher mDirect = DIRECT_TO_PATTERN.matcher(lower);
            while (mDirect.find()) {
                String candO = resolvePlaceCandidate(mDirect.group(1));
                String candD = resolvePlaceCandidate(mDirect.group(2));
                if (candO != null && candD != null) {
                    origin = candO;
                    destination = candD;
                    break;
                }
            }
        }

        if (destination == null) {
            Matcher mDest = DEST_ONLY_PATTERN.matcher(lower);
            if (mDest.find()) {
                destination = resolvePlaceCandidate(mDest.group(1));
            }
        }
        if (origin == null) {
            Matcher mOrig = ORIGIN_ONLY_PATTERN.matcher(lower);
            if (mOrig.find()) {
                origin = resolvePlaceCandidate(mOrig.group(1));
            }
        }

        Matcher mClosest = CLOSEST_TO_PATTERN.matcher(lower);
        if (mClosest.find()) {
            nearLocation = resolvePlaceCandidate(mClosest.group(1));
        }

        // Scan known place tokens directly if regex didn't catch both
        List<String> mentionedPlaces = scanMentionedPlaces(lower);
        if (origin == null && destination == null && mentionedPlaces.size() >= 2) {
            origin = mentionedPlaces.get(0);
            destination = mentionedPlaces.get(1);
        } else if (origin != null && destination == null) {
            for (String p : mentionedPlaces) {
                if (!p.equalsIgnoreCase(origin)) {
                    destination = p;
                    break;
                }
            }
        } else if (destination != null && origin == null && mentionedPlaces.size() >= 2) {
            for (String p : mentionedPlaces) {
                if (!p.equalsIgnoreCase(destination)) {
                    origin = p;
                    break;
                }
            }
        } else if (destination == null && origin == null && mentionedPlaces.size() == 1) {
            String single = mentionedPlaces.get(0);
            if (state.getPendingSlot() == ConversationMemoryService.PendingSlot.ORIGIN) {
                origin = single;
            } else {
                destination = single;
            }
        }

        boolean isBareReply = mentionedPlaces.size() <= 1 && lower.split("\\s+").length <= 4;

        // Handle pending slot answers cleanly (e.g. User answers "Kolkata" or "Tomorrow")
        if (state.getPendingSlot() == ConversationMemoryService.PendingSlot.ORIGIN && origin == null && isBareReply) {
            String resolved = resolvePlaceCandidate(lower);
            if (resolved != null) {
                origin = resolved;
            }
        } else if (state.getPendingSlot() == ConversationMemoryService.PendingSlot.DESTINATION && destination == null && isBareReply) {
            String resolved = resolvePlaceCandidate(lower);
            if (resolved != null) {
                destination = resolved;
            }
        }

        // Apply UI search bar context if user says "these buses" or "compare options" without naming places
        if (origin == null && destination == null && state.getOrigin() == null && state.getDestination() == null
            && uiOriginContext != null && !uiOriginContext.isBlank()
            && uiDestContext != null && !uiDestContext.isBlank()
            && isContextReferringQuery(lower)) {
            origin = resolvePlaceCandidate(uiOriginContext.toLowerCase(Locale.ROOT));
            destination = resolvePlaceCandidate(uiDestContext.toLowerCase(Locale.ROOT));
        }

        String intent = classifyIntent(lower, origin, destination, firstBus, lastBus, cheapest, compare, nearLocation);

        // Merge with multi-turn context if user is asking a follow-up question
        boolean carriesForward = isFollowUpRouteQuery(intent, origin, destination, dateExplicit, state);
        String finalOrigin = origin != null ? origin : (carriesForward ? state.getOrigin() : null);
        String finalDest = destination != null ? destination : (carriesForward ? state.getDestination() : null);
        String finalDate = extractedDate != null ? extractedDate : (carriesForward ? state.getDateIso() : null);

        return new ParsedQuery(
            sanitized,
            intent,
            finalOrigin,
            finalDest,
            nearLocation,
            finalDate,
            dateExplicit,
            timeSlot != null ? timeSlot : (carriesForward ? state.getTimeSlot() : null),
            firstBus,
            lastBus,
            cheapest,
            fastest,
            compare,
            maxFare != null ? maxFare : (carriesForward ? state.getMaxPriceInr() : null),
            isAc != null ? isAc : (carriesForward ? state.getIsAc() : null),
            serviceType != null ? serviceType : (carriesForward ? state.getServiceType() : null),
            operatorKw != null ? operatorKw : (carriesForward ? state.getOperatorKeyword() : null),
            isBareReply
        );
    }

    private String classifyIntent(
        String lower,
        String origin,
        String destination,
        boolean firstBus,
        boolean lastBus,
        boolean cheapest,
        boolean compare,
        String nearLocation
    ) {
        if (lower.contains("cancel") || lower.contains("refund") || lower.contains("delay")) {
            return "CANCELLATION_POLICY";
        }
        if (lower.contains("how can i book") || lower.contains("how to book") || lower.contains("required for booking")
            || lower.contains("what information is required") || lower.contains("seat hold") || lower.contains("7 minute")) {
            return "BOOKING_HELP";
        }
        if (lower.contains("luggage") || lower.contains("baggage") || lower.contains("suitcase")) {
            return "BAGGAGE_POLICY";
        }
        if (lower.contains("student") || lower.contains("concession") || lower.contains("40%")) {
            return "FARE_CONCESSION";
        }
        if (lower.contains("boarding") || lower.contains("dropping") || lower.contains("stoppage")
            || nearLocation != null || lower.contains("closest") || lower.contains("nearest")
            || lower.contains("which bus should i take to reach")) {
            return "BOARDING_DROPPING";
        }
        if (lower.contains("direct bus") || lower.contains("change bus") || lower.contains("interchange")
            || lower.contains("connect") || "Darjeeling".equalsIgnoreCase(destination)) {
            return "INTERCHANGE_PLAN";
        }
        if (compare || cheapest || lower.contains("fare") || lower.contains("price") || lower.contains("cost")
            || lower.contains("under") || lower.contains("below")) {
            return "FARE_COMPARISON";
        }
        if (firstBus || lastBus || lower.contains("timing") || lower.contains("schedule")
            || lower.contains("how long") || lower.contains("duration") || lower.contains("time does")) {
            return "SCHEDULE_QUERY";
        }
        if (lower.contains("operator") && origin == null && destination == null) {
            return "OPERATOR_INFO";
        }
        if (lower.contains("better") && (origin != null || destination != null)) {
            return "OPERATOR_INFO";
        }
        if (origin != null || destination != null || lower.contains("bus")) {
            return "ROUTE_SEARCH";
        }
        return "GENERAL_QA";
    }

    private boolean isFollowUpRouteQuery(
        String intent,
        String origin,
        String destination,
        boolean dateExplicit,
        ConversationMemoryService.ConversationState state
    ) {
        if (state.getOrigin() == null && state.getDestination() == null) {
            return false;
        }
        if (origin != null && destination != null) {
            return false;
        }
        if (state.getPendingSlot() != ConversationMemoryService.PendingSlot.NONE) {
            return true;
        }
        return dateExplicit || intent.equals("FARE_COMPARISON") || intent.equals("SCHEDULE_QUERY")
            || intent.equals("BOARDING_DROPPING") || intent.equals("OPERATOR_INFO")
            || intent.equals("INTERCHANGE_PLAN");
    }

    private boolean isFollowUpAskingTrips(String lower) {
        return lower.contains("these") || lower.contains("this route") || lower.contains("selected route");
    }

    private boolean isContextReferringQuery(String lower) {
        return lower.contains("this route") || lower.contains("these buses") || lower.contains("cheapest")
            || lower.contains("compare") || lower.contains("operator");
    }

    public String resolvePlaceCandidate(String rawFragment) {
        if (rawFragment == null || rawFragment.isBlank()) return null;
        ensurePlaceDictionary();

        String cleaned = cleanNoiseTokens(rawFragment);
        if (cleaned.isEmpty()) return null;

        if (PLACE_ALIASES.containsKey(cleaned)) {
            return PLACE_ALIASES.get(cleaned);
        }
        if (knownPlaces.containsKey(cleaned)) {
            return knownPlaces.get(cleaned);
        }

        // Substring match against known multi-word places
        for (Map.Entry<String, String> entry : knownPlaces.entrySet()) {
            if (entry.getKey().length() >= 4 && (cleaned.equals(entry.getKey()) || cleaned.contains(entry.getKey()))) {
                return entry.getValue();
            }
        }

        // Fuzzy Levenshtein match for spelling mistakes (e.g. "siligri" -> "Siliguri", "diga" -> "Digha")
        String bestMatch = null;
        int bestDist = Integer.MAX_VALUE;
        for (Map.Entry<String, String> entry : knownPlaces.entrySet()) {
            String key = entry.getKey();
            if (Math.abs(key.length() - cleaned.length()) <= 2 && cleaned.length() >= 4) {
                int dist = embedder.levenshteinDistance(cleaned, key);
                int threshold = key.length() >= 7 ? 2 : 1;
                if (dist <= threshold && dist < bestDist) {
                    bestDist = dist;
                    bestMatch = entry.getValue();
                }
            }
        }
        if (bestMatch != null) return bestMatch;

        // Also check aliases with Levenshtein
        for (Map.Entry<String, String> alias : PLACE_ALIASES.entrySet()) {
            if (embedder.isFuzzyMatch(cleaned, alias.getKey())) {
                return alias.getValue();
            }
        }
        return null;
    }

    private List<String> scanMentionedPlaces(String lower) {
        List<String> found = new ArrayList<>();
        String normalized = embedder.normalize(lower);
        String[] words = normalized.split("\\s+");

        // Check bigrams first, then unigrams
        for (int i = 0; i < words.length; i++) {
            if (i + 1 < words.length) {
                String bigram = words[i] + " " + words[i + 1];
                String resolvedBigram = resolveExactOrFuzzyPlace(bigram);
                if (resolvedBigram != null && !found.contains(resolvedBigram)) {
                    found.add(resolvedBigram);
                    i++;
                    continue;
                }
            }
            String word = words[i];
            if (NOISE_TOKENS.contains(word) || word.length() < 3) continue;
            String resolved = resolveExactOrFuzzyPlace(word);
            if (resolved != null && !found.contains(resolved)) {
                found.add(resolved);
            }
        }
        return found;
    }

    private String resolveExactOrFuzzyPlace(String token) {
        if (PLACE_ALIASES.containsKey(token)) return PLACE_ALIASES.get(token);
        if (knownPlaces.containsKey(token)) return knownPlaces.get(token);
        if (token.length() < 4) return null;
        for (Map.Entry<String, String> alias : PLACE_ALIASES.entrySet()) {
            if (embedder.isFuzzyMatch(token, alias.getKey())) return alias.getValue();
        }
        for (Map.Entry<String, String> entry : knownPlaces.entrySet()) {
            if (entry.getKey().length() >= 4 && embedder.isFuzzyMatch(token, entry.getKey())) {
                return entry.getValue();
            }
        }
        return null;
    }

    private String cleanNoiseTokens(String raw) {
        String norm = embedder.normalize(raw);
        String[] parts = norm.split("\\s+");
        List<String> kept = new ArrayList<>();
        for (String p : parts) {
            if (!p.isEmpty() && !NOISE_TOKENS.contains(p)) {
                kept.add(p);
            }
        }
        return String.join(" ", kept).trim();
    }

    private String extractDateIso(String lower) {
        LocalDate today = LocalDate.now(KOLKATA_ZONE);
        if (lower.contains("day after tomorrow") || lower.contains("parso")) {
            return today.plusDays(2).toString();
        }
        if (lower.contains("tomorrow") || lower.contains("tmrw") || lower.contains("tommorow") || lower.contains("tomorow")) {
            return today.plusDays(1).toString();
        }
        if (lower.contains("today") || lower.contains("tonight")) {
            return today.toString();
        }
        if (lower.contains("weekend")) {
            int diff = DayOfWeek.SATURDAY.getValue() - today.getDayOfWeek().getValue();
            if (diff <= 0) diff += 7;
            return today.plusDays(diff).toString();
        }

        for (DayOfWeek dow : DayOfWeek.values()) {
            String dayName = dow.name().toLowerCase(Locale.ROOT);
            if (lower.contains(dayName)) {
                int diff = dow.getValue() - today.getDayOfWeek().getValue();
                if (diff < 0 || (diff == 0 && lower.contains("next"))) diff += 7;
                return today.plusDays(diff).toString();
            }
        }

        Matcher iso = ISO_DATE_PATTERN.matcher(lower);
        if (iso.find()) {
            try {
                return LocalDate.parse(iso.group(1)).toString();
            } catch (Exception ignored) {
                // ignore malformed date
            }
        }

        Matcher dmy = DMY_DATE_PATTERN.matcher(lower);
        if (dmy.find()) {
            try {
                int d = Integer.parseInt(dmy.group(1));
                int m = Integer.parseInt(dmy.group(2));
                int y = Integer.parseInt(dmy.group(3));
                return LocalDate.of(y, m, d).format(DateTimeFormatter.ISO_LOCAL_DATE);
            } catch (Exception ignored) {
                // ignore invalid calendar date
            }
        }
        return null;
    }

    private String extractTimeSlot(String lower) {
        if (lower.contains("morning")) return "morning";
        if (lower.contains("afternoon")) return "afternoon";
        if (lower.contains("evening")) return "evening";
        if (lower.contains("night") || lower.contains("overnight")) return "night";
        return null;
    }

    private Integer extractMaxFare(String lower) {
        Matcher m = BUDGET_PATTERN.matcher(lower);
        if (m.find()) {
            try {
                return Integer.parseInt(m.group(1));
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private Boolean extractAcPreference(String lower) {
        if (lower.contains("non-ac") || lower.contains("non ac") || lower.contains("ordinary")) {
            return Boolean.FALSE;
        }
        if (lower.contains("volvo") || lower.contains("scania") || lower.matches(".*\\bac\\b.*")) {
            return Boolean.TRUE;
        }
        return null;
    }

    private String extractOperatorKeyword(String lower) {
        if (lower.contains("wbtc") || lower.contains("cstc") || lower.contains("ctc")) return "WBTC";
        if (lower.contains("sbstc")) return "SBSTC";
        if (lower.contains("nbstc")) return "NBSTC";
        if (lower.contains("green line") || lower.contains("greenline")) return "Green Line";
        if (lower.contains("shyamoli") || embedder.isFuzzyMatch(lower, "shyamoli")) return "Shyamoli";
        if (lower.contains("royal cruiser")) return "Royal Cruiser";
        if (lower.contains("cityflo")) return "Cityflo";
        return null;
    }

    private String extractServiceType(String lower, String operatorKw) {
        if (lower.contains("compare") || (lower.contains("government") && lower.contains("private"))) {
            return null;
        }
        if (lower.contains("government") || lower.contains("govt")
            || "WBTC".equals(operatorKw) || "SBSTC".equals(operatorKw) || "NBSTC".equals(operatorKw)) {
            return "Government";
        }
        if (lower.contains("private")
            || "Green Line".equals(operatorKw) || "Shyamoli".equals(operatorKw)
            || "Royal Cruiser".equals(operatorKw) || "Cityflo".equals(operatorKw)) {
            return "Private";
        }
        return null;
    }

    private void ensurePlaceDictionary() {
        if (!knownPlaces.isEmpty() && lastDictionarySync.isAfter(Instant.now().minusSeconds(600))) {
            return;
        }
        synchronized (this) {
            if (!knownPlaces.isEmpty() && lastDictionarySync.isAfter(Instant.now().minusSeconds(600))) {
                return;
            }
            Map<String, String> map = new LinkedHashMap<>();
            // Known North Bengal hill destination recognized for honest interchange guidance
            map.put("darjeeling", "Darjeeling");
            for (BusCity city : cityRepository.searchCities("")) {
                map.putIfAbsent(embedder.normalize(city.getCityName()), city.getCityName());
                map.putIfAbsent(embedder.normalize(city.getDistrict()), city.getCityName());
            }
            List<BusStop> stops = new ArrayList<>(stopRepository.searchStops("", ""));
            stops.sort(Comparator.comparingInt(s -> s.getStopName().length()));
            for (BusStop stop : stops) {
                map.putIfAbsent(embedder.normalize(stop.getStopName()), stop.getStopName());
                map.putIfAbsent(embedder.normalize(stop.getLocality()), stop.getLocality());
                map.putIfAbsent(embedder.normalize(stop.getDistrict()), stop.getDistrict());
            }
            map.put("darjeeling", "Darjeeling");
            this.knownPlaces = Map.copyOf(map);
            this.lastDictionarySync = Instant.now();
        }
    }
}
