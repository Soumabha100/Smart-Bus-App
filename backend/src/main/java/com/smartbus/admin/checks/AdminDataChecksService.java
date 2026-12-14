package com.smartbus.admin.checks;

import com.smartbus.admin.checks.AdminIntegrityDtos.CheckFindingItem;
import com.smartbus.admin.checks.AdminIntegrityDtos.DataCheckDto;
import com.smartbus.admin.checks.AdminIntegrityDtos.DataChecksReportDto;
import com.smartbus.admin.checks.AdminIntegrityDtos.FindingRowDto;
import com.smartbus.admin.checks.AdminIntegrityDtos.IntegritySummaryDto;
import com.smartbus.admin.checks.AdminIntegrityDtos.PagedFindingsResponse;
import com.smartbus.common.exception.ResourceNotFoundException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Deterministic read-only catalog integrity engine for One Go Bus Admin.
 * Supports full overview summaries, server-side paginated findings across all 9 checks,
 * real Haversine proximity duplicate detection without centroid combinatorial explosion,
 * and single-finding revalidation.
 */
@Service
public class AdminDataChecksService {

    public static final String CHK_ROUTES_WITHOUT_SERVICE = "routes-without-service";
    public static final String CHK_ROUTES_WITHOUT_STOPS = "routes-without-stops";
    public static final String CHK_UNMAPPED_STOPS = "stops-unmapped-to-city";
    public static final String CHK_CROSS_DISTRICT = "cross-district-city-mappings";
    public static final String CHK_DUPLICATE_STOPS = "probable-duplicate-stops";
    public static final String CHK_SEQUENCE_GAPS = "route-stop-sequence-gaps";
    public static final String CHK_COORDINATES = "out-of-bounds-coordinates";
    public static final String CHK_ENDPOINT_MISMATCH = "route-endpoint-mismatch";
    public static final String CHK_CUSTOM_REQUIRED = "required-custom-fields-missing";

    private static final int MAX_FINDINGS_PAGE_SIZE = 100;

    private static final String HAVERSINE_METERS_EXPR = """
        (6371000.0 * 2.0 * ASIN(LEAST(1.0, SQRT(
            POWER(SIN(RADIANS(b.latitude - a.latitude) / 2.0), 2) +
            COS(RADIANS(a.latitude)) * COS(RADIANS(b.latitude)) *
            POWER(SIN(RADIANS(b.longitude - a.longitude) / 2.0), 2)
        ))))
        """;

    private static final String PLACEHOLDER_CENTROID_PAIR_EXPR = """
        (a.latitude = 22.572600 AND a.longitude = 88.363900
         AND b.latitude = 22.572600 AND b.longitude = 88.363900)
        """;

    private final NamedParameterJdbcTemplate jdbc;

    public AdminDataChecksService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public DataChecksReportDto runAllChecks() {
        List<DataCheckDto> checks = new ArrayList<>();

        checks.add(checkRoutesWithoutService());
        checks.add(checkRoutesWithoutStops());
        checks.add(checkUnmappedStops());
        checks.add(checkCrossDistrictCityMappings());
        checks.add(checkProbableDuplicateStops());
        checks.add(checkRouteStopSequenceGaps());
        checks.add(checkOutOfBoundsCoordinates());
        checks.add(checkRouteEndpointMismatches());
        checks.add(checkCustomRequiredMissing());

        long totalFindings = checks.stream().mapToLong(DataCheckDto::count).sum();
        long warningChecks = checks.stream().filter(c -> c.count() > 0).count();
        long passed = checks.stream().filter(c -> "PASSED".equals(c.status())).count();
        long needsReview = checks.stream().filter(c -> "NEEDS_REVIEW".equals(c.status())).count();
        long notApplicable = checks.stream().filter(c -> "NOT_APPLICABLE".equals(c.status())).count();

        return new DataChecksReportDto(
            Instant.now(),
            checks.size(),
            totalFindings,
            warningChecks,
            new IntegritySummaryDto(checks.size(), passed, needsReview, notApplicable),
            checks
        );
    }

    @Transactional(readOnly = true)
    public PagedFindingsResponse getPaginatedFindings(
        String checkId,
        String q,
        String statusFilter,
        int page,
        int size
    ) {
        int safeSize = Math.max(1, Math.min(size, MAX_FINDINGS_PAGE_SIZE));
        int safePage = Math.max(0, page);
        String normQ = q == null ? "" : q.trim().toLowerCase();
        String normStatus = statusFilter == null ? "ALL" : statusFilter.trim().toUpperCase();

        MapSqlParameterSource params = new MapSqlParameterSource()
            .addValue("q", normQ)
            .addValue("status", normStatus)
            .addValue("limit", safeSize)
            .addValue("offset", (long) safePage * safeSize);

        return switch (checkId) {
            case CHK_ROUTES_WITHOUT_SERVICE -> queryRoutesWithoutServiceFindings(params, safePage, safeSize);
            case CHK_ROUTES_WITHOUT_STOPS -> queryRoutesWithoutStopsFindings(params, safePage, safeSize);
            case CHK_UNMAPPED_STOPS -> queryUnmappedStopsFindings(params, safePage, safeSize);
            case CHK_CROSS_DISTRICT -> queryCrossDistrictFindings(params, safePage, safeSize);
            case CHK_DUPLICATE_STOPS -> queryDuplicateStopFindings(params, safePage, safeSize);
            case CHK_SEQUENCE_GAPS -> querySequenceGapFindings(params, safePage, safeSize);
            case CHK_COORDINATES -> queryCoordinateFindings(params, safePage, safeSize);
            case CHK_ENDPOINT_MISMATCH -> queryEndpointMismatchFindings(params, safePage, safeSize);
            case CHK_CUSTOM_REQUIRED -> queryCustomRequiredFindings(params, safePage, safeSize);
            default -> throw new ResourceNotFoundException("Unknown data check id: " + checkId);
        };
    }

    @Transactional(readOnly = true)
    public long countForCheck(String checkId) {
        return switch (checkId) {
            case CHK_ROUTES_WITHOUT_SERVICE -> count(
                "SELECT COUNT(*) FROM public.bus_routes r WHERE NOT EXISTS (SELECT 1 FROM public.bus_services s WHERE s.route_id = r.route_id)"
            );
            case CHK_ROUTES_WITHOUT_STOPS -> count(
                "SELECT COUNT(*) FROM public.bus_routes r WHERE NOT EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)"
            );
            case CHK_UNMAPPED_STOPS -> count(
                "SELECT COUNT(*) FROM public.bus_stops bs WHERE NOT EXISTS (SELECT 1 FROM public.bus_stop_cities sc WHERE sc.stop_id = bs.stop_id)"
            );
            case CHK_CROSS_DISTRICT -> count(crossDistrictCountSql());
            case CHK_DUPLICATE_STOPS -> count(duplicateStopsCountSql());
            case CHK_SEQUENCE_GAPS -> count(sequenceGapsCountSql());
            case CHK_COORDINATES -> count(coordinatesCountSql());
            case CHK_ENDPOINT_MISMATCH -> count(endpointMismatchCountSql());
            case CHK_CUSTOM_REQUIRED -> checkCustomRequiredMissing().count();
            default -> throw new ResourceNotFoundException("Unknown data check id: " + checkId);
        };
    }

