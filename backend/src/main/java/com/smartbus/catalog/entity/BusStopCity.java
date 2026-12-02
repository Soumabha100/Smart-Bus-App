package com.smartbus.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.util.Objects;

@Entity
@Table(name = "bus_stop_cities")
@IdClass(BusStopCity.BusStopCityId.class)
public class BusStopCity {

    @Id
    @Column(name = "stop_id", nullable = false, length = 80)
    private String stopId;

    @Id
    @Column(name = "city_id", nullable = false, length = 64)
    private String cityId;

    public BusStopCity() {}

    public String getStopId() { return stopId; }
    public String getCityId() { return cityId; }

    public static class BusStopCityId implements Serializable {
        private String stopId;
        private String cityId;

        public BusStopCityId() {}

        public BusStopCityId(String stopId, String cityId) {
            this.stopId = stopId;
            this.cityId = cityId;
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof BusStopCityId that)) return false;
            return Objects.equals(stopId, that.stopId) && Objects.equals(cityId, that.cityId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(stopId, cityId);
        }
    }
}
