package com.logistics.controller;

import com.logistics.model.*;
import com.logistics.repository.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/db")
public class DatabaseController {

    private final ItemRepository itemRepository;
    private final LocationRepository locationRepository;
    private final FleetAuditLogRepository fleetAuditLogRepository;
    private final InventoryRepository inventoryRepository;
    private final RouteRepository routeRepository;

    @PersistenceContext
    private EntityManager entityManager;

    public DatabaseController(ItemRepository itemRepository,
                              LocationRepository locationRepository,
                              FleetAuditLogRepository fleetAuditLogRepository,
                              InventoryRepository inventoryRepository,
                              RouteRepository routeRepository) {
        this.itemRepository = itemRepository;
        this.locationRepository = locationRepository;
        this.fleetAuditLogRepository = fleetAuditLogRepository;
        this.inventoryRepository = inventoryRepository;
        this.routeRepository = routeRepository;
    }

    // ===== Items Master CRUD =====
    @GetMapping("/items")
    public List<Item> getAllItems() {
        return itemRepository.findAll();
    }

    @PostMapping("/items")
    public Item createItem(@RequestBody Item item) {
        return itemRepository.save(item);
    }

    @DeleteMapping("/items/{sku}")
    public void deleteItem(@PathVariable String sku) {
        itemRepository.deleteById(sku);
    }

    // ===== Locations Master List =====
    @GetMapping("/locations")
    public List<Location> getAllLocations() {
        return locationRepository.findAll();
    }

    // ===== Trigger Audit Logs =====
    @GetMapping("/audit-logs")
    public List<FleetAuditLog> getAuditLogs() {
        return fleetAuditLogRepository.findLatestLogs();
    }

    // ===== Inventory CRUD =====
    @PostMapping("/inventory")
    public Inventory addInventory(@RequestBody Inventory inventory) {
        return inventoryRepository.save(inventory);
    }

    @DeleteMapping("/inventory/{id}")
    public void deleteInventory(@PathVariable Long id) {
        inventoryRepository.deleteById(id);
    }

    // ===== Routes CRUD =====
    @PostMapping("/routes")
    public Route addRoute(@RequestBody Route route) {
        return routeRepository.save(route);
    }

    @DeleteMapping("/routes/{id}")
    public void deleteRoute(@PathVariable Long id) {
        routeRepository.deleteById(id);
    }

    // ===== Stored Procedure Callers =====

    @PostMapping("/replenish")
    @Transactional
    public Map<String, Object> runReplenishProcedure(@RequestBody Map<String, Object> body) {
        int threshold = ((Number) body.get("threshold")).intValue();
        int reorderQty = ((Number) body.get("reorderQty")).intValue();

        int result = ((Number) entityManager.createNativeQuery(
                "SELECT replenish_low_stock(:threshold, :reorderQty)")
                .setParameter("threshold", threshold)
                .setParameter("reorderQty", reorderQty)
                .getSingleResult()).intValue();

        Map<String, Object> response = new HashMap<>();
        response.put("replenishedCount", result);
        response.put("message", "Successfully executed replenish_low_stock procedure. Replenished " + result + " rows.");
        return response;
    }

    @PostMapping("/shipment")
    @Transactional
    public Map<String, Object> runShipmentTransaction(@RequestBody Map<String, Object> body) {
        String vehicleId = (String) body.get("vehicleId");
        String sku = (String) body.get("sku");
        int quantity = ((Number) body.get("quantity")).intValue();
        String warehouseId = (String) body.get("warehouseId");

        Map<String, Object> response = new HashMap<>();
        try {
            String result = (String) entityManager.createNativeQuery(
                    "SELECT process_shipment_transaction(:vehicleId, :sku, :quantity, :warehouseId)")
                    .setParameter("vehicleId", vehicleId)
                    .setParameter("sku", sku)
                    .setParameter("quantity", quantity)
                    .setParameter("warehouseId", warehouseId)
                    .getSingleResult();

            if (result != null && result.startsWith("ERROR: ")) {
                response.put("success", false);
                response.put("message", result.substring(7));
            } else {
                response.put("success", true);
                response.put("result", result);
                response.put("message", "Canned transaction completed successfully: " + result);
            }
        } catch (Exception e) {
            Throwable t = e;
            while (t.getCause() != null) {
                t = t.getCause();
            }
            response.put("success", false);
            response.put("message", t.getMessage());
        }
        return response;
    }
}
