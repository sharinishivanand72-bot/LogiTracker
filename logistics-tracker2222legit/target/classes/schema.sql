-- Cleanup existing tables in correct order
DROP TABLE IF EXISTS fleet_audit_log;
DROP TABLE IF EXISTS inventory;
DROP TABLE IF EXISTS routes;
DROP TABLE IF EXISTS fleet;
DROP TABLE IF EXISTS items;
DROP TABLE IF EXISTS logistics_edges CASCADE;
DROP TABLE IF EXISTS locations CASCADE;

-- 1. locations table (3NF Master table for nodes)
CREATE TABLE locations (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('WAREHOUSE', 'HUB', 'RETAILER'))
);

-- 2. items table (3NF Master table for SKUs)
CREATE TABLE items (
    sku VARCHAR(100) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    price DECIMAL(10, 2) NOT NULL CHECK (price >= 0)
);

-- 3. inventory table (3NF Transaction table linking items and locations)
CREATE TABLE inventory (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(100) NOT NULL REFERENCES items(sku) ON DELETE CASCADE,
    quantity INT NOT NULL CHECK (quantity >= 0),
    warehouse_id VARCHAR(50) NOT NULL REFERENCES locations(id) ON DELETE CASCADE
);

-- 4. routes table (enforcing referential integrity between nodes)
CREATE TABLE routes (
    id SERIAL PRIMARY KEY,
    start_node VARCHAR(50) NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    end_node VARCHAR(50) NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    distance DOUBLE PRECISION NOT NULL CHECK (distance >= 0),
    capacity INT NOT NULL CHECK (capacity >= 0),
    congestion_factor DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (congestion_factor >= 0.0 AND congestion_factor <= 1.0)
);

-- 5. fleet table
CREATE TABLE fleet (
    vehicle_id VARCHAR(50) PRIMARY KEY,
    current_load INT NOT NULL CHECK (current_load >= 0),
    max_load INT NOT NULL DEFAULT 200 CHECK (max_load >= current_load),
    lat DOUBLE PRECISION NOT NULL,
    lon DOUBLE PRECISION NOT NULL,
    status VARCHAR(50) NOT NULL CHECK (status IN ('IDLE', 'IN_TRANSIT')),
    city VARCHAR(100) NOT NULL DEFAULT ''
);

-- 6. fleet_audit_log (populated via trigger)
CREATE TABLE fleet_audit_log (
    id SERIAL PRIMARY KEY,
    vehicle_id VARCHAR(50) NOT NULL,
    old_load INT,
    new_load INT,
    old_status VARCHAR(50),
    new_status VARCHAR(50),
    changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexing for fast search optimizations
CREATE INDEX idx_inventory_sku ON inventory(sku);
CREATE INDEX idx_inventory_warehouse ON inventory(warehouse_id);
CREATE INDEX idx_routes_start_end ON routes(start_node, end_node);
