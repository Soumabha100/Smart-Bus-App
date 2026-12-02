package com.smartbus.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "bus_cities")
public class BusCity {

    @Id
    @Column(name = "city_id", nullable = false, length = 64)
    private String cityId;

    @Column(name = "city_name", nullable = false, length = 120)
    private String cityName;

    @Column(name = "district", nullable = false, length = 120)
    private String district;

    @Column(name = "state", nullable = false, length = 80)
    private String state;

    public BusCity() {}

    public String getCityId() { return cityId; }
    public String getCityName() { return cityName; }
    public String getDistrict() { return district; }
    public String getState() { return state; }
}
