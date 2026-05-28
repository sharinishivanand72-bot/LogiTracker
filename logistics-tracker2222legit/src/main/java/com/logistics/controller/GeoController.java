package com.logistics.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;

/**
 * Server-side proxy for open-source geo APIs.
 * Avoids CORS issues and centralizes rate-limit handling.
 */
@RestController
@RequestMapping("/api/geo")
public class GeoController {

    @Value("${logitrack.osrm.base-url:https://router.project-osrm.org}")
    private String osrmBaseUrl;

    @Value("${logitrack.nominatim.base-url:https://nominatim.openstreetmap.org}")
    private String nominatimBaseUrl;

    private final RestTemplate restTemplate = new RestTemplate();

    /**
     * Get driving route between two points via OSRM.
     * Example: /api/geo/route?from=19.0760,72.8777&to=13.0827,80.2707
     */
    @GetMapping("/route")
    public ResponseEntity<String> getRoute(@RequestParam String from, @RequestParam String to) {
        try {
            // OSRM expects lon,lat format (opposite of standard lat,lon)
            String[] fromParts = from.split(",");
            String[] toParts = to.split(",");
            String fromCoord = fromParts[1].trim() + "," + fromParts[0].trim();
            String toCoord = toParts[1].trim() + "," + toParts[0].trim();

            String url = String.format(
                "%s/route/v1/driving/%s;%s?overview=full&geometries=geojson&steps=true",
                osrmBaseUrl, fromCoord, toCoord
            );

            String response = restTemplate.getForObject(url, String.class);
            return ResponseEntity.ok(response);
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body("{\"error\": \"" + e.getMessage() + "\"}");
        }
    }

    /**
     * Geocode a place name via Nominatim.
     * Example: /api/geo/geocode?q=Mumbai
     */
    @GetMapping("/geocode")
    public ResponseEntity<String> geocode(@RequestParam String q) {
        try {
            String url = String.format(
                "%s/search?q=%s&format=json&limit=1",
                nominatimBaseUrl, q
            );

            String response = restTemplate.getForObject(url, String.class);
            return ResponseEntity.ok(response);
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body("{\"error\": \"" + e.getMessage() + "\"}");
        }
    }
}