    @Transactional(readOnly = true)
    public boolean isFindingStillActive(String checkId, String findingKey) {
        Map<String, Object> p = Map.of("fk", findingKey);
        return switch (checkId) {
            case CHK_ROUTES_WITHOUT_SERVICE -> queryExists(
                "SELECT COUNT(*) FROM public.bus_routes r WHERE r.route_id = :fk AND NOT EXISTS (SELECT 1 FROM public.bus_services s WHERE s.route_id = r.route_id)",
                p
            );
            case CHK_ROUTES_WITHOUT_STOPS -> queryExists(
                "SELECT COUNT(*) FROM public.bus_routes r WHERE r.route_id = :fk AND NOT EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)",
                p
            );
            case CHK_UNMAPPED_STOPS -> queryExists(
                "SELECT COUNT(*) FROM public.bus_stops bs WHERE bs.stop_id = :fk AND NOT EXISTS (SELECT 1 FROM public.bus_stop_cities sc WHERE sc.stop_id = bs.stop_id)",
                p
            );
            case CHK_CROSS_DISTRICT -> {
                String[] parts = findingKey.split("::", 2);
                if (parts.length != 2) yield false;
                yield queryExists(
                    """
                    SELECT COUNT(*)
                    FROM public.bus_stop_cities sc
                    JOIN public.bus_stops bs ON bs.stop_id = sc.stop_id
                    JOIN public.bus_cities bc ON bc.city_id = sc.city_id
                    LEFT JOIN admin_ops.integrity_exceptions ex
                      ON ex.check_id = 'cross-district-city-mappings'
                     AND ex.finding_key = (sc.stop_id || '::' || sc.city_id)
                    WHERE sc.stop_id = :sid AND sc.city_id = :cid
                      AND LOWER(TRIM(bs.district)) <> LOWER(TRIM(bc.district))
                      AND NOT (
                          ex.decision_status = 'VERIFIED_EXCEPTION'
                          AND COALESCE(ex.evidence_snapshot->>'stopDistrict', '') = bs.district
                          AND COALESCE(ex.evidence_snapshot->>'cityDistrict', '') = bc.district
                      )
                    """,
                    Map.of("sid", parts[0], "cid", parts[1])
                );
            }
            case CHK_DUPLICATE_STOPS -> {
                String[] parts = findingKey.split("::", 2);
                if (parts.length != 2) yield false;
                String aId = parts[0].compareTo(parts[1]) < 0 ? parts[0] : parts[1];
                String bId = parts[0].compareTo(parts[1]) < 0 ? parts[1] : parts[0];
                yield queryExists(
                    """
                    SELECT COUNT(*)
                    FROM public.bus_stops a
                    JOIN public.bus_stops b ON a.stop_id = :aid AND b.stop_id = :bid
                    LEFT JOIN admin_ops.integrity_exceptions ex
                      ON ex.check_id = 'probable-duplicate-stops'
                     AND ex.finding_key = (a.stop_id || '::' || b.stop_id)
                    WHERE (
                        LOWER(TRIM(a.stop_name)) = LOWER(TRIM(b.stop_name))
                        OR (
                            NOT %s
                            AND a.latitude IS NOT NULL AND b.latitude IS NOT NULL
                            AND a.longitude IS NOT NULL AND b.longitude IS NOT NULL
                            AND %s <= 110.0
                        )
                    )
                    AND NOT (
                        ex.decision_status = 'DISTINCT_PAIR'
                        AND COALESCE(ex.evidence_snapshot->>'nameA', '') = a.stop_name
                        AND COALESCE(ex.evidence_snapshot->>'nameB', '') = b.stop_name
                    )
                    """.formatted(PLACEHOLDER_CENTROID_PAIR_EXPR, HAVERSINE_METERS_EXPR),
                    Map.of("aid", aId, "bid", bId)
                );
            }
            case CHK_SEQUENCE_GAPS -> queryExists(
                """
                SELECT COUNT(*) FROM (
                    SELECT route_id FROM public.bus_route_stops
                    WHERE route_id = :fk
                    GROUP BY route_id
                    HAVING MIN(stop_sequence) <> 1
                        OR MAX(stop_sequence) <> COUNT(*)
                        OR COUNT(DISTINCT stop_sequence) <> COUNT(*)
                ) g
                """,
                p
            );
            case CHK_COORDINATES -> queryExists(
                """
                SELECT COUNT(*) FROM public.bus_stops
                WHERE stop_id = :fk AND (%s)
                """.formatted(COORDINATE_ISSUE_PREDICATE),
                p
            );
            case CHK_ENDPOINT_MISMATCH -> queryExists(
                """
                SELECT COUNT(*) FROM public.bus_routes r
                WHERE r.route_id = :fk
                  AND EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
                  AND (%s)
                """.formatted(ENDPOINT_MISMATCH_PREDICATE),
                p
            );
            case CHK_CUSTOM_REQUIRED -> {
                String[] parts = findingKey.split("::", 2);
                if (parts.length != 2) yield false;
                yield isCustomFieldMissingForRecord(parts[0], parts[1]);
            }
            default -> false;
        };
    }

    // === Check Summaries ===

