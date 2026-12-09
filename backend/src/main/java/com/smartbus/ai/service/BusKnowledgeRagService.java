package com.smartbus.ai.service;

import com.smartbus.ai.entity.AiKnowledgeDocument;
import com.smartbus.ai.repository.AiKnowledgeDocumentRepository;
import com.smartbus.catalog.entity.BusOperator;
import com.smartbus.catalog.entity.BusRoute;
import com.smartbus.catalog.entity.BusService;
import com.smartbus.catalog.repository.BusOperatorRepository;
import com.smartbus.catalog.repository.BusRouteRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * Vector RAG retrieval engine indexing One Go Bus policy documents, operator directories,
 * and live route summaries stored in PostgreSQL.
 */
@Service
public class BusKnowledgeRagService {

    private static final ZoneId KOLKATA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter DISPLAY_TIME_FMT =
        DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a 'IST'");

    public record KnowledgeChunk(
        String id,
        String category,
        String title,
        String content,
        String tags,
        String source,
        String verificationStatus,
        double[] embedding
    ) {
    }

    public record RetrievedChunk(KnowledgeChunk chunk, double score) {}

    private final AiKnowledgeDocumentRepository documentRepository;
    private final BusOperatorRepository operatorRepository;
    private final BusRouteRepository routeRepository;
    private final TextVectorEmbedder embedder;

    private volatile List<KnowledgeChunk> cachedChunks = List.of();
    private volatile Instant lastIndexedAt = Instant.EPOCH;
    private volatile OffsetDateTime latestCatalogTimestamp = null;

    public BusKnowledgeRagService(
        AiKnowledgeDocumentRepository documentRepository,
        BusOperatorRepository operatorRepository,
        BusRouteRepository routeRepository,
        TextVectorEmbedder embedder
    ) {
        this.documentRepository = documentRepository;
        this.operatorRepository = operatorRepository;
        this.routeRepository = routeRepository;
        this.embedder = embedder;
    }

    @Transactional(readOnly = true)
    public List<RetrievedChunk> retrieveRelevantChunks(String query, int topK) {
        ensureIndexFresh();
        double[] qVec = embedder.embed(query);

        return cachedChunks.stream()
            .map(chunk -> {
                double vecScore = embedder.cosineSimilarity(qVec, chunk.embedding());
                double lexScore = embedder.lexicalOverlap(query, chunk.title() + " " + chunk.tags() + " " + chunk.content());
                double combined = (0.62 * vecScore) + (0.38 * lexScore);
                return new RetrievedChunk(chunk, combined);
            })
            .filter(item -> item.score() > 0.08)
            .sorted(Comparator.comparingDouble(RetrievedChunk::score).reversed())
            .limit(Math.max(1, topK))
            .toList();
    }

    @Transactional(readOnly = true)
    public String getFormattedLastUpdated() {
        ensureIndexFresh();
        OffsetDateTime ref = latestCatalogTimestamp != null
            ? latestCatalogTimestamp
            : OffsetDateTime.now(KOLKATA_ZONE);
        String catalogStamp = ref.atZoneSameInstant(KOLKATA_ZONE).format(DISPLAY_TIME_FMT);
        String checkedNow = Instant.now().atZone(KOLKATA_ZONE).format(DISPLAY_TIME_FMT);
        return checkedNow + " (Catalog synced " + catalogStamp + ")";
    }

    public synchronized void invalidateIndex() {
        this.lastIndexedAt = Instant.EPOCH;
    }

    private void ensureIndexFresh() {
        if (!cachedChunks.isEmpty() && lastIndexedAt.isAfter(Instant.now().minusSeconds(300))) {
            return;
        }
        synchronized (this) {
            if (!cachedChunks.isEmpty() && lastIndexedAt.isAfter(Instant.now().minusSeconds(300))) {
                return;
            }
            rebuildIndex();
        }
    }

    private void rebuildIndex() {
        List<KnowledgeChunk> chunks = new ArrayList<>();
        OffsetDateTime newest = null;

        List<AiKnowledgeDocument> docs = documentRepository.findAll();
        for (AiKnowledgeDocument doc : docs) {
            String indexText = doc.getTitle() + " " + Objects.toString(doc.getTags(), "") + " " + doc.getContent();
            chunks.add(new KnowledgeChunk(
                doc.getDocId(),
                doc.getCategory(),
                doc.getTitle(),
                doc.getContent(),
                Objects.toString(doc.getTags(), ""),
                doc.getSourceName(),
                doc.getVerificationStatus(),
                embedder.embed(indexText)
            ));
            if (doc.getUpdatedAt() != null && (newest == null || doc.getUpdatedAt().isAfter(newest))) {
                newest = doc.getUpdatedAt();
            }
        }

        List<BusOperator> operators = operatorRepository.findAll();
        for (BusOperator op : operators) {
            String text = "Operator: " + op.getOperatorName() + " (" + op.getServiceType()
                + " bus operator in West Bengal, ID " + op.getOperatorId() + ").";
            chunks.add(new KnowledgeChunk(
                "OP_" + op.getOperatorId(),
                "OPERATOR",
                op.getOperatorName(),
                text,
                op.getServiceType() + " " + op.getOperatorName(),
                "One Go Bus PostgreSQL Operators Table",
                "VERIFIED",
                embedder.embed(text)
            ));
        }

        List<BusRoute> routes = routeRepository.findAllWithDetails();
        for (BusRoute route : routes) {
            BusService svc = route.getService();
            if (route.getCreatedAt() != null && (newest == null || route.getCreatedAt().isAfter(newest))) {
                newest = route.getCreatedAt();
            }
            String opName = (svc != null && svc.getOperator() != null)
                ? svc.getOperator().getOperatorName()
                : "Directory Operator";
            String serviceType = (svc != null && svc.getOperator() != null)
                ? svc.getOperator().getServiceType()
                : "Public";
            String fareInfo = svc != null ? "Min fare INR " + svc.getMinFareInr() : "Fare unrecorded";
            String timeInfo = svc != null
                ? "First " + svc.getFirstDeparture() + ", Last " + svc.getLastDeparture()
                : "Timings unrecorded";

            String content = String.format(
                "Route %s (%s): %s to %s (%s -> %s). Operator: %s (%s). Coach: %s. %s. %s. Via: %s.",
                route.getPublicRouteNumber(),
                route.getDirection(),
                route.getOriginStop().getStopName(),
                route.getDestinationStop().getStopName(),
                route.getOriginStop().getDistrict(),
                route.getDestinationStop().getDistrict(),
                opName,
                serviceType,
                svc != null ? svc.getCoachType() : route.getServiceCategory(),
                fareInfo,
                timeInfo,
                Objects.toString(route.getViaSummary(), "Direct corridor")
            );

            chunks.add(new KnowledgeChunk(
                "ROUTE_" + route.getRouteId(),
                "CATALOG_ROUTE",
                route.getPublicRouteNumber() + " " + route.getOriginStop().getStopName()
                    + " to " + route.getDestinationStop().getStopName(),
                content,
                route.getPublicRouteNumber() + " " + route.getOriginStop().getLocality()
                    + " " + route.getDestinationStop().getLocality() + " " + opName,
                "One Go Bus PostgreSQL Catalog (" + route.getRouteId() + ")",
                svc != null ? svc.getVerificationStatus() : route.getVerificationStatus(),
                embedder.embed(content)
            ));
        }

        this.cachedChunks = List.copyOf(chunks);
        this.latestCatalogTimestamp = newest;
        this.lastIndexedAt = Instant.now();
    }
}
