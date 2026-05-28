package com.logistics.config;

import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class DatabaseInitializer implements CommandLineRunner {

    private final JdbcTemplate jdbcTemplate;

    public DatabaseInitializer(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(String... args) throws Exception {
        System.out.println("Initializing Database PL/pgSQL Functions and Triggers...");

        // 1. Drop trigger if exists
        jdbcTemplate.execute("DROP TRIGGER IF EXISTS trg_fleet_audit ON fleet;");
        jdbcTemplate.execute("DROP FUNCTION IF EXISTS log_fleet_update();");
        jdbcTemplate.execute("DROP FUNCTION IF EXISTS replenish_low_stock(INT, INT);");
        jdbcTemplate.execute("DROP FUNCTION IF EXISTS process_shipment_transaction(VARCHAR, VARCHAR, INT, VARCHAR);");

        // 2. Create log_fleet_update function
        jdbcTemplate.execute(
            "CREATE OR REPLACE FUNCTION log_fleet_update()\n" +
            "RETURNS TRIGGER AS $$\n" +
            "BEGIN\n" +
            "    IF (OLD.current_load IS DISTINCT FROM NEW.current_load) OR (OLD.status IS DISTINCT FROM NEW.status) THEN\n" +
            "        INSERT INTO fleet_audit_log (vehicle_id, old_load, new_load, old_status, new_status)\n" +
            "        VALUES (NEW.vehicle_id, OLD.current_load, NEW.current_load, OLD.status, NEW.status);\n" +
            "    END IF;\n" +
            "    RETURN NEW;\n" +
            "END;\n" +
            "$$ LANGUAGE plpgsql;"
        );

        // 3. Create trg_fleet_audit trigger
        jdbcTemplate.execute(
            "CREATE TRIGGER trg_fleet_audit\n" +
            "AFTER UPDATE ON fleet\n" +
            "FOR EACH ROW\n" +
            "EXECUTE FUNCTION log_fleet_update();"
        );

        // 4. Create replenish_low_stock function (Cursor replenishment)
        jdbcTemplate.execute(
            "CREATE OR REPLACE FUNCTION replenish_low_stock(p_threshold INT, p_reorder_qty INT)\n" +
            "RETURNS INT AS $$\n" +
            "DECLARE\n" +
            "    v_replenished_count INT := 0;\n" +
            "    v_inv_id INT;\n" +
            "    v_sku VARCHAR;\n" +
            "    v_qty INT;\n" +
            "    v_wh VARCHAR;\n" +
            "    cur_low_stock CURSOR FOR \n" +
            "        SELECT id, sku, quantity, warehouse_id \n" +
            "        FROM inventory \n" +
            "        WHERE quantity < p_threshold;\n" +
            "BEGIN\n" +
            "    OPEN cur_low_stock;\n" +
            "    LOOP\n" +
            "        FETCH cur_low_stock INTO v_inv_id, v_sku, v_qty, v_wh;\n" +
            "        EXIT WHEN NOT FOUND;\n" +
            "        \n" +
            "        UPDATE inventory \n" +
            "        SET quantity = quantity + p_reorder_qty \n" +
            "        WHERE id = v_inv_id;\n" +
            "        \n" +
            "        v_replenished_count := v_replenished_count + 1;\n" +
            "    END LOOP;\n" +
            "    CLOSE cur_low_stock;\n" +
            "    \n" +
            "    RETURN v_replenished_count;\n" +
            "END;\n" +
            "$$ LANGUAGE plpgsql;"
        );

        // 5. Create process_shipment_transaction function (Canned Transaction)
        jdbcTemplate.execute(
            "CREATE OR REPLACE FUNCTION process_shipment_transaction(\n" +
            "    p_vehicle_id VARCHAR,\n" +
            "    p_sku VARCHAR,\n" +
            "    p_quantity INT,\n" +
            "    p_from_warehouse VARCHAR\n" +
            ")\n" +
            "RETURNS VARCHAR AS $$\n" +
            "DECLARE\n" +
            "    v_max_load INT;\n" +
            "    v_current_load INT;\n" +
            "    v_avail_qty INT;\n" +
            "    v_status VARCHAR;\n" +
            "BEGIN\n" +
            "    -- 1. Check vehicle eligibility\n" +
            "    SELECT max_load, current_load, status \n" +
            "    INTO v_max_load, v_current_load, v_status\n" +
            "    FROM fleet \n" +
            "    WHERE vehicle_id = p_vehicle_id;\n" +
            "    \n" +
            "    IF NOT FOUND THEN\n" +
            "        RETURN 'ERROR: Vehicle ' || p_vehicle_id || ' not found';\n" +
            "    END IF;\n" +
            "    \n" +
            "    IF v_status <> 'IDLE' THEN\n" +
            "        RETURN 'ERROR: Vehicle ' || p_vehicle_id || ' is not IDLE';\n" +
            "    END IF;\n" +
            "    \n" +
            "    -- 2. Check capacity limits\n" +
            "    IF p_quantity > v_max_load THEN\n" +
            "        RETURN 'ERROR: Quantity ' || p_quantity || ' exceeds vehicle max capacity ' || v_max_load;\n" +
            "    END IF;\n" +
            "    \n" +
            "    -- 3. Check inventory availability\n" +
            "    SELECT quantity \n" +
            "    INTO v_avail_qty\n" +
            "    FROM inventory \n" +
            "    WHERE sku = p_sku AND warehouse_id = p_from_warehouse;\n" +
            "    \n" +
            "    IF NOT FOUND OR v_avail_qty < p_quantity THEN\n" +
            "        RETURN 'ERROR: Insufficient stock for SKU ' || p_sku || ' at warehouse ' || p_from_warehouse || '. Available: ' || COALESCE(v_avail_qty, 0);\n" +
            "    END IF;\n" +
            "    \n" +
            "    -- 4. Deduct inventory\n" +
            "    UPDATE inventory \n" +
            "    SET quantity = quantity - p_quantity \n" +
            "    WHERE sku = p_sku AND warehouse_id = p_from_warehouse;\n" +
            "    \n" +
            "    -- 5. Update vehicle load and status\n" +
            "    UPDATE fleet \n" +
            "    SET current_load = p_quantity, status = 'IN_TRANSIT'\n" +
            "    WHERE vehicle_id = p_vehicle_id;\n" +
            "    \n" +
            "    RETURN 'SUCCESS';\n" +
            "EXCEPTION\n" +
            "    WHEN OTHERS THEN\n" +
            "        RETURN 'ERROR: ' || SQLERRM;\n" +
            "END;\n" +
            "$$ LANGUAGE plpgsql;"
        );

        System.out.println("PL/pgSQL Functions and Triggers Initialized Successfully!");
    }
}
