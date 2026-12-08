package com.smartbus.ai;

import com.smartbus.ai.dto.AiChatRequest;
import com.smartbus.ai.dto.AiChatRequest.GuestContextMessage;
import com.smartbus.ai.dto.AiChatResponse;
import com.smartbus.ai.dto.ChatMessageResponse;
import com.smartbus.ai.dto.ConversationResponse;
import com.smartbus.ai.dto.CreateConversationRequest;
import com.smartbus.ai.entity.AiChatMessage;
import com.smartbus.ai.entity.AiKnowledgeDocument;
import com.smartbus.ai.repository.AiKnowledgeDocumentRepository;
import com.smartbus.ai.service.AiAssistantService;
import com.smartbus.ai.service.BusKnowledgeRagService;
import com.smartbus.ai.service.BusTransitQueryService;
import com.smartbus.ai.service.ChatHistoryService;
import com.smartbus.ai.service.ConversationMemoryService;
import com.smartbus.ai.service.GeminiLlmClient;
import com.smartbus.ai.service.QueryUnderstandingService;
import com.smartbus.ai.service.TextVectorEmbedder;
import com.smartbus.auth.entity.Role;
import com.smartbus.auth.entity.User;
import com.smartbus.catalog.entity.BusCity;
import com.smartbus.catalog.entity.BusOperator;
import com.smartbus.catalog.entity.BusRoute;
import com.smartbus.catalog.entity.BusService;
import com.smartbus.catalog.entity.BusStop;
import com.smartbus.catalog.repository.BusCityRepository;
import com.smartbus.catalog.repository.BusOperatorRepository;
import com.smartbus.catalog.repository.BusRouteRepository;
import com.smartbus.catalog.repository.BusRouteStopRepository;
import com.smartbus.catalog.repository.BusStopRepository;
import com.smartbus.catalog.service.RouteExplorerMapper;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AiAssistantServiceTest {

    private AiAssistantService aiAssistantService;
    private TextVectorEmbedder embedder;
    private ConversationMemoryService memoryService;
    private QueryUnderstandingService qus;
    private BusTransitQueryService tqs;
    private BusKnowledgeRagService rag;
    private GeminiLlmClient gemini;

    @BeforeEach
    void setUp() {
        embedder = new TextVectorEmbedder();
        memoryService = new ConversationMemoryService();

        BusCityRepository cityRepo = mock(BusCityRepository.class);
        BusStopRepository stopRepo = mock(BusStopRepository.class);
        BusRouteRepository routeRepo = mock(BusRouteRepository.class);
        BusRouteStopRepository routeStopRepo = mock(BusRouteStopRepository.class);
        BusOperatorRepository opRepo = mock(BusOperatorRepository.class);
        AiKnowledgeDocumentRepository docRepo = mock(AiKnowledgeDocumentRepository.class);

        BusCity kolkataCity = makeCity("CITY_KOLKATA", "Kolkata", "Kolkata");
        BusCity dighaCity = makeCity("CITY_DIGHA", "Digha", "Purba Medinipur");
        BusCity siliguriCity = makeCity("CITY_SILIGURI", "Siliguri", "Darjeeling");

        BusStop esplanade = makeStop("STP_ESPLANADE", "Esplanade", "Dharmatala", "Kolkata", 22.5649, 88.3517);
        BusStop dighaStand = makeStop("STP_DIGHA", "Digha Bus Stand", "Old Digha", "Purba Medinipur", 21.6266, 87.5074);
        BusStop siliguriStand = makeStop("STP_SILIGURI_TNCBT", "Siliguri Tenzing Norgay Central Bus Terminus", "Siliguri", "Darjeeling", 26.7161, 88.4236);

        BusOperator sbstc = makeOperator("OP_SBSTC", "South Bengal State Transport Corporation (SBSTC)", "Government");
        BusOperator greenLine = makeOperator("OP_PVT_GREENLINE", "SLS Green Line Paribahan Services Pvt Ltd", "Private");
        BusOperator nbstc = makeOperator("OP_NBSTC", "North Bengal State Transport Corporation (NBSTC)", "Government");

        BusRoute kolDighaGovt = makeRoute("RT_SBSTC_KOL_DGH_UP", "SBSTC-KOL-DGH", esplanade, dighaStand,
            "Kolaghat, Mecheda, Contai", sbstc, "SBSTC Kolkata - Digha", "Non-AC / AC Seater",
            true, "Seater", "CAL_DAILY", LocalTime.of(4, 0), LocalTime.of(23, 45), 30, 254, 155, "PARTIAL");

        BusRoute kolDighaPvt = makeRoute("RT_GL_KOL_DIG_UP", "GL-K02", esplanade, dighaStand,
            "Kolaghat, Contai, Mandarmani", greenLine, "Green Line Kolkata - Digha Volvo AC", "Volvo AC Seater (2+2)",
            true, "Seater", "CAL_DAILY", LocalTime.of(7, 30), LocalTime.of(7, 30), 1440, 225, 600, "VERIFIED");

        BusRoute kolSiliguriGovt = makeRoute("RT_NBSTC_KOL_SLG_UP", "NBSTC-KOL-SLG", esplanade, siliguriStand,
            "Krishnanagar, Malda, Raiganj", nbstc, "NBSTC Kolkata - Siliguri", "Volvo AC / Non-AC",
            true, "Sleeper/Seater", "CAL_DAILY", LocalTime.of(6, 30), LocalTime.of(20, 0), 60, 773, 454, "PARTIAL");

        BusRoute kolSiliguriPvt = makeRoute("RT_GL_KOL_SLG_UP", "GL-03", esplanade, siliguriStand,
            "Airport Gate 1, Barasat, Malda, Raiganj", greenLine, "Green Line Kolkata - Siliguri Volvo 9600 Sleeper",
            "Volvo 9600 Multi-Axle AC Sleeper (2+1)", true, "Sleeper", "CAL_DAILY",
            LocalTime.of(19, 0), LocalTime.of(19, 0), 1440, 780, 1000, "VERIFIED");

        when(cityRepo.searchCities("")).thenReturn(List.of(kolkataCity, dighaCity, siliguriCity));
        when(stopRepo.searchStops("", "")).thenReturn(List.of(esplanade, dighaStand, siliguriStand));
        when(stopRepo.searchStops("", "esplanade")).thenReturn(List.of(esplanade));

        when(cityRepo.findStopIdsByCityNameTerm("kolkata")).thenReturn(List.of("STP_ESPLANADE"));
        when(cityRepo.findStopIdsByCityNameTerm("digha")).thenReturn(List.of("STP_DIGHA"));
        when(cityRepo.findStopIdsByCityNameTerm("siliguri")).thenReturn(List.of("STP_SILIGURI_TNCBT"));
        when(cityRepo.findCityIdsByStopId("STP_ESPLANADE")).thenReturn(List.of("CITY_KOLKATA"));
        when(cityRepo.findCityIdsByStopId("STP_DIGHA")).thenReturn(List.of("CITY_DIGHA"));
        when(cityRepo.findCityIdsByStopId("STP_SILIGURI_TNCBT")).thenReturn(List.of("CITY_SILIGURI"));

        when(routeRepo.findTripsByStopSets(Set.of("STP_ESPLANADE"), Set.of("STP_DIGHA")))
            .thenReturn(List.of(kolDighaGovt, kolDighaPvt));
        when(routeRepo.findTripsByStopSets(Set.of("STP_ESPLANADE"), Set.of("STP_SILIGURI_TNCBT")))
            .thenReturn(List.of(kolSiliguriGovt, kolSiliguriPvt));
        when(routeRepo.findAllWithDetails())
            .thenReturn(List.of(kolDighaGovt, kolDighaPvt, kolSiliguriGovt, kolSiliguriPvt));
        when(routeStopRepo.findDetailedByRouteIds(anyList())).thenReturn(List.of());

        when(opRepo.findAll()).thenReturn(List.of(sbstc, greenLine, nbstc));
        when(opRepo.findAllWithRouteCounts()).thenReturn(List.of(
            new Object[]{"OP_SBSTC", "South Bengal State Transport Corporation (SBSTC)", "Government", 1L},
            new Object[]{"OP_PVT_GREENLINE", "SLS Green Line Paribahan Services Pvt Ltd", "Private", 2L}
        ));

        AiKnowledgeDocument cancelDoc = makeDoc(
            "KB_CANCELLATION_REFUND",
            "CANCELLATION_POLICY",
            "Ticket Cancellation and Refund Policy",
            "Cancellations made 2 or more hours prior to scheduled departure qualify for a 100% full refund processed within 15 minutes.",
            "cancel ticket cancellation refund",
            "One Go Bus Terms & FAQ"
        );
        AiKnowledgeDocument bookDoc = makeDoc(
            "KB_BOOKING_FLOW",
            "BOOKING_POLICY",
            "How to Book a Bus Ticket on One Go Bus",
            "Search origin, destination, and date, select seats for a 7-minute hold, enter passenger details, and pay via UPI or card.",
            "book ticket how to book seat hold",
            "One Go Bus Booking Guide"
        );
        when(docRepo.findAll()).thenReturn(List.of(cancelDoc, bookDoc));

        qus = new QueryUnderstandingService(cityRepo, stopRepo, embedder);
        tqs = new BusTransitQueryService(
            cityRepo, stopRepo, routeRepo, routeStopRepo, opRepo, new RouteExplorerMapper()
        );
        rag = new BusKnowledgeRagService(docRepo, opRepo, routeRepo, embedder);
        gemini = new GeminiLlmClient("", "gemini-2.5-flash");

        aiAssistantService = new AiAssistantService(memoryService, qus, tqs, rag, gemini);
    }

    @Test
    @DisplayName("Multi-turn clarification handles destination -> origin -> date flow")
    void multiTurnClarificationFlow() {
        AiChatResponse turn1 = aiAssistantService.chat(
            new AiChatRequest("I want to go to Digha.", "multi-1", null, null, null)
        );
        assertThat(turn1.awaitingClarification()).isTrue();
        assertThat(turn1.missingSlot()).isEqualTo("origin");

        AiChatResponse turn2 = aiAssistantService.chat(
            new AiChatRequest("Kolkata", "multi-1", null, null, null)
        );
        assertThat(turn2.awaitingClarification()).isTrue();
        assertThat(turn2.missingSlot()).isEqualTo("date");

        AiChatResponse turn3 = aiAssistantService.chat(
            new AiChatRequest("Tomorrow", "multi-1", null, null, null)
        );
        assertThat(turn3.awaitingClarification()).isFalse();
        assertThat(turn3.recommendations()).hasSize(2);
        assertThat(turn3.recommendations().get(0).fareInr()).isEqualTo(155);
    }

    @Test
    @DisplayName("Spelling mistakes resolve to verified West Bengal routes")
    void typoToleranceResolvesMisspelledCities() {
        AiChatResponse res = aiAssistantService.chat(
            new AiChatRequest("cheapest bus from kalkata to diga", "typo-1", null, null, null)
        );
        assertThat(res.recommendations()).isNotEmpty();
        assertThat(res.recommendations().get(0).fareInr()).isEqualTo(155);
        assertThat(res.recommendations().get(0).serviceType()).isEqualTo("Government");
    }

    @Test
    @DisplayName("Darjeeling query honestly explains Siliguri gateway without inventing hill schedules")
    void darjeelingInterchangeIsHonestAndGrounded() {
        AiChatResponse res = aiAssistantService.chat(
            new AiChatRequest("How can I travel from Kolkata to Darjeeling by bus?", "darj-1", null, null, null)
        );
        assertThat(res.reply()).containsIgnoringCase("no direct bus schedule to Darjeeling");
        assertThat(res.reply()).containsIgnoringCase("Siliguri");
        assertThat(res.recommendations()).isNotEmpty();
    }

    @Test
    @DisplayName("RAG answers cancellation & booking policy questions accurately")
    void ragAnswersCancellationPolicy() {
        AiChatResponse res = aiAssistantService.chat(
            new AiChatRequest("How can I cancel my ticket?", "pol-1", null, null, null)
        );
        assertThat(res.intent()).isEqualTo("CANCELLATION_POLICY");
        assertThat(res.reply()).contains("100% full refund");
        assertThat(res.informationSource()).contains("Terms & FAQ");
    }

    @Test
    @DisplayName("Compare government and private bus fares returns breakdown")
    void compareGovernmentAndPrivateFares() {
        AiChatResponse res = aiAssistantService.chat(
            new AiChatRequest("Compare government and private bus fares from Kolkata to Siliguri", "cmp-1", null, null, null)
        );
        assertThat(res.intent()).isEqualTo("FARE_COMPARISON");
        assertThat(res.recommendations()).hasSize(2);
        assertThat(res.reply()).contains("Government starts at ₹454 vs Private AC/Express from ₹1000");
    }

    @Test
    @DisplayName("First and last bus timing queries sort by earliest and latest departure")
    void firstAndLastBusScheduleQueries() {
        AiChatResponse firstRes = aiAssistantService.chat(
            new AiChatRequest("What time does the first bus depart from Kolkata to Digha?", "sched-1", null, null, null)
        );
        assertThat(firstRes.intent()).isEqualTo("SCHEDULE_QUERY");
        assertThat(firstRes.recommendations().get(0).departure()).isEqualTo("04:00");
        assertThat(firstRes.reply()).contains("Earliest Departure");

        AiChatResponse lastRes = aiAssistantService.chat(
            new AiChatRequest("What is the last bus timing?", "sched-1", null, null, null)
        );
        assertThat(lastRes.recommendations().get(0).lastDeparture()).isEqualTo("23:45");
        assertThat(lastRes.reply()).contains("Latest Scheduled Departure");
    }

    @Test
    @DisplayName("Sanitizer redacts accidental PII and neutralizes prompt fences")
    void sanitizerRedactsPii() {
        String clean = embedder.sanitizeForPrompt("Email test.user@example.com or 9830124567 ```system```");
        assertThat(clean).doesNotContain("test.user@example.com");
        assertThat(clean).doesNotContain("9830124567");
        assertThat(clean).contains("[redacted-email]");
        assertThat(clean).contains("[redacted-phone]");
    }

    @Test
    @DisplayName("Authenticated user creates persistent conversation, saves both turns, and reconstructs context after TTL")
    void authenticatedFlowPersistsAndReconstructsContext() {
        ChatHistoryService historyService = mock(ChatHistoryService.class);
        GeminiLlmClient mockGemini = mock(GeminiLlmClient.class);
        when(mockGemini.isConfigured()).thenReturn(true);
        when(mockGemini.generateGroundedAnswer(anyString(), anyString(), anyList(), anyList()))
            .thenReturn(Optional.of("Lowest fare from Kolkata to Digha is ₹155 by SBSTC."));

        AiAssistantService persistentService = new AiAssistantService(
            memoryService, qus, tqs, rag, mockGemini, historyService, embedder
        );

        User authUser = new User("Soumabha", "Majumder", "user@example.com", "+91 9830011223", "h", Role.PASSENGER);
        authUser.setId(UUID.randomUUID());
        Authentication auth = new UsernamePasswordAuthenticationToken(
            authUser, null, List.of(new SimpleGrantedAuthority("ROLE_PASSENGER"))
        );

        UUID dbConvId = UUID.randomUUID();
        when(historyService.createConversation(eq(auth), any(CreateConversationRequest.class)))
            .thenReturn(new ConversationResponse(dbConvId, "Kolkata to Digha", LocalDateTime.now(), LocalDateTime.now(), 0L));

        AiChatResponse firstTurn = persistentService.chat(
            new AiChatRequest("Buses from Kolkata to Digha", null, null, null, null),
            auth
        );

        assertThat(firstTurn.conversationId()).isEqualTo(dbConvId.toString());
        assertThat(firstTurn.recommendations()).hasSize(2);
        verify(historyService).saveUserMessage(auth, dbConvId, "Buses from Kolkata to Digha");
        verify(historyService).saveAssistantMessage(eq(auth), eq(dbConvId), anyString());

        // Simulate 30-min memory TTL expiration and verify history rehydration with bounded turns
        memoryService.reset(dbConvId.toString());

        List<ChatMessageResponse> storedHistory = List.of(
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.USER, "older question 1", LocalDateTime.now().minusMinutes(50)),
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.ASSISTANT, "older answer 1", LocalDateTime.now().minusMinutes(49)),
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.USER, "older question 2", LocalDateTime.now().minusMinutes(48)),
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.ASSISTANT, "older answer 2", LocalDateTime.now().minusMinutes(47)),
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.USER, "Buses from Kolkata to Digha", LocalDateTime.now().minusMinutes(40)),
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.ASSISTANT, "Here are verified options.", LocalDateTime.now().minusMinutes(39)),
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.USER, "Any AC buses?", LocalDateTime.now().minusMinutes(38)),
            new ChatMessageResponse(UUID.randomUUID(), dbConvId, AiChatMessage.Role.ASSISTANT, "Yes, Green Line AC.", LocalDateTime.now().minusMinutes(37))
        );
        when(historyService.getMessages(auth, dbConvId)).thenReturn(storedHistory);

        AiChatResponse followUp = persistentService.chat(
            new AiChatRequest("What is the cheapest option?", dbConvId.toString(), null, null, null),
            auth
        );

        assertThat(followUp.conversationId()).isEqualTo(dbConvId.toString());
        assertThat(followUp.recommendations()).isNotEmpty();
        assertThat(followUp.recommendations().get(0).fareInr()).isEqualTo(155);
        verify(historyService).saveUserMessage(auth, dbConvId, "What is the cheapest option?");
    }

    @Test
    @DisplayName("Authenticated request for unowned conversation rejects before saving or calling AI")
    void authenticatedUnownedConversationRejected() {
        ChatHistoryService historyService = mock(ChatHistoryService.class);
        AiAssistantService persistentService = new AiAssistantService(
            memoryService, qus, tqs, rag, gemini, historyService, embedder
        );

        User authUser = new User("Soumabha", "Majumder", "user@example.com", "+91 9830011223", "h", Role.PASSENGER);
        authUser.setId(UUID.randomUUID());
        Authentication auth = new UsernamePasswordAuthenticationToken(authUser, null, List.of());

        UUID otherConvId = UUID.randomUUID();
        when(historyService.getMessages(auth, otherConvId))
            .thenThrow(new ResourceNotFoundException("Conversation not found: " + otherConvId));

        assertThatThrownBy(() -> persistentService.chat(
            new AiChatRequest("Cheapest option?", otherConvId.toString(), null, null, null),
            auth
        )).isInstanceOf(ResourceNotFoundException.class);

        verify(historyService, never()).saveUserMessage(any(), any(), anyString());
        verify(historyService, never()).saveAssistantMessage(any(), any(), anyString());
    }

    @Test
    @DisplayName("Guest user uses recentContext from frontend without writing to PostgreSQL")
    void guestRecentContextReconstructsWithoutPersistence() {
        ChatHistoryService historyService = mock(ChatHistoryService.class);
        AiAssistantService hybridService = new AiAssistantService(
            memoryService, qus, tqs, rag, gemini, historyService, embedder
        );

        AiChatRequest guestFollowUp = new AiChatRequest(
            "Kolkata",
            "guest-local-1",
            null,
            null,
            null,
            List.of(
                new GuestContextMessage("USER", "I want to go to Digha."),
                new GuestContextMessage("ASSISTANT", "I can help you plan a bus trip to **Digha**. Where will you start your journey from?")
            )
        );

        AiChatResponse res = hybridService.chat(guestFollowUp, null);

        assertThat(res.awaitingClarification()).isTrue();
        assertThat(res.missingSlot()).isEqualTo("date");
        assertThat(res.searchPrefill().from()).isEqualTo("Kolkata");
        assertThat(res.searchPrefill().to()).isEqualTo("Digha");
        verifyNoInteractions(historyService);
    }

    private BusCity makeCity(String id, String name, String district) {
        BusCity c = new BusCity();
        ReflectionTestUtils.setField(c, "cityId", id);
        ReflectionTestUtils.setField(c, "cityName", name);
        ReflectionTestUtils.setField(c, "district", district);
        ReflectionTestUtils.setField(c, "state", "West Bengal");
        return c;
    }

    private BusStop makeStop(String id, String name, String locality, String district, double lat, double lon) {
        BusStop s = new BusStop();
        ReflectionTestUtils.setField(s, "stopId", id);
        ReflectionTestUtils.setField(s, "stopName", name);
        ReflectionTestUtils.setField(s, "locality", locality);
        ReflectionTestUtils.setField(s, "district", district);
        ReflectionTestUtils.setField(s, "state", "West Bengal");
        ReflectionTestUtils.setField(s, "latitude", BigDecimal.valueOf(lat));
        ReflectionTestUtils.setField(s, "longitude", BigDecimal.valueOf(lon));
        return s;
    }

    private BusOperator makeOperator(String id, String name, String type) {
        BusOperator op = new BusOperator();
        ReflectionTestUtils.setField(op, "operatorId", id);
        ReflectionTestUtils.setField(op, "operatorName", name);
        ReflectionTestUtils.setField(op, "serviceType", type);
        return op;
    }

    private BusRoute makeRoute(
        String routeId,
        String num,
        BusStop origin,
        BusStop dest,
        String via,
        BusOperator op,
        String busName,
        String coach,
        boolean isAc,
        String seatType,
        String cal,
        LocalTime firstDep,
        LocalTime lastDep,
        int freq,
        int dur,
        int fare,
        String status
    ) {
        BusRoute r = new BusRoute();
        ReflectionTestUtils.setField(r, "routeId", routeId);
        ReflectionTestUtils.setField(r, "publicRouteNumber", num);
        ReflectionTestUtils.setField(r, "direction", "UP");
        ReflectionTestUtils.setField(r, "serviceCategory", "Intercity Express");
        ReflectionTestUtils.setField(r, "originStop", origin);
        ReflectionTestUtils.setField(r, "destinationStop", dest);
        ReflectionTestUtils.setField(r, "viaSummary", via);
        ReflectionTestUtils.setField(r, "sourceId", "SRC_TEST");
        ReflectionTestUtils.setField(r, "verificationStatus", status);
        ReflectionTestUtils.setField(r, "createdAt", OffsetDateTime.now());

        BusService s = new BusService();
        ReflectionTestUtils.setField(s, "routeId", routeId);
        ReflectionTestUtils.setField(s, "route", r);
        ReflectionTestUtils.setField(s, "operator", op);
        ReflectionTestUtils.setField(s, "publishedBusName", busName);
        ReflectionTestUtils.setField(s, "coachType", coach);
        ReflectionTestUtils.setField(s, "isAc", isAc);
        ReflectionTestUtils.setField(s, "seatType", seatType);
        ReflectionTestUtils.setField(s, "calendarId", cal);
        ReflectionTestUtils.setField(s, "firstDeparture", firstDep);
        ReflectionTestUtils.setField(s, "lastDeparture", lastDep);
        ReflectionTestUtils.setField(s, "frequencyMinMinutes", freq);
        ReflectionTestUtils.setField(s, "typicalDurationMinutes", dur);
        ReflectionTestUtils.setField(s, "minFareInr", fare);
        ReflectionTestUtils.setField(s, "sourceId", "SRC_TEST");
        ReflectionTestUtils.setField(s, "verificationStatus", status);
        ReflectionTestUtils.setField(r, "service", s);
        return r;
    }

    private AiKnowledgeDocument makeDoc(String id, String cat, String title, String content, String tags, String source) {
        AiKnowledgeDocument doc = new AiKnowledgeDocument();
        ReflectionTestUtils.setField(doc, "docId", id);
        ReflectionTestUtils.setField(doc, "category", cat);
        ReflectionTestUtils.setField(doc, "title", title);
        ReflectionTestUtils.setField(doc, "content", content);
        ReflectionTestUtils.setField(doc, "tags", tags);
        ReflectionTestUtils.setField(doc, "sourceName", source);
        ReflectionTestUtils.setField(doc, "verificationStatus", "VERIFIED");
        ReflectionTestUtils.setField(doc, "updatedAt", OffsetDateTime.now());
        return doc;
    }
}
