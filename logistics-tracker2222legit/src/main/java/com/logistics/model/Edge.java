package com.logistics.model;

public class Edge<T extends Cargo> {
    private LogisticsNode<T> from;
    private LogisticsNode<T> to;
    private int capacity;
    private int flow;
    private double congestionFactor; // 1.0 = normal, < 1.0 = reduced capacity

    // for residual graph
    private Edge<T> reverseEdge;

    public Edge(LogisticsNode<T> from, LogisticsNode<T> to, int capacity, double congestionFactor) {
        this.from = from;
        this.to = to;
        this.capacity = capacity;
        this.flow = 0;
        this.congestionFactor = congestionFactor;
    }

    public LogisticsNode<T> getFrom() { return from; }
    public LogisticsNode<T> getTo() { return to; }

    public int getEffectiveCapacity() {
        return (int) (capacity * congestionFactor);
    }

    public int getCapacity() { return capacity; }
    public void setCapacity(int capacity) { this.capacity = capacity; }

    public int getFlow() { return flow; }
    public void setFlow(int flow) { this.flow = flow; }

    public double getCongestionFactor() { return congestionFactor; }
    public void setCongestionFactor(double congestionFactor) { this.congestionFactor = congestionFactor; }

    public Edge<T> getReverseEdge() { return reverseEdge; }
    public void setReverseEdge(Edge<T> reverseEdge) { this.reverseEdge = reverseEdge; }

    public int getResidualCapacity() {
        return getEffectiveCapacity() - flow;
    }

    public void addFlow(int amount) {
        this.flow += amount;
        this.reverseEdge.flow -= amount;
    }
}
