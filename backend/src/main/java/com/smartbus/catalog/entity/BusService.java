package com.smartbus.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

import java.time.LocalTime;
import java.time.OffsetDateTime;

@Entity
@Table(name = "bus_services")
public class BusService {

    @Id
    @Column(name = "route_id", nullable = false, length = 80)
    private String routeId;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @MapsId
    @JoinColumn(name = "route_id", nullable = false)
    private BusRoute route;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "operator_id", nullable = false)
    private BusOperator operator;

    @Column(name = "published_bus_name", nullable = false, length = 220)
    private String publishedBusName;

    @Column(name = "coach_type", nullable = false, length = 120)
    private String coachType;

    @Column(name = "is_ac", nullable = false)
    private boolean isAc;

    @Column(name = "seat_type", nullable = false, length = 32)
    private String seatType;

    @Column(name = "calendar_id", nullable = false, length = 32)
    private String calendarId;

    @Column(name = "first_departure", nullable = false)
    private LocalTime firstDeparture;

    @Column(name = "last_departure", nullable = false)
    private LocalTime lastDeparture;

    @Column(name = "frequency_min_minutes", nullable = false)
    private int frequencyMinMinutes;

    @Column(name = "typical_duration_minutes", nullable = false)
    private int typicalDurationMinutes;

    @Column(name = "min_fare_inr", nullable = false)
    private int minFareInr;

    @Column(name = "source_id", length = 32)
    private String sourceId;

    @Column(name = "verification_status", nullable = false, length = 32)
    private String verificationStatus;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    public BusService() {}

    public String getRouteId() { return routeId; }
    public BusRoute getRoute() { return route; }
    public BusOperator getOperator() { return operator; }
    public String getPublishedBusName() { return publishedBusName; }
    public String getCoachType() { return coachType; }
    public boolean isAc() { return isAc; }
    public String getSeatType() { return seatType; }
    public String getCalendarId() { return calendarId; }
    public LocalTime getFirstDeparture() { return firstDeparture; }
    public LocalTime getLastDeparture() { return lastDeparture; }
    public int getFrequencyMinMinutes() { return frequencyMinMinutes; }
    public int getTypicalDurationMinutes() { return typicalDurationMinutes; }
    public int getMinFareInr() { return minFareInr; }
    public String getSourceId() { return sourceId; }
    public String getVerificationStatus() { return verificationStatus; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