    private DataCheckDto checkRoutesWithoutService() {
        long count = count(
            """
            SELECT COUNT(*) FROM public.bus_routes r
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_services s WHERE s.route_id = r.route_id)
            """
        );
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT r.route_id AS k,
                   COALESCE(r.public_route_number, r.route_id) AS lbl,
                   COALESCE(orig.stop_name, r.origin_stop_id) || ' -> ' || COALESCE(dest.stop_name, r.destination_stop_id) AS detail
            FROM public.bus_routes r
            LEFT JOIN public.bus_stops orig ON orig.stop_id = r.origin_stop_id
            LEFT JOIN public.bus_stops dest ON dest.stop_id = r.destination_stop_id
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_services s WHERE s.route_id = r.route_id)
            ORDER BY r.route_id ASC
            LIMIT 12
            """
        );
        return new DataCheckDto(
            CHK_ROUTES_WITHOUT_SERVICE,
            "DIRECTORY_COVERAGE",
            count > 0 ? "INFO" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Directory-only routes without linked bus services",
            "Routes that exist in the timetable directory without commercial fare or coach metadata in bus_services.",
            "bus_services",
            "Bus Services",
            "Inspect the route and attach verified bus_services metadata where bookable service exists.",
            count,
            samples
        );
    }

    private DataCheckDto checkRoutesWithoutStops() {
        long count = count(
            """
            SELECT COUNT(*) FROM public.bus_routes r
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
            """
        );
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT r.route_id AS k,
                   COALESCE(r.public_route_number, r.route_id) AS lbl,
                   COALESCE(orig.stop_name, r.origin_stop_id) || ' -> ' || COALESCE(dest.stop_name, r.destination_stop_id) AS detail
            FROM public.bus_routes r
            LEFT JOIN public.bus_stops orig ON orig.stop_id = r.origin_stop_id
            LEFT JOIN public.bus_stops dest ON dest.stop_id = r.destination_stop_id
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
            ORDER BY r.route_id ASC
            LIMIT 12
            """
        );
        return new DataCheckDto(
            CHK_ROUTES_WITHOUT_STOPS,
            "STOP_COVERAGE",
            count > 0 ? "WARN" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Routes with zero ordered route stops",
            "Routes missing bus_route_stops entries cannot show boarding and drop-off timelines on the Route Explorer.",
            "bus_route_stops",
            "Route Stops",
            "Open the Route Stops resolution modal and append ordered stops with boarding/drop-off flags.",
            count,
            samples
        );
    }

    private DataCheckDto checkUnmappedStops() {
        long count = count(
            """
            SELECT COUNT(*) FROM public.bus_stops bs
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_stop_cities sc WHERE sc.stop_id = bs.stop_id)
            """
        );
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT bs.stop_id AS k,
                   bs.stop_name AS lbl,
                   COALESCE(bs.locality, '') || CASE WHEN bs.district IS NOT NULL THEN ', ' || bs.district ELSE '' END AS detail
            FROM public.bus_stops bs
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_stop_cities sc WHERE sc.stop_id = bs.stop_id)
            ORDER BY bs.stop_name ASC
            LIMIT 12
            """
        );
        return new DataCheckDto(
            CHK_UNMAPPED_STOPS,
            "CITY_MAPPING",
            count > 0 ? "WARN" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Stops without canonical city mappings",
            "Unmapped stops will not match city-level searches on Home or Routes until linked in bus_stop_cities.",
            "bus_stop_cities",
            "Stop–City Links",
            "Review locality and coordinates, then link to the correct canonical bus_cities entry.",
            count,
            samples
        );
    }

    private String crossDistrictCountSql() {
        return """
            SELECT COUNT(*)
            FROM public.bus_stop_cities sc
            JOIN public.bus_stops bs ON bs.stop_id = sc.stop_id
            JOIN public.bus_cities bc ON bc.city_id = sc.city_id
            LEFT JOIN admin_ops.integrity_exceptions ex
              ON ex.check_id = 'cross-district-city-mappings'
             AND ex.finding_key = (sc.stop_id || '::' || sc.city_id)
            WHERE LOWER(TRIM(bs.district)) <> LOWER(TRIM(bc.district))
              AND NOT (
                  ex.decision_status = 'VERIFIED_EXCEPTION'
                  AND COALESCE(ex.evidence_snapshot->>'stopDistrict', '') = bs.district
                  AND COALESCE(ex.evidence_snapshot->>'cityDistrict', '') = bc.district
              )
            """;
    }

    private DataCheckDto checkCrossDistrictCityMappings() {
        long count = count(crossDistrictCountSql());
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT (sc.stop_id || '::' || sc.city_id) AS k,
                   bs.stop_name || ' -> ' || bc.city_name AS lbl,
                   bs.locality || ', ' || bs.district || ' (city district: ' || bc.district || ')' AS detail
            FROM public.bus_stop_cities sc
            JOIN public.bus_stops bs ON bs.stop_id = sc.stop_id
            JOIN public.bus_cities bc ON bc.city_id = sc.city_id
            LEFT JOIN admin_ops.integrity_exceptions ex
              ON ex.check_id = 'cross-district-city-mappings'
             AND ex.finding_key = (sc.stop_id || '::' || sc.city_id)
            WHERE LOWER(TRIM(bs.district)) <> LOWER(TRIM(bc.district))
              AND NOT (
                  ex.decision_status = 'VERIFIED_EXCEPTION'
                  AND COALESCE(ex.evidence_snapshot->>'stopDistrict', '') = bs.district
                  AND COALESCE(ex.evidence_snapshot->>'cityDistrict', '') = bc.district
              )
            ORDER BY bc.city_name ASC, bs.stop_name ASC
            LIMIT 12
            """
        );
        return new DataCheckDto(
            CHK_CROSS_DISTRICT,
            "CITY_MAPPING",
            count > 0 ? "WARN" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Cross-district stop-to-city mappings",
            "Surfaces stops mapped to a city in a different district so Greater Kolkata metro hubs can be verified apart from errors.",
            "bus_stop_cities",
            "Stop–City Links",
            "Keep valid metro hub exceptions with a reason, or change/unlink invalid cross-district mappings.",
            count,
            samples
        );
    }

    private String duplicateStopsWhereClause() {
        return """
            WHERE (
                LOWER(TRIM(a.stop_name)) = LOWER(TRIM(b.stop_name))
                OR (
                    NOT %s
                    AND a.latitude IS NOT NULL AND b.latitude IS NOT NULL
                    AND a.longitude IS NOT NULL AND b.longitude IS NOT NULL
                    AND %s <= 110.0
                )
            )
            AND NOT (
                ex.decision_status = 'DISTINCT_PAIR'
                AND COALESCE(ex.evidence_snapshot->>'nameA', '') = a.stop_name
                AND COALESCE(ex.evidence_snapshot->>'nameB', '') = b.stop_name
            )
            """.formatted(PLACEHOLDER_CENTROID_PAIR_EXPR, HAVERSINE_METERS_EXPR);
    }

    private String duplicateStopsCountSql() {
        return """
            SELECT COUNT(*)
            FROM public.bus_stops a
            JOIN public.bus_stops b ON a.stop_id < b.stop_id
            LEFT JOIN admin_ops.integrity_exceptions ex
              ON ex.check_id = 'probable-duplicate-stops'
             AND ex.finding_key = (a.stop_id || '::' || b.stop_id)
            """ + duplicateStopsWhereClause();
    }

    private DataCheckDto checkProbableDuplicateStops() {
        long count = count(duplicateStopsCountSql());
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT (a.stop_id || '::' || b.stop_id) AS k,
                   a.stop_name || ' <-> ' || b.stop_name AS lbl,
                   ROUND(%s::numeric, 1) || 'm apart · ' ||
                   CASE WHEN LOWER(TRIM(a.stop_name)) = LOWER(TRIM(b.stop_name)) THEN 'Identical name' ELSE 'Within 110m GPS' END AS detail
            FROM public.bus_stops a
            JOIN public.bus_stops b ON a.stop_id < b.stop_id
            LEFT JOIN admin_ops.integrity_exceptions ex
              ON ex.check_id = 'probable-duplicate-stops'
             AND ex.finding_key = (a.stop_id || '::' || b.stop_id)
            """.formatted(HAVERSINE_METERS_EXPR)
                + duplicateStopsWhereClause()
                + " ORDER BY a.stop_name ASC, a.stop_id ASC LIMIT 12"
        );
        return new DataCheckDto(
            CHK_DUPLICATE_STOPS,
            "DEDUPLICATION",
            count > 0 ? "WARN" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Probable duplicate stops",
            "Pairs sharing normalized names or verified coordinates within 110m Haversine distance (excluding un-geocoded centroid placeholders).",
            "bus_stops",
            "Bus Stops",
            "Compare candidate pairs side-by-side to keep distinct stops, edit metadata, or safely merge.",
            count,
            samples
        );
    }

    private String sequenceGapsCountSql() {
        return """
            SELECT COUNT(*) FROM (
                SELECT route_id
                FROM public.bus_route_stops
                GROUP BY route_id
                HAVING MIN(stop_sequence) <> 1
                    OR MAX(stop_sequence) <> COUNT(*)
                    OR COUNT(DISTINCT stop_sequence) <> COUNT(*)
            ) bad
            """;
    }

    private DataCheckDto checkRouteStopSequenceGaps() {
        long count = count(sequenceGapsCountSql());
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT rs.route_id AS k,
                   COALESCE(r.public_route_number, rs.route_id) AS lbl,
                   'count=' || COUNT(*) || ', min=' || MIN(rs.stop_sequence) || ', max=' || MAX(rs.stop_sequence) AS detail
            FROM public.bus_route_stops rs
            LEFT JOIN public.bus_routes r ON r.route_id = rs.route_id
            GROUP BY rs.route_id, r.public_route_number
            HAVING MIN(rs.stop_sequence) <> 1
                OR MAX(rs.stop_sequence) <> COUNT(*)
                OR COUNT(DISTINCT rs.stop_sequence) <> COUNT(*)
            ORDER BY rs.route_id ASC
            LIMIT 12
            """
        );
        return new DataCheckDto(
            CHK_SEQUENCE_GAPS,
            "ORDER_INTEGRITY",
            count > 0 ? "ERROR" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Route stop sequence gaps or incorrect numbering",
            "Ordered sequences must start at 1 and increment consecutively without gaps or duplicates.",
            "bus_route_stops",
            "Route Stops",
            "Preview consecutive 1..N renumbering and save cleanly while keeping boarding/drop-off flags.",
            count,
            samples
        );
    }

    private static final String COORDINATE_ISSUE_PREDICATE = """
        latitude IS NULL OR longitude IS NULL
        OR latitude = 0 OR longitude = 0
        OR latitude < 20.0 OR latitude > 28.5
        OR longitude < 85.0 OR longitude > 90.5
        OR (
            latitude = 22.572600 AND longitude = 88.363900
            AND stop_id NOT IN ('STP_KOLKATA', 'STP_BBD_BAG', 'STP_ESPLANADE')
        )
        """;

    private String coordinatesCountSql() {
        return "SELECT COUNT(*) FROM public.bus_stops WHERE " + COORDINATE_ISSUE_PREDICATE;
    }

    private DataCheckDto checkOutOfBoundsCoordinates() {
        long count = count(coordinatesCountSql());
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT stop_id AS k,
                   stop_name AS lbl,
                   CASE
                     WHEN latitude IS NULL OR longitude IS NULL THEN 'Missing GPS coordinates'
                     WHEN latitude = 0 OR longitude = 0 THEN 'Zero placeholder coordinates (0, 0)'
                     WHEN latitude = 22.572600 AND longitude = 88.363900 THEN 'Unverified Kolkata centroid placeholder (22.5726, 88.3639)'
                     ELSE 'Out of West Bengal bounds: ' || latitude || ', ' || longitude
                   END AS detail
            FROM public.bus_stops
            WHERE (%s)
            ORDER BY stop_name ASC
            LIMIT 12
            """.formatted(COORDINATE_ISSUE_PREDICATE)
        );
        return new DataCheckDto(
            CHK_COORDINATES,
            "GEOSPATIAL",
            count > 0 ? "WARN" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Invalid, missing, or placeholder GPS coordinates",
            "Flags stops with missing/zero GPS, outside West Bengal bounds (20..28.5 N, 85..90.5 E), or using generic centroid fallback.",
            "bus_stops",
            "Bus Stops",
            "Enter verified stop-level latitude and longitude coordinates.",
            count,
            samples
        );
    }

    private static final String ENDPOINT_MISMATCH_PREDICATE = """
        (r.origin_stop_id IS NOT NULL AND r.origin_stop_id <> (
            SELECT rs1.stop_id FROM public.bus_route_stops rs1
            WHERE rs1.route_id = r.route_id ORDER BY rs1.stop_sequence ASC LIMIT 1
        ))
        OR (r.destination_stop_id IS NOT NULL AND r.destination_stop_id <> (
            SELECT rs2.stop_id FROM public.bus_route_stops rs2
            WHERE rs2.route_id = r.route_id ORDER BY rs2.stop_sequence DESC LIMIT 1
        ))
        """;

    private String endpointMismatchCountSql() {
        return """
            SELECT COUNT(*) FROM public.bus_routes r
            WHERE EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
              AND (""" + ENDPOINT_MISMATCH_PREDICATE + ")";
    }

    private DataCheckDto checkRouteEndpointMismatches() {
        long count = count(endpointMismatchCountSql());
        List<CheckFindingItem> samples = querySamples(
            """
            SELECT r.route_id AS k,
                   COALESCE(r.public_route_number, r.route_id) AS lbl,
                   COALESCE(orig.stop_name, r.origin_stop_id) || ' -> ' || COALESCE(dest.stop_name, r.destination_stop_id) AS detail
            FROM public.bus_routes r
            LEFT JOIN public.bus_stops orig ON orig.stop_id = r.origin_stop_id
            LEFT JOIN public.bus_stops dest ON dest.stop_id = r.destination_stop_id
            WHERE EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
              AND (""" + ENDPOINT_MISMATCH_PREDICATE + """
              )
            ORDER BY r.route_id ASC
            LIMIT 12
            """
        );
        return new DataCheckDto(
            CHK_ENDPOINT_MISMATCH,
            "ORDER_INTEGRITY",
            count > 0 ? "WARN" : "OK",
            count > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Route endpoints differing from ordered stops",
            "Checks whether origin_stop_id and destination_stop_id match the first and last stops in bus_route_stops.",
            "bus_routes",
            "Bus Routes",
            "Align route endpoints from the timeline or edit the stop sequence.",
            count,
            samples
        );
    }

    private DataCheckDto checkCustomRequiredMissing() {
        var defs = jdbc.queryForList(
            """
            SELECT id, resource_type, field_key, label
            FROM admin_ops.custom_field_definitions
            WHERE active = TRUE AND required_on_entry = TRUE
            ORDER BY resource_type ASC, display_order ASC
            """,
            Map.of()
        );
        if (defs.isEmpty()) {
            return new DataCheckDto(
                CHK_CUSTOM_REQUIRED,
                "CUSTOM_FIELDS",
                "OK",
                "NOT_APPLICABLE",
                "Required custom field coverage",
                "No active custom fields are marked required-on-entry.",
                "custom_fields",
                "Custom Fields",
                "No action needed.",
                0,
                List.of()
            );
        }

        Map<String, String> valueTables = valueTableSpecs();
        long totalMissing = 0L;
        List<CheckFindingItem> samples = new ArrayList<>();
        for (var row : defs) {
            String resType = String.valueOf(row.get("resource_type"));
            String spec = valueTables.get(resType);
            if (spec == null) continue;
            String[] parts = spec.split(":");
            String tbl = parts[0];
            String pk = parts[1];
            String defId = String.valueOf(row.get("id"));
            String label = String.valueOf(row.get("label"));
            Long missing = jdbc.queryForObject(
                """
                SELECT COUNT(*)
                FROM public.%s p
                WHERE NOT EXISTS (
                    SELECT 1 FROM %s v
                    WHERE v.%s = p.%s
                      AND v.field_definition_id = CAST(:defId AS uuid)
                )
                """.formatted(resType, tbl, pk, pk),
                new LinkedHashMap<>(Map.of("defId", defId)),
                Long.class
            );
            long m = missing != null ? missing : 0L;
            totalMissing += m;
            if (m > 0 && samples.size() < 12) {
                samples.add(new CheckFindingItem(resType, label + " (" + resType + ")", m + " record(s) missing value"));
            }
        }

        return new DataCheckDto(
            CHK_CUSTOM_REQUIRED,
            "CUSTOM_FIELDS",
            totalMissing > 0 ? "WARN" : "OK",
            totalMissing > 0 ? "NEEDS_REVIEW" : "PASSED",
            "Required custom field coverage",
            "Existing catalog records missing values for active required custom fields.",
            "custom_fields",
            "Custom Fields",
            "Fill in required custom field values on affected records.",
            totalMissing,
            samples
        );
    }

    // === Server-Side Paginated Findings ===

    private PagedFindingsResponse queryRoutesWithoutServiceFindings(MapSqlParameterSource params, int page, int size) {
        String baseWhere = """
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_services s WHERE s.route_id = r.route_id)
              AND (:q = '' OR LOWER(r.route_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(r.public_route_number, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(orig.stop_name, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(dest.stop_name, '')) LIKE CONCAT('%', :q, '%'))
              AND (:status = 'ALL' OR :status = 'UNRESOLVED')
            """;
        String fromJoin = """
            FROM public.bus_routes r
            LEFT JOIN public.bus_stops orig ON orig.stop_id = r.origin_stop_id
            LEFT JOIN public.bus_stops dest ON dest.stop_id = r.destination_stop_id
            """;
        long total = countWithParams("SELECT COUNT(*) " + fromJoin + baseWhere, params);
        List<FindingRowDto> rows = jdbc.query(
            """
            SELECT r.route_id, r.public_route_number, r.direction, r.service_category, r.verification_status,
                   COALESCE(orig.stop_name, r.origin_stop_id) AS orig_name,
                   COALESCE(dest.stop_name, r.destination_stop_id) AS dest_name
            """ + fromJoin + baseWhere + " ORDER BY r.route_id ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String rid = rs.getString("route_id");
                String num = rs.getString("public_route_number");
                String orig = rs.getString("orig_name");
                String dest = rs.getString("dest_name");
                return new FindingRowDto(
                    rid,
                    rid,
                    (num != null ? num : rid) + " · " + orig + " → " + dest,
                    "Route / Service",
                    "Directory only (" + rs.getString("direction") + ")",
                    "No bus_services record linked",
                    "INFO",
                    "Unresolved",
                    "bus_services",
                    Map.of("direction", String.valueOf(rs.getString("direction")), "category", String.valueOf(rs.getString("service_category")))
                );
            }
        );
        return pagedFindings(CHK_ROUTES_WITHOUT_SERVICE, "Directory-only routes without linked bus services", "bus_services", total, page, size, rows);
    }

    private PagedFindingsResponse queryRoutesWithoutStopsFindings(MapSqlParameterSource params, int page, int size) {
        String baseWhere = """
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
              AND (:q = '' OR LOWER(r.route_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(r.public_route_number, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(orig.stop_name, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(dest.stop_name, '')) LIKE CONCAT('%', :q, '%'))
              AND (:status = 'ALL' OR :status = 'UNRESOLVED')
            """;
        String fromJoin = """
            FROM public.bus_routes r
            LEFT JOIN public.bus_stops orig ON orig.stop_id = r.origin_stop_id
            LEFT JOIN public.bus_stops dest ON dest.stop_id = r.destination_stop_id
            """;
        long total = countWithParams("SELECT COUNT(*) " + fromJoin + baseWhere, params);
        List<FindingRowDto> rows = jdbc.query(
            """
            SELECT r.route_id, r.public_route_number, r.direction, r.service_category,
                   COALESCE(orig.stop_name, r.origin_stop_id) AS orig_name,
                   COALESCE(dest.stop_name, r.destination_stop_id) AS dest_name
            """ + fromJoin + baseWhere + " ORDER BY r.route_id ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String rid = rs.getString("route_id");
                String num = rs.getString("public_route_number");
                return new FindingRowDto(
                    rid,
                    rid,
                    (num != null ? num : rid) + " · " + rs.getString("orig_name") + " → " + rs.getString("dest_name"),
                    "Route Stops",
                    "0 ordered stops",
                    "Missing bus_route_stops entries",
                    "WARN",
                    "Unresolved",
                    "bus_route_stops",
                    Map.of("direction", String.valueOf(rs.getString("direction")), "category", String.valueOf(rs.getString("service_category")))
                );
            }
        );
        return pagedFindings(CHK_ROUTES_WITHOUT_STOPS, "Routes with zero ordered route stops", "bus_route_stops", total, page, size, rows);
    }

    private PagedFindingsResponse queryUnmappedStopsFindings(MapSqlParameterSource params, int page, int size) {
        String baseWhere = """
            WHERE NOT EXISTS (SELECT 1 FROM public.bus_stop_cities sc WHERE sc.stop_id = bs.stop_id)
              AND (:q = '' OR LOWER(bs.stop_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bs.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bs.locality) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bs.district) LIKE CONCAT('%', :q, '%'))
              AND (:status = 'ALL' OR :status = 'UNRESOLVED')
            """;
        long total = countWithParams("SELECT COUNT(*) FROM public.bus_stops bs " + baseWhere, params);
        List<FindingRowDto> rows = jdbc.query(
            """
            SELECT bs.stop_id, bs.stop_name, bs.locality, bs.district, bs.latitude, bs.longitude
            FROM public.bus_stops bs
            """ + baseWhere + " ORDER BY bs.stop_name ASC, bs.stop_id ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String sid = rs.getString("stop_id");
                return new FindingRowDto(
                    sid,
                    sid,
                    rs.getString("stop_name"),
                    "Stop",
                    rs.getString("locality") + " · " + rs.getString("district"),
                    "0 linked cities in bus_stop_cities",
                    "WARN",
                    "Unresolved",
                    "bus_stop_cities",
                    Map.of("locality", rs.getString("locality"), "district", rs.getString("district"))
                );
            }
        );
        return pagedFindings(CHK_UNMAPPED_STOPS, "Stops without canonical city mappings", "bus_stop_cities", total, page, size, rows);
    }

    private PagedFindingsResponse queryCrossDistrictFindings(MapSqlParameterSource params, int page, int size) {
        String fromJoin = """
            FROM public.bus_stop_cities sc
            JOIN public.bus_stops bs ON bs.stop_id = sc.stop_id
            JOIN public.bus_cities bc ON bc.city_id = sc.city_id
            LEFT JOIN admin_ops.integrity_exceptions ex
              ON ex.check_id = 'cross-district-city-mappings'
             AND ex.finding_key = (sc.stop_id || '::' || sc.city_id)
            """;
        String where = """
            WHERE LOWER(TRIM(bs.district)) <> LOWER(TRIM(bc.district))
              AND (:q = '' OR LOWER(bs.stop_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(sc.stop_id) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bc.city_name) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bs.district) LIKE CONCAT('%', :q, '%')
                   OR LOWER(bc.district) LIKE CONCAT('%', :q, '%'))
              AND (
                  (:status = 'ALL' AND NOT (
                      ex.decision_status = 'VERIFIED_EXCEPTION'
                      AND COALESCE(ex.evidence_snapshot->>'stopDistrict', '') = bs.district
                      AND COALESCE(ex.evidence_snapshot->>'cityDistrict', '') = bc.district
                  ))
                  OR (:status = 'UNRESOLVED' AND ex.decision_status IS NULL)
                  OR (:status = 'UNDER_REVIEW' AND ex.decision_status = 'UNDER_REVIEW')
                  OR (:status = 'VERIFIED_EXCEPTION' AND ex.decision_status = 'VERIFIED_EXCEPTION')
              )
            """;
        long total = countWithParams("SELECT COUNT(*) " + fromJoin + where, params);
        List<FindingRowDto> rows = jdbc.query(
            """
            SELECT sc.stop_id, sc.city_id, bs.stop_name, bs.locality, bs.district AS stop_district,
                   bc.city_name, bc.district AS city_district, ex.decision_status
            """ + fromJoin + where + " ORDER BY bc.city_name ASC, bs.stop_name ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String sid = rs.getString("stop_id");
                String cid = rs.getString("city_id");
                String fkey = sid + "::" + cid;
                String dec = rs.getString("decision_status");
                String uiStatus = "VERIFIED_EXCEPTION".equals(dec)
                    ? "Verified Exception"
                    : "UNDER_REVIEW".equals(dec) ? "Under Review" : "Unresolved";
                return new FindingRowDto(
                    fkey,
                    sid,
                    rs.getString("stop_name") + " → " + rs.getString("city_name"),
                    "Stop–City Link",
                    rs.getString("stop_district") + " stop · " + rs.getString("city_district") + " city",
                    "Cross-district city association",
                    "WARN",
                    uiStatus,
                    "bus_stop_cities",
                    Map.of("stopId", sid, "cityId", cid)
                );
            }
        );
        return pagedFindings(CHK_CROSS_DISTRICT, "Cross-district stop-to-city mappings", "bus_stop_cities", total, page, size, rows);
    }

    private PagedFindingsResponse queryDuplicateStopFindings(MapSqlParameterSource params, int page, int size) {
        String fromJoin = """
            FROM public.bus_stops a
            JOIN public.bus_stops b ON a.stop_id < b.stop_id
            LEFT JOIN admin_ops.integrity_exceptions ex
              ON ex.check_id = 'probable-duplicate-stops'
             AND ex.finding_key = (a.stop_id || '::' || b.stop_id)
            """;
        String where = """
            WHERE (
                LOWER(TRIM(a.stop_name)) = LOWER(TRIM(b.stop_name))
                OR (
                    NOT %s
                    AND a.latitude IS NOT NULL AND b.latitude IS NOT NULL
                    AND a.longitude IS NOT NULL AND b.longitude IS NOT NULL
                    AND %s <= 110.0
                )
            )
            AND (:q = '' OR LOWER(a.stop_id) LIKE CONCAT('%%', :q, '%%')
                 OR LOWER(b.stop_id) LIKE CONCAT('%%', :q, '%%')
                 OR LOWER(a.stop_name) LIKE CONCAT('%%', :q, '%%')
                 OR LOWER(b.stop_name) LIKE CONCAT('%%', :q, '%%'))
            AND (
                (:status = 'ALL' AND NOT (
                    ex.decision_status = 'DISTINCT_PAIR'
                    AND COALESCE(ex.evidence_snapshot->>'nameA', '') = a.stop_name
                    AND COALESCE(ex.evidence_snapshot->>'nameB', '') = b.stop_name
                ))
                OR (:status = 'UNRESOLVED' AND ex.decision_status IS NULL)
                OR (:status = 'UNDER_REVIEW' AND ex.decision_status = 'UNDER_REVIEW')
                OR (:status = 'VERIFIED_EXCEPTION' AND ex.decision_status = 'DISTINCT_PAIR')
            )
            """.formatted(PLACEHOLDER_CENTROID_PAIR_EXPR, HAVERSINE_METERS_EXPR);

        long total = countWithParams("SELECT COUNT(*) " + fromJoin + where, params);
        List<FindingRowDto> rows = jdbc.query(
            """
            SELECT a.stop_id AS id_a, a.stop_name AS name_a, a.district AS dist_a,
                   b.stop_id AS id_b, b.stop_name AS name_b, b.district AS dist_b,
                   ROUND(%s::numeric, 1) AS dist_m,
                   ex.decision_status
            """.formatted(HAVERSINE_METERS_EXPR)
                + fromJoin + where + " ORDER BY a.stop_name ASC, a.stop_id ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String idA = rs.getString("id_a");
                String idB = rs.getString("id_b");
                String nameA = rs.getString("name_a");
                String nameB = rs.getString("name_b");
                boolean sameName = nameA != null && nameB != null && nameA.trim().equalsIgnoreCase(nameB.trim());
                double distM = rs.getDouble("dist_m");
                String issue = sameName && distM <= 110.0
                    ? "Identical name & within " + distM + "m"
                    : sameName ? "Identical stop name (" + distM + "m apart)" : "Coordinates within " + distM + "m";
                String dec = rs.getString("decision_status");
                String uiStatus = "DISTINCT_PAIR".equals(dec)
                    ? "Verified Exception"
                    : "UNDER_REVIEW".equals(dec) ? "Under Review" : "Unresolved";
                return new FindingRowDto(
                    idA + "::" + idB,
                    idA,
                    nameA + " ↔ " + nameB,
                    "Stop Pair",
                    rs.getString("dist_a") + " / " + rs.getString("dist_b"),
                    issue,
                    "WARN",
                    uiStatus,
                    "bus_stops",
                    Map.of("stopIdA", idA, "stopIdB", idB, "distanceMeters", distM)
                );
            }
        );
        return pagedFindings(CHK_DUPLICATE_STOPS, "Probable duplicate stops", "bus_stops", total, page, size, rows);
    }

    private PagedFindingsResponse querySequenceGapFindings(MapSqlParameterSource params, int page, int size) {
        String inner = """
            SELECT rs.route_id, COALESCE(r.public_route_number, rs.route_id) AS route_num,
                   COUNT(*) AS stop_cnt, MIN(rs.stop_sequence) AS min_seq, MAX(rs.stop_sequence) AS max_seq
            FROM public.bus_route_stops rs
            LEFT JOIN public.bus_routes r ON r.route_id = rs.route_id
            GROUP BY rs.route_id, r.public_route_number
            HAVING MIN(rs.stop_sequence) <> 1
                OR MAX(rs.stop_sequence) <> COUNT(*)
                OR COUNT(DISTINCT rs.stop_sequence) <> COUNT(*)
            """;
        String where = """
            WHERE (:q = '' OR LOWER(route_id) LIKE CONCAT('%', :q, '%') OR LOWER(route_num) LIKE CONCAT('%', :q, '%'))
              AND (:status = 'ALL' OR :status = 'UNRESOLVED')
            """;
        long total = countWithParams("SELECT COUNT(*) FROM (" + inner + ") t " + where, params);
        List<FindingRowDto> rows = jdbc.query(
            "SELECT * FROM (" + inner + ") t " + where + " ORDER BY route_id ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String rid = rs.getString("route_id");
                return new FindingRowDto(
                    rid,
                    rid,
                    rs.getString("route_num"),
                    "Route Stops",
                    "count=" + rs.getInt("stop_cnt") + ", range=" + rs.getInt("min_seq") + ".." + rs.getInt("max_seq"),
                    "Non-contiguous or non-1-based sequence numbering",
                    "ERROR",
                    "Unresolved",
                    "bus_route_stops",
                    Map.of()
                );
            }
        );
        return pagedFindings(CHK_SEQUENCE_GAPS, "Route stop sequence gaps or incorrect numbering", "bus_route_stops", total, page, size, rows);
    }

    private PagedFindingsResponse queryCoordinateFindings(MapSqlParameterSource params, int page, int size) {
        String where = """
            WHERE (%s)
              AND (:q = '' OR LOWER(stop_id) LIKE CONCAT('%%', :q, '%%')
                   OR LOWER(stop_name) LIKE CONCAT('%%', :q, '%%')
                   OR LOWER(locality) LIKE CONCAT('%%', :q, '%%')
                   OR LOWER(district) LIKE CONCAT('%%', :q, '%%'))
              AND (:status = 'ALL' OR :status = 'UNRESOLVED')
            """.formatted(COORDINATE_ISSUE_PREDICATE);
        long total = countWithParams("SELECT COUNT(*) FROM public.bus_stops " + where, params);
        List<FindingRowDto> rows = jdbc.query(
            """
            SELECT stop_id, stop_name, locality, district, latitude, longitude
            FROM public.bus_stops
            """ + where + " ORDER BY stop_name ASC, stop_id ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String sid = rs.getString("stop_id");
                var lat = rs.getBigDecimal("latitude");
                var lng = rs.getBigDecimal("longitude");
                String cur = (lat == null || lng == null) ? "NULL" : lat.toPlainString() + ", " + lng.toPlainString();
                String issue;
                if (lat == null || lng == null) {
                    issue = "Missing GPS coordinates";
                } else if (lat.doubleValue() == 0.0 || lng.doubleValue() == 0.0) {
                    issue = "Zero placeholder coordinates";
                } else if ("22.572600".equals(lat.toPlainString()) && "88.363900".equals(lng.toPlainString())) {
                    issue = "Unverified Kolkata centroid placeholder";
                } else {
                    issue = "Outside West Bengal bounds (20..28.5 N, 85..90.5 E)";
                }
                return new FindingRowDto(
                    sid,
                    sid,
                    rs.getString("stop_name"),
                    "Bus Stop",
                    cur,
                    issue,
                    "WARN",
                    "Unresolved",
                    "bus_stops",
                    Map.of("locality", rs.getString("locality"), "district", rs.getString("district"))
                );
            }
        );
        return pagedFindings(CHK_COORDINATES, "Invalid, missing, or placeholder GPS coordinates", "bus_stops", total, page, size, rows);
    }

    private PagedFindingsResponse queryEndpointMismatchFindings(MapSqlParameterSource params, int page, int size) {
        String fromJoin = """
            FROM public.bus_routes r
            LEFT JOIN public.bus_stops orig ON orig.stop_id = r.origin_stop_id
            LEFT JOIN public.bus_stops dest ON dest.stop_id = r.destination_stop_id
            """;
        String where = """
            WHERE EXISTS (SELECT 1 FROM public.bus_route_stops rs WHERE rs.route_id = r.route_id)
              AND (%s)
              AND (:q = '' OR LOWER(r.route_id) LIKE CONCAT('%%', :q, '%%')
                   OR LOWER(COALESCE(r.public_route_number, '')) LIKE CONCAT('%%', :q, '%%'))
              AND (:status = 'ALL' OR :status = 'UNRESOLVED')
            """.formatted(ENDPOINT_MISMATCH_PREDICATE);
        long total = countWithParams("SELECT COUNT(*) " + fromJoin + where, params);
        List<FindingRowDto> rows = jdbc.query(
            """
            SELECT r.route_id, r.public_route_number, r.direction,
                   COALESCE(orig.stop_name, r.origin_stop_id) AS orig_name,
                   COALESCE(dest.stop_name, r.destination_stop_id) AS dest_name,
                   (SELECT COALESCE(bs1.stop_name, rs1.stop_id) FROM public.bus_route_stops rs1 LEFT JOIN public.bus_stops bs1 ON bs1.stop_id = rs1.stop_id WHERE rs1.route_id = r.route_id ORDER BY rs1.stop_sequence ASC LIMIT 1) AS first_stop,
                   (SELECT COALESCE(bs2.stop_name, rs2.stop_id) FROM public.bus_route_stops rs2 LEFT JOIN public.bus_stops bs2 ON bs2.stop_id = rs2.stop_id WHERE rs2.route_id = r.route_id ORDER BY rs2.stop_sequence DESC LIMIT 1) AS last_stop
            """ + fromJoin + where + " ORDER BY r.route_id ASC LIMIT :limit OFFSET :offset",
            params,
            (rs, i) -> {
                String rid = rs.getString("route_id");
                return new FindingRowDto(
                    rid,
                    rid,
                    rs.getString("public_route_number") + " (" + rs.getString("direction") + ")",
                    "Bus Route",
                    "Stored: " + rs.getString("orig_name") + " → " + rs.getString("dest_name"),
                    "Timeline ends at " + rs.getString("first_stop") + " → " + rs.getString("last_stop"),
                    "WARN",
                    "Unresolved",
                    "bus_routes",
                    Map.of()
                );
            }
        );
        return pagedFindings(CHK_ENDPOINT_MISMATCH, "Route endpoints differing from ordered stops", "bus_routes", total, page, size, rows);
    }

    private PagedFindingsResponse queryCustomRequiredFindings(MapSqlParameterSource params, int page, int size) {
        var defs = jdbc.queryForList(
            """
            SELECT id, resource_type, field_key, label
            FROM admin_ops.custom_field_definitions
            WHERE active = TRUE AND required_on_entry = TRUE
            ORDER BY resource_type ASC, display_order ASC
            """,
            Map.of()
        );
        if (defs.isEmpty()) {
            return pagedFindings(CHK_CUSTOM_REQUIRED, "Required custom field coverage", "custom_fields", 0, page, size, List.of());
        }

        Map<String, String> valueTables = valueTableSpecs();
        Map<String, String> nameColumns = Map.of(
            "bus_operators", "operator_name",
            "bus_stops", "stop_name",
            "bus_cities", "city_name",
            "bus_routes", "public_route_number",
            "bus_services", "published_bus_name"
        );
        String qVal = String.valueOf(params.getValue("q") == null ? "" : params.getValue("q"));

        List<FindingRowDto> allMatches = new ArrayList<>();
        for (var row : defs) {
            String resType = String.valueOf(row.get("resource_type"));
            String spec = valueTables.get(resType);
            if (spec == null) continue;
            String[] parts = spec.split(":");
            String tbl = parts[0];
            String pk = parts[1];
            String defId = String.valueOf(row.get("id"));
            String label = String.valueOf(row.get("label"));
            String nameCol = nameColumns.getOrDefault(resType, pk);
            List<Map<String, Object>> missingRows = jdbc.queryForList(
                """
                SELECT p.%s AS rk, COALESCE(p.%s::text, p.%s::text) AS rlbl
                FROM public.%s p
                WHERE NOT EXISTS (
                    SELECT 1 FROM %s v
                    WHERE v.%s = p.%s AND v.field_definition_id = CAST(:defId AS uuid)
                )
                ORDER BY p.%s ASC
                LIMIT 200
                """.formatted(pk, nameCol, pk, resType, tbl, pk, pk, pk),
                Map.of("defId", defId)
            );
            for (var mr : missingRows) {
                String rk = String.valueOf(mr.get("rk"));
                String rlbl = String.valueOf(mr.get("rlbl"));
                if (!qVal.isEmpty() && !rk.toLowerCase().contains(qVal) && !rlbl.toLowerCase().contains(qVal) && !label.toLowerCase().contains(qVal)) {
                    continue;
                }
                allMatches.add(new FindingRowDto(
                    resType + "::" + rk,
                    rk,
                    rlbl,
                    resType,
                    "Missing: " + label,
                    "Required custom field '" + label + "' not populated",
                    "WARN",
                    "Unresolved",
                    "custom_fields",
                    Map.of("resourceType", resType, "fieldKey", String.valueOf(row.get("field_key")))
                ));
            }
        }
        long total = allMatches.size();
        int from = Math.min(page * size, allMatches.size());
        int to = Math.min(from + size, allMatches.size());
        return pagedFindings(CHK_CUSTOM_REQUIRED, "Required custom field coverage", "custom_fields", total, page, size, allMatches.subList(from, to));
    }

    private boolean isCustomFieldMissingForRecord(String resType, String recordKey) {
        String spec = valueTableSpecs().get(resType);
        if (spec == null) return false;
        String[] parts = spec.split(":");
        String tbl = parts[0];
        String pk = parts[1];
        Long missingDefs = jdbc.queryForObject(
            """
            SELECT COUNT(*)
            FROM admin_ops.custom_field_definitions d
            WHERE d.active = TRUE
              AND d.required_on_entry = TRUE
              AND d.resource_type = :resType
              AND NOT EXISTS (
                  SELECT 1 FROM %s v
                  WHERE v.%s = :rk AND v.field_definition_id = d.id
              )
            """.formatted(tbl, pk),
            Map.of("resType", resType, "rk", recordKey),
            Long.class
        );
        return missingDefs != null && missingDefs > 0;
    }

    private static Map<String, String> valueTableSpecs() {
        return Map.of(
            "bus_operators", "admin_ops.operator_custom_values:operator_id",
            "bus_stops", "admin_ops.stop_custom_values:stop_id",
            "bus_cities", "admin_ops.city_custom_values:city_id",
            "bus_routes", "admin_ops.route_custom_values:route_id",
            "bus_services", "admin_ops.service_custom_values:route_id"
        );
    }

    private PagedFindingsResponse pagedFindings(
        String checkId,
        String title,
        String targetResource,
        long total,
        int page,
        int size,
        List<FindingRowDto> rows
    ) {
        int totalPages = Math.max(1, (int) Math.ceil((double) total / size));
        return new PagedFindingsResponse(checkId, title, targetResource, total, page, size, totalPages, rows);
    }

    private long count(String sql) {
        Long cnt = jdbc.queryForObject(sql, Map.of(), Long.class);
        return cnt != null ? cnt : 0L;
    }

    private long countWithParams(String sql, MapSqlParameterSource params) {
        Long cnt = jdbc.queryForObject(sql, params, Long.class);
        return cnt != null ? cnt : 0L;
    }

    private boolean queryExists(String sql, Map<String, Object> params) {
        Long cnt = jdbc.queryForObject(sql, params, Long.class);
        return cnt != null && cnt > 0L;
    }

    private List<CheckFindingItem> querySamples(String sql) {
        return jdbc.query(
            sql,
            Map.of(),
            (rs, idx) -> new CheckFindingItem(
                rs.getString("k"),
                rs.getString("lbl"),
                rs.getString("detail")
            )
        );
    }
}
