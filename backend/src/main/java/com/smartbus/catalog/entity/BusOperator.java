package com.smartbus.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

@Entity
@Table(name = "bus_operators")
public class BusOperator {

    @Id
    @Column(name = "operator_id", nullable = false, length = 64)
    private String operatorId;

    @Column(name = "operator_name", nullable = false, length = 200)
    private String operatorName;

    @Column(name = "service_type", nullable = false, length = 32)
    private String serviceType;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    public BusOperator() {}

    public String getOperatorId() { return operatorId; }
    public String getOperatorName() { return operatorName; }
    public String getServiceType() { return serviceType; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
