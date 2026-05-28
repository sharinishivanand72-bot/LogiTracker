package com.logistics.service;

import com.logistics.model.Fleet;
import com.logistics.repository.FleetRepository;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Random;

/**
 * Simulates realistic fleet GPS movement along Indian routes.
 * Pushes updated positions to all WebSocket clients every 3 seconds.
 */
@Service
public class FleetSimulationService {

    private final FleetRepository fleetRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final Random random = new Random();

    // Waypoints for realistic Indian highway corridors
    private static final double[][] MUMBAI_TO_CHENNAI = {
        {19.0760, 72.8777},  // Mumbai
        {18.5204, 73.8567},  // Pune
        {17.3850, 78.4867},  // Hyderabad
        {15.3173, 75.7139},  // Hubli
        {13.0827, 80.2707},  // Chennai
    };

    private static final double[][] CHENNAI_TO_DELHI = {
        {13.0827, 80.2707},  // Chennai
        {17.3850, 78.4867},  // Hyderabad
        {21.1702, 72.8311},  // Surat
        {23.0225, 72.5714},  // Ahmedabad
        {26.9124, 75.7873},  // Jaipur
        {28.7041, 77.1025},  // Delhi
    };

    private static final double[][] DELHI_TO_MUMBAI = {
        {28.7041, 77.1025},  // Delhi
        {26.8467, 80.9462},  // Lucknow
        {23.2599, 77.4126},  // Bhopal
        {21.1458, 79.0882},  // Nagpur
        {19.0760, 72.8777},  // Mumbai
    };

    // Track simulation state per vehicle
    private int truckASegment = 0;
    private double truckAProgress = 0.0;

    private int truckBSegment = 0;
    private double truckBProgress = 0.0;

    private int truckCSegment = 0;
    private double truckCProgress = 0.0;

    public FleetSimulationService(FleetRepository fleetRepository,
                                   SimpMessagingTemplate messagingTemplate) {
        this.fleetRepository = fleetRepository;
        this.messagingTemplate = messagingTemplate;
    }

    @Scheduled(fixedRate = 3000)
    public void simulateFleetMovement() {
        List<Fleet> fleets = fleetRepository.findAllByOrderByVehicleIdAsc();

        for (Fleet fleet : fleets) {
            if ("IDLE".equals(fleet.getStatus())) {
                continue; // Don't move idle trucks
            }

            switch (fleet.getVehicleId()) {
                case "TRUCK-A" -> {
                    double[] pos = interpolateRoute(MUMBAI_TO_CHENNAI, truckASegment, truckAProgress);
                    fleet.setLat(pos[0]);
                    fleet.setLon(pos[1]);
                    fleet.setCity(getNearestCity(MUMBAI_TO_CHENNAI, truckASegment));

                    truckAProgress += 0.02 + random.nextDouble() * 0.03;
                    if (truckAProgress >= 1.0) {
                        truckAProgress = 0.0;
                        truckASegment++;
                        if (truckASegment >= MUMBAI_TO_CHENNAI.length - 1) {
                            truckASegment = 0;
                        }
                    }
                }
                case "TRUCK-B" -> {
                    double[] pos = interpolateRoute(CHENNAI_TO_DELHI, truckBSegment, truckBProgress);
                    fleet.setLat(pos[0]);
                    fleet.setLon(pos[1]);
                    fleet.setCity(getNearestCity(CHENNAI_TO_DELHI, truckBSegment));

                    truckBProgress += 0.02 + random.nextDouble() * 0.03;
                    if (truckBProgress >= 1.0) {
                        truckBProgress = 0.0;
                        truckBSegment++;
                        if (truckBSegment >= CHENNAI_TO_DELHI.length - 1) {
                            truckBSegment = 0;
                        }
                    }
                }
                case "TRUCK-C" -> {
                    // TRUCK-C starts IDLE, but if status changes it uses Delhi→Mumbai route
                    double[] pos = interpolateRoute(DELHI_TO_MUMBAI, truckCSegment, truckCProgress);
                    fleet.setLat(pos[0]);
                    fleet.setLon(pos[1]);
                    fleet.setCity(getNearestCity(DELHI_TO_MUMBAI, truckCSegment));

                    truckCProgress += 0.02 + random.nextDouble() * 0.03;
                    if (truckCProgress >= 1.0) {
                        truckCProgress = 0.0;
                        truckCSegment++;
                        if (truckCSegment >= DELHI_TO_MUMBAI.length - 1) {
                            truckCSegment = 0;
                        }
                    }
                }
            }

            fleetRepository.save(fleet);
        }

        // Broadcast updated fleet positions to all WebSocket subscribers
        List<Fleet> updatedFleets = fleetRepository.findAllByOrderByVehicleIdAsc();
        messagingTemplate.convertAndSend("/topic/fleet", updatedFleets);
    }

    private double[] interpolateRoute(double[][] waypoints, int segment, double progress) {
        if (segment >= waypoints.length - 1) {
            return waypoints[waypoints.length - 1];
        }

        double lat1 = waypoints[segment][0];
        double lon1 = waypoints[segment][1];
        double lat2 = waypoints[segment + 1][0];
        double lon2 = waypoints[segment + 1][1];

        // Add slight jitter to simulate realistic GPS movement
        double jitter = (random.nextDouble() - 0.5) * 0.005;

        double lat = lat1 + (lat2 - lat1) * progress + jitter;
        double lon = lon1 + (lon2 - lon1) * progress + jitter;

        return new double[]{lat, lon};
    }

    private static final String[][] CITY_NAMES = {
        {"Mumbai", "Pune", "Hyderabad", "Hubli", "Chennai"},
        {"Chennai", "Hyderabad", "Surat", "Ahmedabad", "Jaipur", "Delhi"},
        {"Delhi", "Lucknow", "Bhopal", "Nagpur", "Mumbai"},
    };

    private String getNearestCity(double[][] route, int segment) {
        String[][] citySet;
        if (route == MUMBAI_TO_CHENNAI) citySet = new String[][]{CITY_NAMES[0]};
        else if (route == CHENNAI_TO_DELHI) citySet = new String[][]{CITY_NAMES[1]};
        else citySet = new String[][]{CITY_NAMES[2]};

        if (segment < citySet[0].length) {
            return citySet[0][segment];
        }
        return citySet[0][citySet[0].length - 1];
    }
}
