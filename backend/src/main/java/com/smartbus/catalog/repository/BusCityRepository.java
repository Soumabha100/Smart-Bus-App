package com.smartbus.catalog.repository;

import com.smartbus.catalog.entity.BusCity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface BusCityRepository extends JpaRepository<BusCity, String> {

    @Query("""
        SELECT c FROM BusCity c
        WHERE :q = ''
           OR LOWER(c.cityName) LIKE CONCAT('%', :q, '%')
           OR LOWER(c.district) LIKE CONCAT('%', :q, '%')
        ORDER BY
          CASE WHEN LOWER(c.cityName) LIKE CONCAT(:q, '%') THEN 0 ELSE 1 END ASC,
          c.cityName ASC
        """)
    List<BusCity> searchCities(@Param("q") String query);

    @Query("SELECT sc.stopId FROM BusStopCity sc WHERE sc.cityId = :cityId")
    List<String> findMappedStopIds(@Param("cityId") String cityId);

    @Query("""
        SELECT sc.stopId FROM BusStopCity sc
        JOIN BusCity c ON sc.cityId = c.cityId
        WHERE LOWER(c.cityName) = :term
           OR LOWER(c.cityName) LIKE CONCAT(:term, '%')
        """)
    List<String> findStopIdsByCityNameTerm(@Param("term") String term);

    @Query("SELECT sc.cityId FROM BusStopCity sc WHERE sc.stopId = :stopId")
    List<String> findCityIdsByStopId(@Param("stopId") String stopId);

    @Query("SELECT sc.cityId, sc.stopId FROM BusStopCity sc")
    List<Object[]> findAllCityStopMappings();

    @Query("SELECT sc.cityId, COUNT(sc.stopId) FROM BusStopCity sc GROUP BY sc.cityId")
    List<Object[]> countStopsByCity();
}
