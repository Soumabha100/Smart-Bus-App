package com.smartbus.catalog.repository;

import com.smartbus.catalog.entity.BusStop;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface BusStopRepository extends JpaRepository<BusStop, String> {

    @Query("""
        SELECT s FROM BusStop s
        WHERE (:district = '' OR LOWER(s.district) = :district)
          AND (:q = '' OR LOWER(s.stopName) LIKE CONCAT('%', :q, '%')
               OR LOWER(s.locality) LIKE CONCAT('%', :q, '%')
               OR LOWER(s.district) LIKE CONCAT('%', :q, '%'))
        ORDER BY
          CASE
            WHEN :q <> '' AND LOWER(s.stopName) = :q THEN 0
            WHEN :q <> '' AND LOWER(s.stopName) LIKE CONCAT(:q, '%') THEN 1
            ELSE 2
          END ASC,
          s.stopName ASC,
          s.district ASC
        """)
    List<BusStop> searchStops(@Param("district") String district, @Param("q") String query);

    @Query("""
        SELECT s FROM BusStop s
        WHERE :q <> '' AND (
            LOWER(s.stopName) LIKE CONCAT('%', :q, '%')
            OR LOWER(s.locality) LIKE CONCAT('%', :q, '%')
        )
        ORDER BY
          CASE
            WHEN LOWER(s.stopName) = :q THEN 0
            WHEN LOWER(s.stopName) LIKE CONCAT(:q, '%') THEN 1
            WHEN LOWER(s.locality) LIKE CONCAT(:q, '%') THEN 2
            ELSE 3
          END ASC,
          s.stopName ASC,
          s.locality ASC,
          s.district ASC
        """)
    List<BusStop> findStopSuggestions(@Param("q") String query, Pageable pageable);

    @Query("""
        SELECT s.district, COUNT(s)
        FROM BusStop s
        WHERE :q <> '' AND LOWER(s.district) LIKE CONCAT('%', :q, '%')
        GROUP BY s.district
        ORDER BY
          CASE WHEN LOWER(s.district) LIKE CONCAT(:q, '%') THEN 0 ELSE 1 END ASC,
          s.district ASC
        """)
    List<Object[]> findDistrictSuggestions(@Param("q") String query, Pageable pageable);

    @Query("""
        SELECT s.stopId FROM BusStop s
        WHERE LOWER(s.stopName) LIKE CONCAT('%', :term, '%')
           OR LOWER(s.locality) LIKE CONCAT('%', :term, '%')
        """)
    List<String> findStopIdsByNameOrLocality(@Param("term") String term);
}
