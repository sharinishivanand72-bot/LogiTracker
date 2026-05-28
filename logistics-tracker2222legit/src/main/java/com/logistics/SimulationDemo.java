package com.logistics;

/**
 * Legacy simulation demo — replaced by Spring Boot REST API.
 * 
 * The max-flow simulation is now available via:
 *   POST /api/network/maxflow
 *   Body: { "source": "W1", "sink": "R1", "congestionFactor": 0.5 }
 * 
 * And interactively in the dashboard at http://localhost:8080
 * under the "Max-Flow Simulation" tab.
 */
public class SimulationDemo {

    public static void main(String[] args) {
        System.out.println("=== LogiTrack Simulation ===");
        System.out.println("This standalone demo has been integrated into Spring Boot.");
        System.out.println("Run: mvn spring-boot:run");
        System.out.println("Then open: http://localhost:8080 → Max-Flow Simulation tab");
        System.out.println();
        System.out.println("Or use the REST API directly:");
        System.out.println("  POST http://localhost:8080/api/network/maxflow");
        System.out.println("  Body: {\"source\":\"W1\", \"sink\":\"R1\", \"congestionFactor\":1.0}");
        
        // Delegate to Spring Boot
        LogiTrackApplication.main(args);
    }
}
