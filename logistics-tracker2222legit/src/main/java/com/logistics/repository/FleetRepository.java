package com.logistics.repository;

import com.logistics.model.Fleet;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface FleetRepository extends JpaRepository<Fleet, String> {

    List<Fleet> findByStatus(String status);

    List<Fleet> findAllByOrderByVehicleIdAsc();
}
