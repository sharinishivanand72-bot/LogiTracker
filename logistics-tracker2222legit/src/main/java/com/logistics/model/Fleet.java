package com.logistics.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "fleet")
public class Fleet {

    @Id
    @Column(name = "vehicle_id")
    private String vehicleId;

    @Column(name = "current_load", nullable = false)
    private int currentLoad;

    @Column(name = "max_load", nullable = false)
    private int maxLoad;

    @Column(nullable = false)
    private double lat;

    @Column(nullable = false)
    private double lon;

    @Column(nullable = false)
    private String status;

    @Column(nullable = false)
    private String city;

    // JPA requires no-arg constructor
    public Fleet() {}

    public Fleet(String vehicleId, int currentLoad, int maxLoad, double lat, double lon, String status, String city) {
        this.vehicleId = vehicleId;
        this.currentLoad = currentLoad;
        this.maxLoad = maxLoad;
        this.lat = lat;
        this.lon = lon;
        this.status = status;
        this.city = city;
    }

    // Legacy constructor for backward compatibility
    public Fleet(String vehicleId, int currentLoad, double lat, double lon, String status) {
        this(vehicleId, currentLoad, 200, lat, lon, status, "");
    }

    public String getVehicleId() { return vehicleId; }
    public void setVehicleId(String vehicleId) { this.vehicleId = vehicleId; }

    public int getCurrentLoad() { return currentLoad; }
    public void setCurrentLoad(int currentLoad) { this.currentLoad = currentLoad; }

    public int getMaxLoad() { return maxLoad; }
    public void setMaxLoad(int maxLoad) { this.maxLoad = maxLoad; }

    public double getLat() { return lat; }
    public void setLat(double lat) { this.lat = lat; }

    public double getLon() { return lon; }
    public void setLon(double lon) { this.lon = lon; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getCity() { return city; }
    public void setCity(String city) { this.city = city; }
}
