package com.smartbus.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

@Entity
@Table(name = "bus_stops")
public class BusStop {

    @Id
    @Column(name = "stop_id", nullable = false, length = 80)
    private String stopId;

    @Column(name = "stop_name", nullable = false, length = 160)
    private String stopName;

    @Column(name = "locality", nullable = false, length = 160)
    private String locality;

    @Column(name = "district", nullable = false, length = 120)
    private String district;

    @Column(name = "state", nullable = false, length = 80)
    private String state;

    @Column(name = "latitude", nullable = false, precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", nullable = false, precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    public BusStop() {}

    public String getStopId() { return stopId; }
    public String getStopName() { return stopName; }
    public String getLocality() { return locality; }
    public String getDistrict() { return district; }
    public String getState() { return state; }
    public BigDecimal getLatitude() { return latitude; }
    public BigDecimal getLongitude() { return longitude; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
