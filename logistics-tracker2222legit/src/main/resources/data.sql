-- Seed Locations (Warehouses, Hubs, Retailers)
INSERT INTO locations (id, name, type) VALUES ('W1', 'Mumbai Warehouse', 'WAREHOUSE');
INSERT INTO locations (id, name, type) VALUES ('W2', 'Chennai Warehouse', 'WAREHOUSE');
INSERT INTO locations (id, name, type) VALUES ('Hub1', 'Hyderabad Distribution Hub', 'HUB');
INSERT INTO locations (id, name, type) VALUES ('Hub2', 'Ahmedabad Transit Hub', 'HUB');
INSERT INTO locations (id, name, type) VALUES ('R1', 'Delhi Retail Outlet', 'RETAILER');
INSERT INTO locations (id, name, type) VALUES ('R2', 'Jaipur Retail Outlet', 'RETAILER');

-- Seed Items (SKU, Name, Price)
INSERT INTO items (sku, name, price) VALUES ('ELEC-101', '4K Ultra HD Monitor', 29049.00);
INSERT INTO items (sku, name, price) VALUES ('FURN-202', 'Ergonomic Office Chair', 23157.00);
INSERT INTO items (sku, name, price) VALUES ('ELEC-102', 'Wireless Bluetooth Speaker', 7469.00);

-- Seed Inventory
INSERT INTO inventory (sku, quantity, warehouse_id) VALUES ('ELEC-101', 500, 'W1');
INSERT INTO inventory (sku, quantity, warehouse_id) VALUES ('FURN-202', 200, 'W1');
INSERT INTO inventory (sku, quantity, warehouse_id) VALUES ('ELEC-102', 300, 'W2');

-- Seed Routes (Topology)
INSERT INTO routes (start_node, end_node, distance, capacity, congestion_factor) VALUES ('W1', 'Hub1', 100.0, 500, 1.0);
INSERT INTO routes (start_node, end_node, distance, capacity, congestion_factor) VALUES ('W2', 'Hub1', 150.0, 400, 1.0);
INSERT INTO routes (start_node, end_node, distance, capacity, congestion_factor) VALUES ('Hub1', 'Hub2', 200.0, 800, 1.0);
INSERT INTO routes (start_node, end_node, distance, capacity, congestion_factor) VALUES ('Hub2', 'R1', 50.0, 300, 1.0);
INSERT INTO routes (start_node, end_node, distance, capacity, congestion_factor) VALUES ('Hub2', 'R2', 80.0, 600, 1.0);
INSERT INTO routes (start_node, end_node, distance, capacity, congestion_factor) VALUES ('W1', 'R1', 300.0, 200, 1.0);

-- Seed Fleet (Vehicles)
INSERT INTO fleet (vehicle_id, current_load, max_load, lat, lon, status, city) VALUES ('TRUCK-A', 50, 200, 19.0760, 72.8777, 'IN_TRANSIT', 'Mumbai');
INSERT INTO fleet (vehicle_id, current_load, max_load, lat, lon, status, city) VALUES ('TRUCK-B', 120, 200, 13.0827, 80.2707, 'IN_TRANSIT', 'Chennai');
INSERT INTO fleet (vehicle_id, current_load, max_load, lat, lon, status, city) VALUES ('TRUCK-C', 0, 200, 28.7041, 77.1025, 'IDLE', 'Delhi');
