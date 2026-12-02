package com.smartbus.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "bus_route_stops")
public class BusRouteStop {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "route_id", nullable = false)
    private BusRoute route;

    @Column(name = "stop_sequence", nullable = false)
    private int stopSequence;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "stop_id", nullable = false)
    private BusStop stop;

    @Column(name = "pickup_allowed", nullable = false)
    private boolean pickupAllowed;

    @Column(name = "dropoff_allowed", nullable = false)
    private boolean dropoffAllowed;

    public BusRouteStop() {}

    public Long getId() { return id; }
    public BusRoute getRoute() { return route; }
    public int getStopSequence() { return stopSequence; }
    public BusStop getStop() { return stop; }
    public boolean isPickupAllowed() { return pickupAllowed; }
    public boolean isDropoffAllowed() { return dropoffAllowed; }
}
