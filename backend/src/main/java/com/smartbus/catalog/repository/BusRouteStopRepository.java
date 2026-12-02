package com.smartbus.catalog.repository;

import com.smartbus.catalog.entity.BusRouteStop;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface BusRouteStopRepository extends JpaRepository<BusRouteStop, Long> {

    @Query("""
        SELECT rs FROM BusRouteStop rs
        JOIN FETCH rs.stop s
        WHERE rs.route.routeId = :routeId
        ORDER BY rs.stopSequence ASC
        """)
    List<BusRouteStop> findDetailedByRouteId(@Param("routeId") String routeId);

    @Query("""
        SELECT rs FROM BusRouteStop rs
        JOIN FETCH rs.stop s
        WHERE rs.route.routeId IN :routeIds
        ORDER BY rs.route.routeId ASC, rs.stopSequence ASC
        """)
    List<BusRouteStop> findDetailedByRouteIds(@Param("routeIds") List<String> routeIds);
}
