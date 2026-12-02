package com.smartbus.catalog.repository;

import com.smartbus.catalog.entity.BusOperator;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface BusOperatorRepository extends JpaRepository<BusOperator, String> {

    @Query("""
        SELECT op.operatorId, op.operatorName, op.serviceType, COUNT(s)
        FROM BusService s
        JOIN s.operator op
        GROUP BY op.operatorId, op.operatorName, op.serviceType
        ORDER BY COUNT(s) DESC, op.operatorName ASC
        """)
    List<Object[]> findAllWithRouteCounts();
}
