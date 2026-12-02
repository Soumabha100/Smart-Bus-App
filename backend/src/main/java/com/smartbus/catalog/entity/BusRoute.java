package com.smartbus.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

@Entity
@Table(name = "bus_routes")
public class BusRoute {

    @Id
    @Column(name = "route_id", nullable = false, length = 80)
    private String routeId;

    @Column(name = "public_route_number", nullable = false, length = 64)
    private String publicRouteNumber;

    @Column(name = "direction", nullable = false, length = 16)
    private String direction;

    @Column(name = "service_category", nullable = false, length = 80)
    private String serviceCategory;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "origin_stop_id", nullable = false)
    private BusStop originStop;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "destination_stop_id", nullable = false)
    private BusStop destinationStop;

    @Column(name = "via_summary", columnDefinition = "TEXT")
    private String viaSummary;

    @Column(name = "source_id", length = 32)
    private String sourceId;

    @Column(name = "verification_status", nullable = false, length = 32)
    private String verificationStatus;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @OneToOne(mappedBy = "route", fetch = FetchType.LAZY)
    private BusService service;

    public BusRoute() {}

    public String getRouteId() { return routeId; }
    public String getPublicRouteNumber() { return publicRouteNumber; }
    public String getDirection() { return direction; }
    public String getServiceCategory() { return serviceCategory; }
    public BusStop getOriginStop() { return originStop; }
    public BusStop getDestinationStop() { return destinationStop; }
    public String getViaSummary() { return viaSummary; }
    public String getSourceId() { return sourceId; }
    public String getVerificationStatus() { return verificationStatus; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public BusService getService() { return service; }
}
