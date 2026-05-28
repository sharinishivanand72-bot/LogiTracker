package com.logistics.graph;

import com.logistics.model.Cargo;
import com.logistics.model.Edge;
import com.logistics.model.LogisticsNode;

import java.util.*;

public class FlowNetwork<T extends Cargo> {
    private Map<LogisticsNode<T>, List<Edge<T>>> adjacencyList;

    public FlowNetwork() {
        this.adjacencyList = new HashMap<>();
    }

    public void addNode(LogisticsNode<T> node) {
        adjacencyList.putIfAbsent(node, new ArrayList<>());
    }

    public void addEdge(LogisticsNode<T> from, LogisticsNode<T> to, int capacity, double congestion) {
        addNode(from);
        addNode(to);

        Edge<T> forward = new Edge<>(from, to, capacity, congestion);
        Edge<T> backward = new Edge<>(to, from, 0, 1.0); // Backward edge has 0 capacity initially

        forward.setReverseEdge(backward);
        backward.setReverseEdge(forward);

        adjacencyList.get(from).add(forward);
        adjacencyList.get(to).add(backward);
    }

    public Collection<LogisticsNode<T>> getNodes() {
        return adjacencyList.keySet();
    }

    public List<Edge<T>> getEdges(LogisticsNode<T> node) {
        return adjacencyList.getOrDefault(node, Collections.emptyList());
    }

    public List<Edge<T>> getAllEdges() {
        List<Edge<T>> allEdges = new ArrayList<>();
        for (List<Edge<T>> edges : adjacencyList.values()) {
            allEdges.addAll(edges);
        }
        return allEdges;
    }
}
