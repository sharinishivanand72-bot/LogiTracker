package com.logistics.service;

import com.logistics.algo.EdmondsKarp;
import com.logistics.graph.FlowNetwork;
import com.logistics.model.Cargo;
import com.logistics.model.DryGoods;
import com.logistics.model.Edge;
import com.logistics.model.Fleet;
import com.logistics.model.Inventory;
import com.logistics.model.LogisticsNode;
import com.logistics.model.LogisticsNode.NodeType;
import com.logistics.model.Route;
import com.logistics.repository.FleetRepository;
import com.logistics.repository.InventoryRepository;
import com.logistics.repository.RouteRepository;

import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

@Service
public class LogisticsService {

    private final FleetRepository fleetRepository;
    private final InventoryRepository inventoryRepository;
    private final RouteRepository routeRepository;

    public LogisticsService(FleetRepository fleetRepository,
                            InventoryRepository inventoryRepository,
                            RouteRepository routeRepository) {
        this.fleetRepository = fleetRepository;
        this.inventoryRepository = inventoryRepository;
        this.routeRepository = routeRepository;
    }

    // ===== Fleet Operations =====

    public List<Fleet> getAllFleet() {
        return fleetRepository.findAllByOrderByVehicleIdAsc();
    }

    public Optional<Fleet> getFleetById(String vehicleId) {
        return fleetRepository.findById(vehicleId);
    }

    public List<Fleet> getInTransitShipments() {
        return fleetRepository.findByStatus("IN_TRANSIT");
    }

    public List<Fleet> getInTransitShipments(List<Fleet> fleetList) {
        return fleetList.stream()
                .filter(f -> "IN_TRANSIT".equals(f.getStatus()))
                .collect(Collectors.toList());
    }

    public Fleet updateFleetLoad(String vehicleId, int newLoad) {
        Fleet fleet = fleetRepository.findById(vehicleId)
                .orElseThrow(() -> new RuntimeException("Vehicle not found: " + vehicleId));
        newLoad = Math.max(0, Math.min(newLoad, fleet.getMaxLoad()));
        fleet.setCurrentLoad(newLoad);
        fleet.setStatus(newLoad > 0 ? "IN_TRANSIT" : "IDLE");
        return fleetRepository.save(fleet);
    }

    public Fleet updateFleetPosition(String vehicleId, double lat, double lon) {
        Fleet fleet = fleetRepository.findById(vehicleId)
                .orElseThrow(() -> new RuntimeException("Vehicle not found: " + vehicleId));
        fleet.setLat(lat);
        fleet.setLon(lon);
        return fleetRepository.save(fleet);
    }

    public Fleet saveFleet(Fleet fleet) {
        return fleetRepository.save(fleet);
    }

    // ===== Inventory Operations =====

    public List<Inventory> getAllInventory() {
        return inventoryRepository.findAll();
    }

    public Map<String, Integer> aggregateInventory() {
        return inventoryRepository.findAll().stream()
                .collect(Collectors.groupingBy(
                    Inventory::getWarehouseId,
                    Collectors.summingInt(Inventory::getQuantity)
                ));
    }

    public Map<String, Integer> aggregateInventory(List<Inventory> inventoryList) {
        return inventoryList.stream()
                .collect(Collectors.groupingBy(
                    Inventory::getWarehouseId,
                    Collectors.summingInt(Inventory::getQuantity)
                ));
    }

    public Inventory updateInventoryQuantity(Long id, int quantity) {
        Inventory inv = inventoryRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Inventory not found: " + id));
        inv.setQuantity(quantity);
        return inventoryRepository.save(inv);
    }

    // ===== Route / Network Operations =====

    public List<Route> getAllRoutes() {
        return routeRepository.findAll();
    }

    public <T extends Cargo> FlowNetwork<T> buildNetworkFromRoutes() {
        FlowNetwork<T> network = new FlowNetwork<>();
        Map<String, LogisticsNode<T>> nodeMap = new HashMap<>();

        for (Route route : routeRepository.findAll()) {
            String startId = route.getStartNode();
            String endId = route.getEndNode();

            LogisticsNode<T> startNode = nodeMap.computeIfAbsent(startId,
                    id -> new LogisticsNode<>(id, determineNodeType(id)));
            LogisticsNode<T> endNode = nodeMap.computeIfAbsent(endId,
                    id -> new LogisticsNode<>(id, determineNodeType(id)));

            network.addEdge(startNode, endNode, route.getCapacity(), route.getCongestionFactor());
        }
        return network;
    }

    public Map<String, Object> runMaxFlow(String sourceId, String sinkId, double congestionFactor) {
        // Build network with congestion
        FlowNetwork<DryGoods> network = new FlowNetwork<>();
        Map<String, LogisticsNode<DryGoods>> nodeMap = new HashMap<>();

        for (Route route : routeRepository.findAll()) {
            LogisticsNode<DryGoods> startNode = nodeMap.computeIfAbsent(route.getStartNode(),
                    id -> new LogisticsNode<>(id, determineNodeType(id)));
            LogisticsNode<DryGoods> endNode = nodeMap.computeIfAbsent(route.getEndNode(),
                    id -> new LogisticsNode<>(id, determineNodeType(id)));
            network.addEdge(startNode, endNode, route.getCapacity(),
                    route.getCongestionFactor() * congestionFactor);
        }

        LogisticsNode<DryGoods> source = nodeMap.get(sourceId);
        LogisticsNode<DryGoods> sink = nodeMap.get(sinkId);

        if (source == null || sink == null) {
            throw new RuntimeException("Invalid source or sink node");
        }

        int totalTruckLoad = fleetRepository.findAll().stream()
                .mapToInt(Fleet::getCurrentLoad).sum();

        EdmondsKarp<DryGoods> ek = new EdmondsKarp<>();
        EdmondsKarp.MaxFlowResult result = ek.calculateMaxFlow(network, source, sink);

        int effectiveMaxFlow = Math.min(result.maxFlow, totalTruckLoad);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("maxFlow", effectiveMaxFlow);
        response.put("rawMaxFlow", result.maxFlow);
        response.put("totalTruckLoad", totalTruckLoad);
        response.put("congestionFactor", congestionFactor);
        response.put("augmentingPaths", result.augmentingPaths);
        return response;
    }

    public Map<String, String> getNodeTypes() {
        Set<String> nodeIds = new HashSet<>();
        for (Route route : routeRepository.findAll()) {
            nodeIds.add(route.getStartNode());
            nodeIds.add(route.getEndNode());
        }

        Map<String, String> types = new LinkedHashMap<>();
        for (String id : nodeIds) {
            types.put(id, determineNodeType(id).name());
        }
        return types;
    }

    public <T extends Cargo> int getTotalResidualCapacity(FlowNetwork<T> network) {
        return network.getAllEdges().stream()
                .filter(e -> e.getCapacity() > 0)
                .mapToInt(Edge::getResidualCapacity)
                .sum();
    }

    private NodeType determineNodeType(String id) {
        if (id.startsWith("W")) return NodeType.WAREHOUSE;
        if (id.startsWith("R")) return NodeType.RETAILER;
        return NodeType.HUB;
    }
}
