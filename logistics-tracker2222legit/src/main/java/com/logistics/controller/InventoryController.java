package com.logistics.controller;

import com.logistics.model.Inventory;
import com.logistics.service.LogisticsService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/inventory")
public class InventoryController {

    private final LogisticsService logisticsService;

    public InventoryController(LogisticsService logisticsService) {
        this.logisticsService = logisticsService;
    }

    @GetMapping
    public List<Inventory> getAllInventory() {
        return logisticsService.getAllInventory();
    }

    @GetMapping("/aggregate")
    public Map<String, Integer> getAggregatedInventory() {
        return logisticsService.aggregateInventory();
    }

    @PutMapping("/{id}")
    public ResponseEntity<Inventory> updateQuantity(@PathVariable Long id,
                                                     @RequestBody Map<String, Integer> body) {
        int quantity = body.getOrDefault("quantity", 0);
        Inventory updated = logisticsService.updateInventoryQuantity(id, quantity);
        return ResponseEntity.ok(updated);
    }
}
