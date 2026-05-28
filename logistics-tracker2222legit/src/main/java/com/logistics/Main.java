package com.logistics;

/**
 * Legacy main class — replaced by {@link LogiTrackApplication} (Spring Boot).
 * 
 * This class previously initialized the database via raw JDBC and ran
 * the max-flow simulation from the command line. With Spring Boot,
 * all of this is now handled by:
 * 
 * - Spring SQL Init (schema.sql + data.sql run automatically)
 * - REST API: POST /api/network/maxflow
 * - WebSocket: /topic/fleet for real-time updates
 * 
 * To run the application:
 *   mvn spring-boot:run
 *   → Open http://localhost:8080
 */
public class Main {

    public static void main(String[] args) {
        System.out.println("=== LogiTrack ===");
        System.out.println("This class is deprecated. Use LogiTrackApplication (Spring Boot) instead.");
        System.out.println("Run: mvn spring-boot:run");
        System.out.println("Then open: http://localhost:8080");
        
        // Delegate to Spring Boot
        LogiTrackApplication.main(args);
    }
}
