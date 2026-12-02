package com.smartbus.catalog.repository;

import com.smartbus.catalog.entity.BusService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface BusServiceRepository extends JpaRepository<BusService, String> {

    @Query("""
        SELECT s FROM BusService s
        JOIN FETCH s.route r
        JOIN FETCH r.originStop o
        JOIN FETCH r.destinationStop d
        JOIN FETCH s.operator op
        WHERE (:filterByAc = FALSE OR s.isAc = :isAcValue)
          AND (:serviceType = '' OR LOWER(op.serviceType) = :serviceType)
          AND (:q = '' OR LOWER(s.publishedBusName) LIKE CONCAT('%', :q, '%')
               OR LOWER(r.publicRouteNumber) LIKE CONCAT('%', :q, '%')
               OR LOWER(o.stopName) LIKE CONCAT('%', :q, '%')
               OR LOWER(d.stopName) LIKE CONCAT('%', :q, '%')
               OR LOWER(COALESCE(r.viaSummary, '')) LIKE CONCAT('%', :q, '%'))
        ORDER BY s.minFareInr ASC, s.publishedBusName ASC
        """)
    List<BusService> searchServices(
        @Param("q") String query,
        @Param("serviceType") String serviceType,
        @Param("filterByAc") boolean filterByAc,
        @Param("isAcValue") boolean isAcValue
    );

    @Query(
        value = """
            SELECT s FROM BusService s
            JOIN FETCH s.route r
            JOIN FETCH r.originStop o
            JOIN FETCH r.destinationStop d
            JOIN FETCH s.operator op
            WHERE (:filterByAc = FALSE OR s.isAc = :isAcValue)
              AND (:serviceType = '' OR LOWER(op.serviceType) = :serviceType)
              AND (:tier = '' OR (
                    (:tier = 'express' AND (LOWER(r.serviceCategory) LIKE '%long-distance%' OR LOWER(r.serviceCategory) LIKE '%intercity%' OR LOWER(r.serviceCategory) LIKE '%regional%' OR LOWER(r.serviceCategory) LIKE '%directory%'))
                 OR (:tier = 'commuter' AND (LOWER(r.serviceCategory) LIKE '%commuter%' OR LOWER(r.serviceCategory) LIKE '%ac city%' OR LOWER(r.serviceCategory) = 'e'))
                 OR (:tier = 'city' AND (LOWER(r.serviceCategory) LIKE '%blue-yellow%' OR LOWER(r.serviceCategory) LIKE '%200%' OR LOWER(r.serviceCategory) LIKE '%mini%' OR LOWER(r.serviceCategory) LIKE '%city%' OR LOWER(r.serviceCategory) = 'k/kb'))
                 OR (:tier = 'district' AND LOWER(r.serviceCategory) IN ('sd', 'dn', 'sta', 'm/mm/mn'))
              ))
              AND (:q = '' OR LOWER(s.publishedBusName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(r.publicRouteNumber) LIKE CONCAT('%', :q, '%')
                   OR LOWER(op.operatorName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.district) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.district) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(r.viaSummary, '')) LIKE CONCAT('%', :q, '%'))
            ORDER BY
              CASE
                WHEN LOWER(r.serviceCategory) LIKE '%long-distance%' OR LOWER(r.serviceCategory) LIKE '%intercity%' THEN 0
                WHEN LOWER(r.serviceCategory) LIKE '%commuter%' OR LOWER(r.serviceCategory) LIKE '%ac city%' OR LOWER(r.serviceCategory) LIKE '%regional%' THEN 1
                ELSE 2
              END ASC,
              CASE
                WHEN s.verificationStatus = 'VERIFIED' THEN 0
                WHEN s.verificationStatus = 'PARTIAL' THEN 1
                ELSE 2
              END ASC,
              s.isAc DESC,
              s.minFareInr DESC,
              r.publicRouteNumber ASC
            """,
        countQuery = """
            SELECT COUNT(s) FROM BusService s
            JOIN s.route r
            JOIN r.originStop o
            JOIN r.destinationStop d
            JOIN s.operator op
            WHERE (:filterByAc = FALSE OR s.isAc = :isAcValue)
              AND (:serviceType = '' OR LOWER(op.serviceType) = :serviceType)
              AND (:tier = '' OR (
                    (:tier = 'express' AND (LOWER(r.serviceCategory) LIKE '%long-distance%' OR LOWER(r.serviceCategory) LIKE '%intercity%' OR LOWER(r.serviceCategory) LIKE '%regional%' OR LOWER(r.serviceCategory) LIKE '%directory%'))
                 OR (:tier = 'commuter' AND (LOWER(r.serviceCategory) LIKE '%commuter%' OR LOWER(r.serviceCategory) LIKE '%ac city%' OR LOWER(r.serviceCategory) = 'e'))
                 OR (:tier = 'city' AND (LOWER(r.serviceCategory) LIKE '%blue-yellow%' OR LOWER(r.serviceCategory) LIKE '%200%' OR LOWER(r.serviceCategory) LIKE '%mini%' OR LOWER(r.serviceCategory) LIKE '%city%' OR LOWER(r.serviceCategory) = 'k/kb'))
                 OR (:tier = 'district' AND LOWER(r.serviceCategory) IN ('sd', 'dn', 'sta', 'm/mm/mn'))
              ))
              AND (:q = '' OR LOWER(s.publishedBusName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(r.publicRouteNumber) LIKE CONCAT('%', :q, '%')
                   OR LOWER(op.operatorName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(o.district) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.stopName) LIKE CONCAT('%', :q, '%')
                   OR LOWER(d.district) LIKE CONCAT('%', :q, '%')
                   OR LOWER(COALESCE(r.viaSummary, '')) LIKE CONCAT('%', :q, '%'))
            """
    )
    Page<BusService> findPagedCatalogRoutes(
        @Param("q") String query,
        @Param("serviceType") String serviceType,
        @Param("tier") String tier,
        @Param("filterByAc") boolean filterByAc,
        @Param("isAcValue") boolean isAcValue,
        Pageable pageable
    );
}
