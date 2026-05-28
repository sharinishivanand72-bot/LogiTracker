package com.logistics.algo;

import com.logistics.graph.FlowNetwork;
import com.logistics.model.Cargo;
import com.logistics.model.Edge;
import com.logistics.model.LogisticsNode;

import java.util.*;

public class EdmondsKarp<T extends Cargo> {

    public static class PathInfo {
        public final List<String> path;
        public final int bottleneck;
        public final String bottleneckFrom;
        public final String bottleneckTo;

        public PathInfo(List<String> path, int bottleneck, String bottleneckFrom, String bottleneckTo) {
            this.path = path;
            this.bottleneck = bottleneck;
            this.bottleneckFrom = bottleneckFrom;
            this.bottleneckTo = bottleneckTo;
        }
    }

    public static class MaxFlowResult {
        public final int maxFlow;
        public final List<PathInfo> augmentingPaths;

        public MaxFlowResult(int maxFlow, List<PathInfo> augmentingPaths) {
            this.maxFlow = maxFlow;
            this.augmentingPaths = augmentingPaths;
        }
    }

    public MaxFlowResult calculateMaxFlow(FlowNetwork<T> network, LogisticsNode<T> source, LogisticsNode<T> sink) {
        int maxFlow = 0;
        List<PathInfo> paths = new ArrayList<>();

        // Reset flow on all edges to 0
        for (Edge<T> edge : network.getAllEdges()) {
            edge.setFlow(0);
        }

        while (true) {
            Map<LogisticsNode<T>, Edge<T>> edgeToNode = bfs(network, source, sink);
            if (edgeToNode == null || !edgeToNode.containsKey(sink)) {
                break; // No more augmenting paths
            }

            // Find bottleneck capacity
            int bottleneck = Integer.MAX_VALUE;
            LogisticsNode<T> curr = sink;
            List<String> currentPath = new ArrayList<>();
            currentPath.add(curr.getId());

            Edge<T> bottleneckEdge = null;

            while (!curr.equals(source)) {
                Edge<T> edge = edgeToNode.get(curr);
                int resid = edge.getResidualCapacity();
                if (resid < bottleneck) {
                    bottleneck = resid;
                    bottleneckEdge = edge;
                }
                curr = edge.getFrom();
                currentPath.add(curr.getId());
            }

            Collections.reverse(currentPath);
            String bFrom = bottleneckEdge != null ? bottleneckEdge.getFrom().getId() : null;
            String bTo = bottleneckEdge != null ? bottleneckEdge.getTo().getId() : null;
            paths.add(new PathInfo(currentPath, bottleneck, bFrom, bTo));

            // Augment flow
            curr = sink;
            while (!curr.equals(source)) {
                Edge<T> edge = edgeToNode.get(curr);
                edge.addFlow(bottleneck);
                curr = edge.getFrom();
            }

            maxFlow += bottleneck;
        }

        return new MaxFlowResult(maxFlow, paths);
    }

    private Map<LogisticsNode<T>, Edge<T>> bfs(FlowNetwork<T> network, LogisticsNode<T> source, LogisticsNode<T> sink) {
        Queue<LogisticsNode<T>> queue = new LinkedList<>();
        queue.add(source);
        
        Map<LogisticsNode<T>, Edge<T>> edgeToNode = new HashMap<>();
        Set<LogisticsNode<T>> visited = new HashSet<>();
        visited.add(source);

        while (!queue.isEmpty()) {
            LogisticsNode<T> u = queue.poll();

            for (Edge<T> edge : network.getEdges(u)) {
                LogisticsNode<T> v = edge.getTo();
                if (!visited.contains(v) && edge.getResidualCapacity() > 0) {
                    visited.add(v);
                    edgeToNode.put(v, edge);
                    queue.add(v);
                    if (v.equals(sink)) {
                        return edgeToNode;
                    }
                }
            }
        }
        return null;
    }
}
