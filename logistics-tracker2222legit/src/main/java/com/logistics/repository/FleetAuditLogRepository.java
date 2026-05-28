package com.logistics.repository;

import com.logistics.model.FleetAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface FleetAuditLogRepository extends JpaRepository<FleetAuditLog, Long> {

    @Query("SELECT f FROM FleetAuditLog f ORDER BY f.id DESC")
    List<FleetAuditLog> findLatestLogs();
}
