package com.smartbus.catalog.repository;

import com.smartbus.catalog.entity.BusRoute;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface BusRouteRepository extends JpaRepository<BusRoute, String> {

    @Query("""
        SELECT DISTINCT r FROM BusRoute r
        JOIN FETCH r.originStop o
        JOIN FETCH r.destinationStop d
        JOIN FETCH r.service s
        JOIN FETCH s.operator op
        WHERE (o.stopId IN :originIds AND d.stopId IN :destIds)
           OR (UPPER(r.direction) = 'CIRCULAR' AND o.stopId IN :destIds AND d.stopId IN :originIds)
           OR EXISTS (
               SELECT 1 FROM BusRouteStop rs1, BusRouteStop rs2
               WHERE rs1.route.routeId = r.routeId
                 AND rs2.route.routeId = r.routeId
                 AND rs1.stop.stopId IN :originIds
                 AND rs2.stop.stopId IN :destIds
                 AND (
                     (rs1.stopSequence < rs2.stopSequence
                      AND rs1.pickupAllowed = TRUE
                      AND rs2.dropoffAllowed = TRUE)
                     OR
                     (UPPER(r.direction) = 'CIRCULAR'
                      AND rs1.stopSequence > rs2.stopSequence
                      AND (rs1.pickupAllowed = TRUE OR rs1.dropoffAllowed = TRUE)
                      AND (rs2.dropoffAllowed = TRUE OR rs2.pickupAllowed = TRUE))
                 )
           )
        ORDER BY s.minFareInr ASC, s.firstDeparture ASC, r.routeId ASC
        """)
    List<BusRoute> findTripsByStopSets(
        @Param("originIds") Collection<String> originIds,
        @Param("destIds") Collection<String> destIds
    );

    @Query("""
        SELECT r FROM BusRoute r
        JOIN FETCH r.originStop o
        JOIN FETCH r.destinationStop d
        LEFT JOIN FETCH r.service s
        LEFT JOIN FETCH s.operator op
        ORDER BY r.routeId ASC
        """)
    List<BusRoute> findAllWithDetails();

    @Query("""
        SELECT r FROM BusRoute r
        JOIN FETCH r.originStop o
        JOIN FETCH r.destinationStop d
        LEFT JOIN FETCH r.service s
        LEFT JOIN FETCH s.operator op
        WHERE r.routeId = :routeId
        """)
    Optional<BusRoute> findDetailedById(@Param("routeId") String routeId);

    @Query("""
        SELECT r FROM BusRoute r
        JOIN FETCH r.originStop o
        JOIN FETCH r.destinationStop d
        LEFT JOIN FETCH r.service s
        LEFT JOIN FETCH s.operator op
        WHERE LOWER(r.publicRouteNumber) = LOWER(:publicRouteNumber)
          AND r.routeId <> :excludeRouteId
        ORDER BY r.direction ASC, r.routeId ASC
        """)
    List<BusRoute> findSiblingDirections(
        @Param("publicRouteNumber") String publicRouteNumber,
        @Param("excludeRouteId") String excludeRouteId
    );

    @Query("""
        SELECT r FROM BusRoute r
        JOIN FETCH r.originStop o
        JOIN FETCH r.destinationStop d
        LEFT JOIN FETCH r.service s
        LEFT JOIN FETCH s.operator op
        WHERE :q <> '' AND (
            LOWER(r.publicRouteNumber) LIKE CONCAT('%', :q, '%')
            OR LOWER(o.stopName) LIKE CONCAT('%', :q, '%')
            OR LOWER(d.stopName) LIKE CONCAT('%', :q, '%')
        )
        ORDER BY
          CASE
            WHEN LOWER(r.publicRouteNumber) = :q THEN 0
            WHEN LOWER(r.publicRouteNumber) LIKE CONCAT(:q, '%') THEN 1
            WHEN LOWER(r.publicRouteNumber) LIKE CONCAT('%', :q, '%') THEN 2
            ELSE 3
          END ASC,
          r.publicRouteNumber ASC,
          r.direction ASC
        """)
    List<BusRoute> findTopRouteSuggestions(@Param("q") String query, Pageable pageable);

    @Query(
        value = """
            SELECT r FROM BusRoute r
            JOIN FETCH r.originStop o
            JOIN FETCH r.destinationStop d
            LEFT JOIN FETCH r.service s
            LEFT JOIN FETCH s.operator op
            WHERE (:filterByRouteIds = FALSE OR r.routeId IN :routeIds)
              AND (:filterByAc = FALSE OR COALESCE(s.isAc, FALSE) = :isAcValue)
              AND (:serviceType = '' OR LOWER(COALESCE(op.serviceType, '')) = :serviceType)
              AND (:operatorId = '' OR LOWER(COALESCE(op.operatorId, '')) = :operatorId)
              AND (:stopId = '' OR r.originStop.stopId = :stopId
                   OR r.destinationStop.stopId = :stopId
                   OR EXISTS (
                       SELECT 1 FROM BusRouteStop rs
                       WHERE rs.route.routeId = r.routeId AND rs.stop.stopId = :stopId
                   ))
              AND (:cityId = '' OR EXISTS (
                       SELECT 1 FROM BusStopCity sc
                       WHERE sc.cityId = :cityId AND (
                           sc.stopId = r.originStop.stopId
                           OR sc.stopId = r.destinationStop.stopId
                           OR EXISTS (
                               SELECT 1 FROM BusRouteStop rs
                               WHERE rs.route.routeId = r.routeId AND rs.stop.stopId = sc.stopId
                           )
                       )
                   ))
              AND (:district = '' OR LOWER(o.district) = :district
                   OR LOWER(d.district) = :district
                   OR EXISTS (
                       SELECT 1 FROM BusRouteStop rs JOIN rs.stop st
                       WHERE rs.route.routeId = r.routeId AND LOWER(st.district) = :district
                   ))
              AND (:tier = '' OR (
                    (:tier = 'express' AND (LOWER(r.serviceCategory) LIKE '%long-distance%' OR LOWER(r.serviceCategory) LIKE '%intercity%' OR LOWER(r.serviceCategory) LIKE '%regional%' OR LOWER(r.serviceCategory) LIKE '%directory%'))
                 OR (:tier = 'commuter' AND (LOWER(r.serviceCategory) LIKE '%commuter%' OR LOWER(r.serviceCategory) LIKE '%ac city%' OR LOWER(r.serviceCategory) = 'e'))
                 OR (:tier = 'city' AND (LOWER(r.serviceCategory) LIKE '%blue-yellow%' OR LOWER(r.serviceCategory) LIKE '%200%' OR LOWER(r.serviceCategory) LIKE '%mini%' OR LOWER(r.serviceCategory) LIKE '%city%' OR LOWER(r.serviceCategory) = 'k/kb'))
                 OR (:tier = 'district' AND LOWER(r.serviceCategory) IN ('sd', 'dn', 'sta', 'm/mm/mn'))
              ))
              AND (:q = '' OR LOWER(r.publicRouteNumber) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(s.publishedBusName, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(op.operatorName, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.locality) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.locality) LIKE CONCAT('%', :q, '%')
                   OR EXISTS (
                       SELECT 1 FROM BusRouteStop rs JOIN rs.stop st
                       WHERE rs.route.routeId = r.routeId
                         AND (LOWER(st.stopName) LIKE CONCAT('%', :q, '%')
                              OR LOWER(st.locality) LIKE CONCAT('%', :q, '%'))
                   )
                   OR LOWER(COALESCE(r.viaSummary, '')) LIKE CONCAT('%', :q, '%'))
            ORDER BY
              CASE
                WHEN :q <> '' AND LOWER(r.publicRouteNumber) = :q THEN 0
                WHEN :q <> '' AND LOWER(r.publicRouteNumber) LIKE CONCAT(:q, '%') THEN 1
                WHEN :q <> '' AND (LOWER(o.stopName) LIKE CONCAT('%', :q, '%') OR LOWER(d.stopName) LIKE CONCAT('%', :q, '%')) THEN 2
                WHEN :q <> '' AND EXISTS (
                    SELECT 1 FROM BusRouteStop rs JOIN rs.stop st
                    WHERE rs.route.routeId = r.routeId AND LOWER(st.stopName) LIKE CONCAT('%', :q, '%')
                ) THEN 3
                ELSE 4
              END ASC,
              CASE
                WHEN LOWER(r.serviceCategory) LIKE '%long-distance%' OR LOWER(r.serviceCategory) LIKE '%intercity%' THEN 0
                WHEN LOWER(r.serviceCategory) LIKE '%commuter%' OR LOWER(r.serviceCategory) LIKE '%ac city%' OR LOWER(r.serviceCategory) LIKE '%regional%' THEN 1
                ELSE 2
              END ASC,
              CASE
                WHEN r.verificationStatus = 'VERIFIED' THEN 0
                WHEN r.verificationStatus = 'PARTIAL' THEN 1
                ELSE 2
              END ASC,
              COALESCE(s.isAc, FALSE) DESC,
              r.publicRouteNumber ASC,
              r.direction ASC,
              r.routeId ASC
            """,
        countQuery = """
            SELECT COUNT(DISTINCT r.routeId) FROM BusRoute r
            JOIN r.originStop o
            JOIN r.destinationStop d
            LEFT JOIN r.service s
            LEFT JOIN s.operator op
            WHERE (:filterByRouteIds = FALSE OR r.routeId IN :routeIds)
              AND (:filterByAc = FALSE OR COALESCE(s.isAc, FALSE) = :isAcValue)
              AND (:serviceType = '' OR LOWER(COALESCE(op.serviceType, '')) = :serviceType)
              AND (:operatorId = '' OR LOWER(COALESCE(op.operatorId, '')) = :operatorId)
              AND (:stopId = '' OR r.originStop.stopId = :stopId
                   OR r.destinationStop.stopId = :stopId
                   OR EXISTS (
                       SELECT 1 FROM BusRouteStop rs
                       WHERE rs.route.routeId = r.routeId AND rs.stop.stopId = :stopId
                   ))
              AND (:cityId = '' OR EXISTS (
                       SELECT 1 FROM BusStopCity sc
                       WHERE sc.cityId = :cityId AND (
                           sc.stopId = r.originStop.stopId
                           OR sc.stopId = r.destinationStop.stopId
                           OR EXISTS (
                               SELECT 1 FROM BusRouteStop rs
                               WHERE rs.route.routeId = r.routeId AND rs.stop.stopId = sc.stopId
                           )
                       )
                   ))
              AND (:district = '' OR LOWER(o.district) = :district
                   OR LOWER(d.district) = :district
                   OR EXISTS (
                       SELECT 1 FROM BusRouteStop rs JOIN rs.stop st
                       WHERE rs.route.routeId = r.routeId AND LOWER(st.district) = :district
                   ))
              AND (:tier = '' OR (
                    (:tier = 'express' AND (LOWER(r.serviceCategory) LIKE '%long-distance%' OR LOWER(r.serviceCategory) LIKE '%intercity%' OR LOWER(r.serviceCategory) LIKE '%regional%' OR LOWER(r.serviceCategory) LIKE '%directory%'))
                 OR (:tier = 'commuter' AND (LOWER(r.serviceCategory) LIKE '%commuter%' OR LOWER(r.serviceCategory) LIKE '%ac city%' OR LOWER(r.serviceCategory) = 'e'))
                 OR (:tier = 'city' AND (LOWER(r.serviceCategory) LIKE '%blue-yellow%' OR LOWER(r.serviceCategory) LIKE '%200%' OR LOWER(r.serviceCategory) LIKE '%mini%' OR LOWER(r.serviceCategory) LIKE '%city%' OR LOWER(r.serviceCategory) = 'k/kb'))
                 OR (:tier = 'district' AND LOWER(r.serviceCategory) IN ('sd', 'dn', 'sta', 'm/mm/mn'))
              ))
              AND (:q = '' OR LOWER(r.publicRouteNumber) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(s.publishedBusName, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(op.operatorName, '')) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.locality) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.locality) LIKE CONCAT('%', :q, '%')
                   OR EXISTS (
                       SELECT 1 FROM BusRouteStop rs JOIN rs.stop st
                       WHERE rs.route.routeId = r.routeId
                         AND (LOWER(st.stopName) LIKE CONCAT('%', :q, '%')
                              OR LOWER(st.locality) LIKE CONCAT('%', :q, '%'))
                   )
                   OR LOWER(COALESCE(r.viaSummary, '')) LIKE CONCAT('%', :q, '%'))
            """
    )
    Page<BusRoute> findExplorerPagedRoutes(
        @Param("q") String query,
        @Param("stopId") String stopId,
        @Param("cityId") String cityId,
        @Param("district") String district,
        @Param("operatorId") String operatorId,
        @Param("serviceType") String serviceType,
        @Param("tier") String tier,
        @Param("filterByAc") boolean filterByAc,
        @Param("isAcValue") boolean isAcValue,
        @Param("filterByRouteIds") boolean filterByRouteIds,
        @Param("routeIds") List<String> routeIds,
        Pageable pageable
    );
}
