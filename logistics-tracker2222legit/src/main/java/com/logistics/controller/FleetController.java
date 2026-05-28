package com.logistics.controller;

import com.logistics.model.Fleet;
import com.logistics.service.LogisticsService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/fleet")
public class FleetController {

    private final LogisticsService logisticsService;

    public FleetController(LogisticsService logisticsService) {
        this.logisticsService = logisticsService;
    }

    @GetMapping
    public List<Fleet> getAllFleet() {
        return logisticsService.getAllFleet();
    }

    @GetMapping("/{id}")
    public ResponseEntity<Fleet> getFleetById(@PathVariable String id) {
        return logisticsService.getFleetById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @PutMapping("/{id}/load")
    public ResponseEntity<Fleet> updateLoad(@PathVariable String id,
                                            @RequestBody Map<String, Integer> body) {
        int newLoad = body.getOrDefault("load", 0);
        Fleet updated = logisticsService.updateFleetLoad(id, newLoad);
        return ResponseEntity.ok(updated);
    }

    @PutMapping("/{id}/position")
    public ResponseEntity<Fleet> updatePosition(@PathVariable String id,
                                                 @RequestBody Map<String, Double> body) {
        double lat = body.getOrDefault("lat", 0.0);
        double lon = body.getOrDefault("lon", 0.0);
        Fleet updated = logisticsService.updateFleetPosition(id, lat, lon);
        return ResponseEntity.ok(updated);
    }
}
