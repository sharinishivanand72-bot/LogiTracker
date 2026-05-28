package com.logistics.controller;

import com.logistics.model.Route;
import com.logistics.service.LogisticsService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/network")
public class NetworkController {

    private final LogisticsService logisticsService;

    public NetworkController(LogisticsService logisticsService) {
        this.logisticsService = logisticsService;
    }

    @GetMapping("/nodes")
    public Map<String, String> getNodeTypes() {
        return logisticsService.getNodeTypes();
    }

    @GetMapping("/edges")
    public List<Route> getEdges() {
        return logisticsService.getAllRoutes();
    }

    @PostMapping("/maxflow")
    public Map<String, Object> runMaxFlow(@RequestBody Map<String, Object> body) {
        String source = (String) body.get("source");
        String sink = (String) body.get("sink");
        double congestionFactor = body.containsKey("congestionFactor")
                ? ((Number) body.get("congestionFactor")).doubleValue()
                : 1.0;
        return logisticsService.runMaxFlow(source, sink, congestionFactor);
    }
}
