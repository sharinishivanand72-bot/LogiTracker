package com.logistics.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "routes")
public class Route {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "start_node", nullable = false, length = 50)
    private String startNode;

    @Column(name = "end_node", nullable = false, length = 50)
    private String endNode;

    @Column(nullable = false)
    private double distance;

    @Column(nullable = false)
    private int capacity;

    @Column(name = "congestion_factor", nullable = false)
    private double congestionFactor;

    public Route() {}

    public Route(String startNode, String endNode, double distance, int capacity, double congestionFactor) {
        this.startNode = startNode;
        this.endNode = endNode;
        this.distance = distance;
        this.capacity = capacity;
        this.congestionFactor = congestionFactor;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getStartNode() { return startNode; }
    public void setStartNode(String startNode) { this.startNode = startNode; }

    public String getEndNode() { return endNode; }
    public void setEndNode(String endNode) { this.endNode = endNode; }

    public double getDistance() { return distance; }
    public void setDistance(double distance) { this.distance = distance; }

    public int getCapacity() { return capacity; }
    public void setCapacity(int capacity) { this.capacity = capacity; }

    public double getCongestionFactor() { return congestionFactor; }
    public void setCongestionFactor(double congestionFactor) { this.congestionFactor = congestionFactor; }
}
