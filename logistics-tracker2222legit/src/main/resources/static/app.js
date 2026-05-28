// ============================================================
// LogiTrack Dashboard — app.js
// Spring Boot API integration, Leaflet live map, WebSocket
// ============================================================

// ---- STATE ----

let fleetData = [];
let inventoryData = [];
let networkEdges = [];
let nodeTypes = {};
let warehouseCapacities = { W1: 1000, W2: 1000 };

// Extended inventory metadata (client-side enrichment)
const inventoryMeta = {
  'ELEC-101': {
    type: 'elec', category: 'Electronics', cargoType: 'DryGoods',
    name: '4K Ultra HD Monitor', weight: 8.5, isFragile: true,
    description: 'High-resolution display panel for enterprise workstations.',
    dimensions: '24" × 14" × 3"', unitPrice: 29049,
    minStock: 100, supplier: 'TechVision Corp.',
  },
  'FURN-202': {
    type: 'furn', category: 'Furniture', cargoType: 'DryGoods',
    name: 'Ergonomic Office Chair', weight: 18.2, requiresAssembly: true,
    description: 'Adjustable lumbar support chair with mesh backrest.',
    dimensions: '28" × 26" × 52"', unitPrice: 23157,
    minStock: 50, supplier: 'ErgoDesign Ltd.',
  },
  'ELEC-102': {
    type: 'elec', category: 'Electronics', cargoType: 'DryGoods',
    name: 'Wireless Bluetooth Speaker', weight: 1.2, isFragile: false,
    description: 'Portable waterproof speaker with 20-hour battery life.',
    dimensions: '7" × 3" × 3"', unitPrice: 7469,
    minStock: 75, supplier: 'SoundWave Inc.',
  },
};

// ---- API HELPERS ----

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

async function putJSON(url, body) {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

async function postJSON(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

// ---- LOAD DATA FROM SPRING BOOT API ----

async function loadAllData() {
  try {
    const [fleet, inventory, edges, nodes] = await Promise.all([
      fetchJSON('/api/fleet'),
      fetchJSON('/api/inventory'),
      fetchJSON('/api/network/edges'),
      fetchJSON('/api/network/nodes'),
    ]);

    fleetData = fleet;
    inventoryData = inventory;

    // Convert route entities to the format the existing renderer expects
    networkEdges = edges.map(e => [e.startNode, e.endNode, e.capacity, e.congestionFactor]);
    nodeTypes = nodes;

    console.log('✅ Data loaded from Spring Boot API');
  } catch (err) {
    console.warn('⚠️ API unavailable, using fallback data:', err.message);
    loadFallbackData();
  }
}

function loadFallbackData() {
  fleetData = [
    { vehicleId: 'TRUCK-A', currentLoad: 50, maxLoad: 200, lat: 19.0760, lon: 72.8777, status: 'IN_TRANSIT', city: 'Mumbai' },
    { vehicleId: 'TRUCK-B', currentLoad: 120, maxLoad: 200, lat: 13.0827, lon: 80.2707, status: 'IN_TRANSIT', city: 'Chennai' },
    { vehicleId: 'TRUCK-C', currentLoad: 0, maxLoad: 200, lat: 28.7041, lon: 77.1025, status: 'IDLE', city: 'Delhi' },
  ];

  inventoryData = [
    { id: 1, sku: 'ELEC-101', quantity: 500, warehouseId: 'W1' },
    { id: 2, sku: 'FURN-202', quantity: 200, warehouseId: 'W1' },
    { id: 3, sku: 'ELEC-102', quantity: 300, warehouseId: 'W2' },
  ];

  networkEdges = [
    ['W1', 'Hub1', 500, 1.0],
    ['W2', 'Hub1', 400, 1.0],
    ['Hub1', 'Hub2', 800, 1.0],
    ['Hub2', 'R1', 300, 1.0],
    ['Hub2', 'R2', 600, 1.0],
    ['W1', 'R1', 200, 1.0],
  ];

  nodeTypes = {
    W1: 'WAREHOUSE', W2: 'WAREHOUSE',
    Hub1: 'HUB', Hub2: 'HUB',
    R1: 'RETAILER', R2: 'RETAILER',
  };
}

// ---- WEBSOCKET (STOMP over SockJS) ----

let stompClient = null;

function connectWebSocket() {
  const dot = document.getElementById('wsStatusDot');
  const text = document.getElementById('wsStatusText');

  try {
    const socket = new SockJS('/ws');
    stompClient = Stomp.over(socket);
    stompClient.debug = null; // Suppress STOMP debug logs

    stompClient.connect({}, () => {
      // Connected
      dot.style.background = 'var(--status-active)';
      dot.style.animation = 'pulse-dot 2s infinite';
      text.textContent = 'Live • Connected';

      stompClient.subscribe('/topic/fleet', (message) => {
        const updatedFleet = JSON.parse(message.body);
        fleetData = updatedFleet;

        // Update map markers
        updateMapMarkers();

        // Update fleet cards if visible
        if (document.getElementById('section-fleet').classList.contains('active')) {
          renderFleet();
        }

        // Update overview if visible
        if (document.getElementById('section-overview').classList.contains('active')) {
          renderStats();
          renderOverviewCards();
        }
      });
    }, (error) => {
      console.warn('WebSocket error:', error);
      dot.style.background = 'var(--status-danger)';
      dot.style.animation = 'none';
      text.textContent = 'Disconnected';

      // Retry after 5 seconds
      setTimeout(connectWebSocket, 5000);
    });
  } catch (e) {
    console.warn('WebSocket not available:', e.message);
    dot.style.background = 'var(--status-warning)';
    dot.style.animation = 'none';
    text.textContent = 'Standalone Mode';
  }
}

// ---- FLOW NETWORK (JS port, kept for client-side fallback) ----

class EdgeJS {
  constructor(from, to, capacity, congestionFactor) {
    this.from = from;
    this.to = to;
    this.capacity = capacity;
    this.flow = 0;
    this.congestionFactor = congestionFactor;
    this.reverseEdge = null;
  }
  getEffectiveCapacity() { return Math.floor(this.capacity * this.congestionFactor); }
  getResidualCapacity() { return this.getEffectiveCapacity() - this.flow; }
  addFlow(amount) { this.flow += amount; this.reverseEdge.flow -= amount; }
}

class FlowNetworkJS {
  constructor() { this.adjacencyList = new Map(); }
  addNode(nodeId) { if (!this.adjacencyList.has(nodeId)) this.adjacencyList.set(nodeId, []); }
  addEdge(from, to, capacity, congestion) {
    this.addNode(from); this.addNode(to);
    const forward = new EdgeJS(from, to, capacity, congestion);
    const backward = new EdgeJS(to, from, 0, 1.0);
    forward.reverseEdge = backward; backward.reverseEdge = forward;
    this.adjacencyList.get(from).push(forward);
    this.adjacencyList.get(to).push(backward);
  }
  getEdges(nodeId) { return this.adjacencyList.get(nodeId) || []; }
  getNodes() { return [...this.adjacencyList.keys()]; }
  getAllForwardEdges() {
    const edges = [];
    for (const list of this.adjacencyList.values())
      for (const e of list) if (e.capacity > 0) edges.push(e);
    return edges;
  }
}

function edmondsKarpJS(network, source, sink) {
  for (const nodeId of network.getNodes())
    for (const edge of network.getEdges(nodeId)) edge.flow = 0;

  let maxFlow = 0;
  const augmentingPaths = [];

  while (true) {
    const queue = [source];
    const edgeToNode = new Map();
    const visited = new Set([source]);
    let found = false;

    while (queue.length > 0) {
      const u = queue.shift();
      for (const edge of network.getEdges(u)) {
        const v = edge.to;
        if (!visited.has(v) && edge.getResidualCapacity() > 0) {
          visited.add(v); edgeToNode.set(v, edge); queue.push(v);
          if (v === sink) { found = true; break; }
        }
      }
      if (found) break;
    }
    if (!found) break;

    let bottleneck = Infinity;
    let curr = sink;
    const path = [curr];
    let bottleneckEdge = null;
    while (curr !== source) {
      const edge = edgeToNode.get(curr);
      const resid = edge.getResidualCapacity();
      if (resid < bottleneck) {
        bottleneck = resid;
        bottleneckEdge = edge;
      }
      curr = edge.from; path.push(curr);
    }
    path.reverse();
    augmentingPaths.push({
      path: path,
      bottleneck: bottleneck,
      bottleneckFrom: bottleneckEdge ? bottleneckEdge.from : null,
      bottleneckTo: bottleneckEdge ? bottleneckEdge.to : null
    });

    curr = sink;
    while (curr !== source) {
      const edge = edgeToNode.get(curr);
      edge.addFlow(bottleneck); curr = edge.from;
    }
    maxFlow += bottleneck;
  }

  return { maxFlow, augmentingPaths };
}

function buildNetworkJS(congestionFactor) {
  const net = new FlowNetworkJS();
  for (const [from, to, cap, cong] of networkEdges) {
    net.addEdge(from, to, cap, cong * congestionFactor);
  }
  return net;
}

// ---- UI INITIALIZATION ----

document.addEventListener('DOMContentLoaded', async () => {
  await loadAllData();
  initNavigation();
  renderStats();
  renderFleet();
  renderInventory();
  renderOverviewCards();
  renderNetworkCanvas();
  initSimulation();
  initNetworkControls();
  connectWebSocket();
  // Fetch initial DBMS data in background
  loadDbmsData();
});

// --- Navigation ---
function initNavigation() {
  const navItems = document.querySelectorAll('.nav-item');
  const sections = document.querySelectorAll('.section');
  const menuToggle = document.getElementById('menuToggle');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('overlay');

  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const target = item.dataset.section;

      navItems.forEach(n => n.classList.remove('active'));
      item.classList.add('active');

      sections.forEach(s => {
        s.classList.remove('active');
        if (s.id === `section-${target}`) {
          s.classList.add('active');
          if (target === 'overview') {
            renderStats();
            renderOverviewCards();
          }
          if (target === 'fleet') {
            renderFleet();
          }
          if (target === 'inventory') {
            renderInventory();
          }
          if (target === 'network') {
            setTimeout(() => {
              updateNetworkFlowSim();
              renderNetworkCanvas();
            }, 50);
          }
          if (target === 'livemap') setTimeout(() => initLiveMap(), 100);
          if (target === 'dbms') setTimeout(() => loadDbmsData(), 50);
        }
      });

      sidebar.classList.remove('open');
      overlay.classList.remove('visible');
    });
  });

  if (menuToggle) {
    menuToggle.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      overlay.classList.toggle('visible');
    });
  }

  if (overlay) {
    overlay.addEventListener('click', () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('visible');
    });
  }
}

// --- Stats Row ---
function renderStats() {
  const totalInventory = inventoryData.reduce((s, i) => s + i.quantity, 0);
  const inTransit = fleetData.filter(f => f.status === 'IN_TRANSIT').length;
  const totalLoad = fleetData.reduce((s, f) => s + f.currentLoad, 0);
  const nodeCount = Object.keys(nodeTypes).length;

  const invEl = document.getElementById('stat-total-inventory');
  const vehEl = document.getElementById('stat-active-vehicles');
  const loadEl = document.getElementById('stat-total-load');
  const nodeEl = document.getElementById('stat-network-nodes');

  if (invEl && vehEl && loadEl && nodeEl) {
    invEl.textContent = totalInventory.toLocaleString();
    vehEl.textContent = `${inTransit}/${fleetData.length}`;
    loadEl.textContent = `${totalLoad} units`;
    nodeEl.textContent = nodeCount;
    return;
  }

  const statsHTML = [
    { id: 'stat-total-inventory', icon: '📦', value: totalInventory.toLocaleString(), label: 'Total Inventory' },
    { id: 'stat-active-vehicles', icon: '🚛', value: `${inTransit}/${fleetData.length}`, label: 'Vehicles Active' },
    { id: 'stat-total-load', icon: '📏', value: `${totalLoad} units`, label: 'Total Load' },
    { id: 'stat-network-nodes', icon: '🔀', value: nodeCount, label: 'Network Nodes' },
  ].map(s => `
    <div class="stat-card animate-in">
      <div class="stat-icon">${s.icon}</div>
      <div class="stat-value" id="${s.id}">${s.value}</div>
      <div class="stat-label">${s.label}</div>
    </div>
  `).join('');

  const statsRow = document.getElementById('statsRow');
  if (statsRow) statsRow.innerHTML = statsHTML;
}

// --- Fleet Cards ---
function renderFleet() {
  const grid = document.getElementById('fleetGrid');
  if (!grid) return;

  if (grid.children.length !== fleetData.length) {
    grid.innerHTML = fleetData.map((f, i) => {
      const maxLoad = f.maxLoad || 200;
      const loadPct = Math.round((f.currentLoad / maxLoad) * 100);
      const statusClass = f.status === 'IN_TRANSIT' ? 'in-transit' : 'idle';
      const statusLabel = f.status === 'IN_TRANSIT' ? 'In Transit' : 'Idle';
      const city = f.city || '';

      return `
        <div class="fleet-card animate-in" id="fleet-card-${f.vehicleId}" style="animation-delay:${i * 0.1}s">
          <div class="fleet-card-header">
            <div class="fleet-vehicle-id">
              <span class="truck-icon">🚛</span>
              ${f.vehicleId}
            </div>
            <span class="status-badge ${statusClass}" id="fleet-status-badge-${f.vehicleId}">
              <span class="dot"></span>
              <span class="status-text" id="fleet-status-text-${f.vehicleId}">${statusLabel}</span>
            </span>
          </div>

          <div class="load-section">
            <div class="load-label">
              <span>Load Capacity</span>
              <span id="fleet-load-text-${f.vehicleId}">${f.currentLoad} / ${maxLoad} units (${loadPct}%)</span>
            </div>
            <div class="load-bar-track">
              <div class="load-bar-fill" id="fleet-load-bar-${f.vehicleId}" style="width:${loadPct}%"></div>
            </div>
          </div>

          <div class="fleet-coords">
            <span id="fleet-city-${f.vehicleId}"><span class="coord-label">📍</span> ${city}</span>
            <span id="fleet-lat-${f.vehicleId}"><span class="coord-label">LAT</span> ${f.lat.toFixed(4)}</span>
            <span id="fleet-lon-${f.vehicleId}"><span class="coord-label">LON</span> ${f.lon.toFixed(4)}</span>
          </div>

          <div class="load-update-section">
            <input type="number" id="load-input-${f.vehicleId}" class="load-input" value="${f.currentLoad}" min="0" max="${maxLoad}">
            <button class="btn-update-load" onclick="updateFleetLoad('${f.vehicleId}')">Update Load</button>
          </div>
        </div>
      `;
    }).join('');
    return;
  }

  fleetData.forEach(f => {
    const maxLoad = f.maxLoad || 200;
    const loadPct = Math.round((f.currentLoad / maxLoad) * 100);
    const statusClass = f.status === 'IN_TRANSIT' ? 'in-transit' : 'idle';
    const statusLabel = f.status === 'IN_TRANSIT' ? 'In Transit' : 'Idle';
    const city = f.city || '';

    const badge = document.getElementById(`fleet-status-badge-${f.vehicleId}`);
    const statusText = document.getElementById(`fleet-status-text-${f.vehicleId}`);
    const loadText = document.getElementById(`fleet-load-text-${f.vehicleId}`);
    const loadBar = document.getElementById(`fleet-load-bar-${f.vehicleId}`);
    const cityEl = document.getElementById(`fleet-city-${f.vehicleId}`);
    const latEl = document.getElementById(`fleet-lat-${f.vehicleId}`);
    const lonEl = document.getElementById(`fleet-lon-${f.vehicleId}`);
    const input = document.getElementById(`load-input-${f.vehicleId}`);

    if (badge) badge.className = `status-badge ${statusClass}`;
    if (statusText) statusText.textContent = statusLabel;
    if (loadText) loadText.textContent = `${f.currentLoad} / ${maxLoad} units (${loadPct}%)`;
    if (loadBar) loadBar.style.width = `${loadPct}%`;
    if (cityEl) cityEl.innerHTML = `<span class="coord-label">📍</span> ${city}`;
    if (latEl) latEl.innerHTML = `<span class="coord-label">LAT</span> ${f.lat.toFixed(4)}`;
    if (lonEl) lonEl.innerHTML = `<span class="coord-label">LON</span> ${f.lon.toFixed(4)}`;

    if (input && document.activeElement !== input) {
      input.value = f.currentLoad;
    }
  });
}

function triggerSimulation() {
  const sourceSelect = document.getElementById('sourceSelect');
  const sinkSelect = document.getElementById('sinkSelect');
  const slider = document.getElementById('congestionSlider');
  if (sourceSelect && sinkSelect && slider) {
    const source = sourceSelect.value;
    const sink = sinkSelect.value;
    const congestion = parseFloat(slider.value);
    runSimulation(source, sink, congestion);
  }
}

// --- Update Fleet Load (calls Spring Boot API) ---
window.updateFleetLoad = async function(vehicleId) {
  const input = document.getElementById(`load-input-${vehicleId}`);
  let newLoad = parseInt(input.value, 10);
  if (isNaN(newLoad)) return;

  const truck = fleetData.find(t => t.vehicleId === vehicleId);
  if (!truck) return;

  try {
    const updated = await putJSON(`/api/fleet/${vehicleId}/load`, { load: newLoad });
    const idx = fleetData.findIndex(t => t.vehicleId === vehicleId);
    if (idx !== -1) fleetData[idx] = updated;
  } catch (err) {
    // Fallback: update locally
    const maxLoad = truck.maxLoad || 200;
    newLoad = Math.max(0, Math.min(newLoad, maxLoad));
    truck.currentLoad = newLoad;
    truck.status = newLoad > 0 ? 'IN_TRANSIT' : 'IDLE';
  }

  renderFleet();
  renderStats();
  renderOverviewCards();
  triggerSimulation();
};

// --- Update Warehouse Capacity ---
window.updateWarehouseCapacity = function(warehouseId, isInventoryTab) {
  const inputId = isInventoryTab ? `warehouse-capacity-inv-${warehouseId}` : `warehouse-capacity-overview-${warehouseId}`;
  const input = document.getElementById(inputId);
  let newCapacity = parseInt(input.value, 10);
  if (isNaN(newCapacity)) return;

  const currentQty = inventoryData.filter(i => i.warehouseId === warehouseId).reduce((s, i) => s + i.quantity, 0);
  newCapacity = Math.max(currentQty, newCapacity);
  warehouseCapacities[warehouseId] = newCapacity;

  renderOverviewCards();
  renderInventory();
};

// --- Overview Cards ---
function renderOverviewCards() {
  const overviewFleet = document.getElementById('overviewFleet');
  if (overviewFleet) {
    if (overviewFleet.children.length !== fleetData.length) {
      overviewFleet.innerHTML = fleetData.map(f => {
        const statusClass = f.status === 'IN_TRANSIT' ? 'in-transit' : 'idle';
        return `
          <div class="edge-info-row" id="overview-fleet-row-${f.vehicleId}">
            <span class="edge-route">🚛 ${f.vehicleId}</span>
            <span class="status-badge ${statusClass}" id="overview-fleet-badge-${f.vehicleId}" style="font-size:0.65rem;padding:2px 8px;">
              <span class="dot"></span> <span id="overview-fleet-status-${f.vehicleId}">${f.status === 'IN_TRANSIT' ? 'In Transit' : 'Idle'}</span>
            </span>
            <span class="edge-capacity" id="overview-fleet-load-${f.vehicleId}">${f.currentLoad} units</span>
          </div>
        `;
      }).join('');
    } else {
      fleetData.forEach(f => {
        const statusClass = f.status === 'IN_TRANSIT' ? 'in-transit' : 'idle';
        const badge = document.getElementById(`overview-fleet-badge-${f.vehicleId}`);
        const statusEl = document.getElementById(`overview-fleet-status-${f.vehicleId}`);
        const loadEl = document.getElementById(`overview-fleet-load-${f.vehicleId}`);

        if (badge) badge.className = `status-badge ${statusClass}`;
        if (statusEl) statusEl.textContent = f.status === 'IN_TRANSIT' ? 'In Transit' : 'Idle';
        if (loadEl) loadEl.textContent = `${f.currentLoad} units`;
      });
    }
  }

  const aggregated = {};
  inventoryData.forEach(i => {
    aggregated[i.warehouseId] = (aggregated[i.warehouseId] || 0) + i.quantity;
  });

  const overviewInv = document.getElementById('overviewInventory');
  if (overviewInv) {
    const whEntries = Object.entries(aggregated);
    const container = overviewInv.querySelector('.chart-container');
    if (!container || container.children.length !== whEntries.length) {
      overviewInv.innerHTML = `<div class="chart-container" style="gap: var(--space-lg); flex-direction: column; display: flex;">${whEntries.map(([w, q]) => `
        <div class="warehouse-capacity-card" id="overview-wh-card-${w}">
          <div class="load-label" style="display: flex; justify-content: space-between; font-size: 0.8rem; color: var(--text-secondary); margin-bottom: var(--space-xs);">
            <span style="font-weight: 600; color: var(--text-primary);">🏭 ${w} Capacity</span>
            <span id="overview-wh-text-${w}">${q} / ${warehouseCapacities[w]} units (${Math.round((q / warehouseCapacities[w]) * 100)}%)</span>
          </div>
          <div class="chart-bar-track" style="margin-bottom: var(--space-xs);">
            <div class="chart-bar-fill ${w.toLowerCase()}" id="overview-wh-bar-${w}" style="width:${Math.min(100, (q / warehouseCapacities[w]) * 100)}%"></div>
          </div>
          <div class="load-update-section">
            <input type="number" id="warehouse-capacity-overview-${w}" class="load-input" value="${warehouseCapacities[w]}" min="${q}">
            <button class="btn-update-load" onclick="updateWarehouseCapacity('${w}', false)">Update Capacity</button>
          </div>
        </div>
      `).join('')}</div>`;
    } else {
      whEntries.forEach(([w, q]) => {
        const textEl = document.getElementById(`overview-wh-text-${w}`);
        const barEl = document.getElementById(`overview-wh-bar-${w}`);
        const input = document.getElementById(`warehouse-capacity-overview-${w}`);

        const cap = warehouseCapacities[w] || 1000;
        if (textEl) textEl.textContent = `${q} / ${cap} units (${Math.round((q / cap) * 100)}%)`;
        if (barEl) barEl.style.width = `${Math.min(100, (q / cap) * 100)}%`;
        if (input && document.activeElement !== input) {
          input.value = cap;
        }
      });
    }
  }
}

// --- Inventory Table & Chart ---
function renderInventory() {
  const table = document.getElementById('inventoryTable');

  // Merge server inventory data with client-side metadata
  const enrichedData = inventoryData.map(item => {
    const meta = inventoryMeta[item.sku] || {
      type: 'elec', category: 'Other', cargoType: 'DryGoods',
      name: item.sku, weight: 0, description: '', dimensions: '',
      unitPrice: 0, minStock: 0, supplier: 'Unknown',
    };
    return { ...item, ...meta, quantity: item.quantity };
  });

  table.innerHTML = `
    <thead>
      <tr>
        <th></th>
        <th>SKU</th>
        <th>Product</th>
        <th>Category</th>
        <th>Qty</th>
        <th>Warehouse</th>
      </tr>
    </thead>
    <tbody>
      ${enrichedData.map((item, idx) => `
        <tr class="inventory-row" data-idx="${idx}" id="inv-row-${idx}">
          <td><span class="expand-icon" id="expand-icon-${idx}">▶</span></td>
          <td><span class="sku-badge ${item.type}">${item.sku}</span></td>
          <td class="product-name-cell">${item.name}</td>
          <td><span class="category-badge ${item.type}">${item.category}</span></td>
          <td>${item.quantity.toLocaleString()}</td>
          <td><span class="warehouse-badge">🏭 ${item.warehouseId}</span></td>
        </tr>
        <tr class="inventory-detail-row" id="inv-detail-${idx}" style="display:none;">
          <td colspan="6">
            <div class="inventory-detail-panel">
              <div class="detail-header">
                <div>
                  <h4 class="detail-product-name">${item.name}</h4>
                  <p class="detail-description">${item.description}</p>
                </div>
                <div class="detail-price">₹${item.unitPrice.toLocaleString('en-IN')}<span class="detail-price-unit">/unit</span></div>
              </div>

              <div class="detail-grid">
                <div class="detail-item">
                  <span class="detail-label">📦 Cargo Type</span>
                  <span class="detail-value">${item.cargoType}</span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">🏷️ Category</span>
                  <span class="detail-value">${item.category}</span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">⚖️ Weight</span>
                  <span class="detail-value">${item.weight} kg</span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">📐 Dimensions</span>
                  <span class="detail-value">${item.dimensions}</span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">🏭 Warehouse</span>
                  <span class="detail-value">${item.warehouseId}</span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">🏢 Supplier</span>
                  <span class="detail-value">${item.supplier}</span>
                </div>
                ${item.type === 'elec' ? `
                <div class="detail-item">
                  <span class="detail-label">⚠️ Fragile</span>
                  <span class="detail-value">${item.isFragile
                    ? '<span class="tag-fragile">Yes — Handle with care</span>'
                    : '<span class="tag-safe">No</span>'}</span>
                </div>` : ''}
                ${item.type === 'furn' ? `
                <div class="detail-item">
                  <span class="detail-label">🔧 Assembly Required</span>
                  <span class="detail-value">${item.requiresAssembly
                    ? '<span class="tag-assembly">Yes — Assembly needed</span>'
                    : '<span class="tag-safe">No</span>'}</span>
                </div>` : ''}
              </div>

              <div class="detail-stock-section">
                <div class="detail-stock-header">
                  <span class="detail-label">Stock Level</span>
                  <span class="detail-stock-numbers">${item.quantity.toLocaleString()} / min ${item.minStock}</span>
                </div>
                <div class="stock-bar-track">
                  <div class="stock-bar-fill ${item.quantity > item.minStock * 2 ? 'healthy' : item.quantity > item.minStock ? 'warning' : 'critical'}"
                       style="width:${Math.min(100, (item.quantity / (item.minStock * 5)) * 100)}%"></div>
                </div>
                <span class="stock-status ${item.quantity > item.minStock * 2 ? 'healthy' : item.quantity > item.minStock ? 'warning' : 'critical'}">
                  ${item.quantity > item.minStock * 2 ? '● Well Stocked' : item.quantity > item.minStock ? '● Moderate' : '● Low Stock'}
                </span>
              </div>

              <div class="detail-total">
                Total Value: <strong>₹${(item.quantity * item.unitPrice).toLocaleString('en-IN')}</strong>
              </div>
            </div>
          </td>
        </tr>
      `).join('')}
    </tbody>
  `;

  // Attach click handlers for expanding rows
  document.querySelectorAll('.inventory-row').forEach(row => {
    row.addEventListener('click', () => {
      const idx = row.dataset.idx;
      const detailRow = document.getElementById(`inv-detail-${idx}`);
      const icon = document.getElementById(`expand-icon-${idx}`);
      const isOpen = detailRow.style.display !== 'none';

      document.querySelectorAll('.inventory-detail-row').forEach(dr => { dr.style.display = 'none'; });
      document.querySelectorAll('.expand-icon').forEach(ic => { ic.textContent = '▶'; ic.classList.remove('open'); });
      document.querySelectorAll('.inventory-row').forEach(r => r.classList.remove('expanded'));

      if (!isOpen) {
        detailRow.style.display = 'table-row';
        icon.textContent = '▼';
        icon.classList.add('open');
        row.classList.add('expanded');
      }
    });
  });

  // Aggregated chart
  const aggregated = {};
  inventoryData.forEach(i => {
    aggregated[i.warehouseId] = (aggregated[i.warehouseId] || 0) + i.quantity;
  });

  const chart = document.getElementById('warehouseChart');
  chart.innerHTML = Object.entries(aggregated).map(([w, q]) => `
    <div class="warehouse-capacity-card" style="margin-bottom: var(--space-lg);">
      <div class="load-label" style="display: flex; justify-content: space-between; font-size: 0.8rem; color: var(--text-secondary); margin-bottom: var(--space-xs);">
        <span style="font-weight: 600; color: var(--text-primary);">🏭 ${w} Capacity</span>
        <span>${q} / ${warehouseCapacities[w]} units (${Math.round((q / warehouseCapacities[w]) * 100)}%)</span>
      </div>
      <div class="chart-bar-track" style="margin-bottom: var(--space-xs);">
        <div class="chart-bar-fill ${w.toLowerCase()}" style="width:${Math.min(100, (q / warehouseCapacities[w]) * 100)}%"></div>
      </div>
      <div class="load-update-section">
        <input type="number" id="warehouse-capacity-inv-${w}" class="load-input" value="${warehouseCapacities[w]}" min="${q}">
        <button class="btn-update-load" onclick="updateWarehouseCapacity('${w}', true)">Update Capacity</button>
      </div>
    </div>
  `).join('');
}

// ---- LEAFLET LIVE MAP ----

let map = null;
let fleetMarkers = {};
let fleetTrails = {};
let routePolylines = [];
let mapInitialized = false;

// Custom dark-themed tile layer
const DARK_TILE = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const STANDARD_TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// Location markers for warehouses, hubs, retailers
const FACILITY_LOCATIONS = {
  W1:   { lat: 19.0760, lon: 72.8777, name: 'Warehouse W1 — Mumbai',    type: 'WAREHOUSE' },
  W2:   { lat: 13.0827, lon: 80.2707, name: 'Warehouse W2 — Chennai',   type: 'WAREHOUSE' },
  Hub1: { lat: 17.3850, lon: 78.4867, name: 'Hub 1 — Hyderabad',        type: 'HUB' },
  Hub2: { lat: 23.0225, lon: 72.5714, name: 'Hub 2 — Ahmedabad',        type: 'HUB' },
  R1:   { lat: 28.7041, lon: 77.1025, name: 'Retailer R1 — Delhi',      type: 'RETAILER' },
  R2:   { lat: 26.9124, lon: 75.7873, name: 'Retailer R2 — Jaipur',     type: 'RETAILER' },
};

const MAP_NODE_COLORS = {
  WAREHOUSE: '#3b82f6',
  HUB:       '#f59e0b',
  RETAILER:  '#10b981',
};

function initLiveMap() {
  if (mapInitialized) {
    map.invalidateSize();
    return;
  }

  map = L.map('liveMap', {
    center: [20.5937, 78.9629], // Center of India
    zoom: 5,
    zoomControl: true,
    attributionControl: true,
  });

  // Dark tile layer for the dark theme
  L.tileLayer(DARK_TILE, {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19,
  }).addTo(map);

  // Add facility markers
  for (const [id, facility] of Object.entries(FACILITY_LOCATIONS)) {
    const color = MAP_NODE_COLORS[facility.type];
    const icon = L.divIcon({
      className: 'custom-map-marker',
      html: `<div class="map-marker-dot" style="background:${color}; box-shadow: 0 0 12px ${color}80;">
               <span class="map-marker-label">${id}</span>
             </div>`,
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });

    L.marker([facility.lat, facility.lon], { icon })
      .addTo(map)
      .bindPopup(`
        <div class="map-popup">
          <strong>${facility.name}</strong><br>
          <span class="map-popup-type">${facility.type}</span>
        </div>
      `);
  }

  // Draw route connections between facilities
  drawFacilityRoutes();

  // Add fleet vehicle markers
  updateMapMarkers();

  // Info panel
  updateMapInfoPanel();

  mapInitialized = true;
}

function drawFacilityRoutes() {
  for (const [from, to] of networkEdges) {
    const fromLoc = FACILITY_LOCATIONS[from];
    const toLoc = FACILITY_LOCATIONS[to];
    if (!fromLoc || !toLoc) continue;

    const polyline = L.polyline(
      [[fromLoc.lat, fromLoc.lon], [toLoc.lat, toLoc.lon]],
      {
        color: 'rgba(71, 85, 105, 0.5)',
        weight: 2,
        dashArray: '8, 6',
        opacity: 0.7,
      }
    ).addTo(map);

    routePolylines.push(polyline);
  }
}

function updateMapMarkers() {
  if (!map) return;

  for (const truck of fleetData) {
    const isTransit = truck.status === 'IN_TRANSIT';
    const color = isTransit ? '#f59e0b' : '#64748b';
    const loadPct = truck.maxLoad ? Math.round((truck.currentLoad / truck.maxLoad) * 100) : 0;

    const truckIcon = L.divIcon({
      className: 'custom-truck-marker',
      html: `<div class="truck-marker-dot ${isTransit ? 'pulse-marker' : ''}" style="background:${color}; box-shadow: 0 0 16px ${color}80;">
               <span class="truck-marker-emoji">🚛</span>
             </div>`,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });

    if (fleetMarkers[truck.vehicleId]) {
      // Smoothly update position
      fleetMarkers[truck.vehicleId].setLatLng([truck.lat, truck.lon]);
      fleetMarkers[truck.vehicleId].setIcon(truckIcon);
      fleetMarkers[truck.vehicleId].setPopupContent(`
        <div class="map-popup">
          <strong>🚛 ${truck.vehicleId}</strong><br>
          <span class="map-popup-status ${isTransit ? 'active' : 'idle'}">${truck.status}</span><br>
          <span>📍 ${truck.city || 'Unknown'}</span><br>
          <span>📦 Load: ${truck.currentLoad}/${truck.maxLoad} (${loadPct}%)</span><br>
          <span class="map-popup-coords">${truck.lat.toFixed(4)}, ${truck.lon.toFixed(4)}</span>
        </div>
      `);

      // Add trail point
      if (isTransit && fleetTrails[truck.vehicleId]) {
        const trail = fleetTrails[truck.vehicleId];
        trail.addLatLng([truck.lat, truck.lon]);
        // Keep trail to last 30 points
        const latlngs = trail.getLatLngs();
        if (latlngs.length > 30) {
          trail.setLatLngs(latlngs.slice(-30));
        }
      }
    } else {
      // Create new marker
      const marker = L.marker([truck.lat, truck.lon], { icon: truckIcon })
        .addTo(map)
        .bindPopup(`
          <div class="map-popup">
            <strong>🚛 ${truck.vehicleId}</strong><br>
            <span class="map-popup-status ${isTransit ? 'active' : 'idle'}">${truck.status}</span><br>
            <span>📍 ${truck.city || 'Unknown'}</span><br>
            <span>📦 Load: ${truck.currentLoad}/${truck.maxLoad} (${loadPct}%)</span>
          </div>
        `);
      fleetMarkers[truck.vehicleId] = marker;

      // Create trail polyline
      if (isTransit) {
        const trail = L.polyline([[truck.lat, truck.lon]], {
          color,
          weight: 3,
          opacity: 0.6,
          dashArray: '4, 4',
        }).addTo(map);
        fleetTrails[truck.vehicleId] = trail;
      }
    }
  }

  updateMapInfoPanel();
}

function updateMapInfoPanel() {
  const panel = document.getElementById('mapFleetList');
  if (!panel) return;

  if (panel.children.length !== fleetData.length) {
    panel.innerHTML = fleetData.map(f => {
      const isTransit = f.status === 'IN_TRANSIT';
      const statusClass = isTransit ? 'in-transit' : 'idle';
      const loadPct = f.maxLoad ? Math.round((f.currentLoad / f.maxLoad) * 100) : 0;

      return `
        <div class="map-fleet-item" onclick="focusOnVehicle('${f.vehicleId}')" id="map-fleet-item-${f.vehicleId}">
          <div class="map-fleet-header">
            <span class="map-fleet-id">🚛 ${f.vehicleId}</span>
            <span class="status-badge ${statusClass}" id="map-fleet-badge-${f.vehicleId}" style="font-size:0.6rem; padding:1px 6px;">
              <span class="dot"></span> <span id="map-fleet-status-${f.vehicleId}">${isTransit ? 'Live' : 'Idle'}</span>
            </span>
          </div>
          <div class="map-fleet-detail">
            <span id="map-fleet-city-${f.vehicleId}">📍 ${f.city || 'Unknown'}</span>
            <span id="map-fleet-load-${f.vehicleId}">📦 ${loadPct}%</span>
          </div>
        </div>
      `;
    }).join('');
    return;
  }

  fleetData.forEach(f => {
    const isTransit = f.status === 'IN_TRANSIT';
    const statusClass = isTransit ? 'in-transit' : 'idle';
    const loadPct = f.maxLoad ? Math.round((f.currentLoad / f.maxLoad) * 100) : 0;

    const badge = document.getElementById(`map-fleet-badge-${f.vehicleId}`);
    const statusEl = document.getElementById(`map-fleet-status-${f.vehicleId}`);
    const cityEl = document.getElementById(`map-fleet-city-${f.vehicleId}`);
    const loadEl = document.getElementById(`map-fleet-load-${f.vehicleId}`);

    if (badge) badge.className = `status-badge ${statusClass}`;
    if (statusEl) statusEl.textContent = isTransit ? 'Live' : 'Idle';
    if (cityEl) cityEl.innerHTML = `📍 ${f.city || 'Unknown'}`;
    if (loadEl) loadEl.textContent = `📦 ${loadPct}%`;
  });
}

window.focusOnVehicle = function(vehicleId) {
  if (map && fleetMarkers[vehicleId]) {
    const marker = fleetMarkers[vehicleId];
    map.setView(marker.getLatLng(), 8, { animate: true });
    marker.openPopup();
  }
};

// ---- NETWORK CANVAS ----

const NODE_COLORS = {
  WAREHOUSE: { fill: '#3b82f6', glow: 'rgba(59,130,246,0.35)', ring: 'rgba(59,130,246,0.15)' },
  HUB:       { fill: '#f59e0b', glow: 'rgba(245,158,11,0.35)', ring: 'rgba(245,158,11,0.15)' },
  RETAILER:  { fill: '#10b981', glow: 'rgba(16,185,129,0.35)', ring: 'rgba(16,185,129,0.15)' },
};

const NODE_POSITIONS_PCT = {
  W1:   { x: 0.12, y: 0.30 },
  W2:   { x: 0.12, y: 0.70 },
  Hub1: { x: 0.42, y: 0.50 },
  Hub2: { x: 0.65, y: 0.50 },
  R1:   { x: 0.88, y: 0.30 },
  R2:   { x: 0.88, y: 0.70 },
};

let canvasAnimId = null;
let flowParticles = [];
let hoveredNode = null;

// Drag state & mutable layout
let nodePositions = JSON.parse(JSON.stringify(NODE_POSITIONS_PCT));
let draggedNode = null;

// Flow Simulation visualization state on graph
let networkFlowActive = false;
let networkFlowResult = null;
let currentFlowConfigKey = "";

window.resetNodeCoordinates = function() {
  nodePositions = JSON.parse(JSON.stringify(NODE_POSITIONS_PCT));
  const canvas = document.getElementById('networkCanvas');
  if (canvas) {
    flowParticles = [];
  }
};

function getDistanceToSegment(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
  if (l2 === 0) return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  const dx = px - (x1 + t * (x2 - x1));
  const dy = py - (y1 + t * (y2 - y1));
  return Math.sqrt(dx * dx + dy * dy);
}

function getActiveNetworkFlows(source, sink, congestionFactor) {
  const net = buildNetworkJS(congestionFactor);
  const result = edmondsKarpJS(net, source, sink);
  const flows = new Map();
  for (const node of net.getNodes()) {
    for (const edge of net.getEdges(node)) {
      if (edge.capacity > 0) {
        flows.set(`${edge.from}->${edge.to}`, edge.flow);
      }
    }
  }
  return { maxFlow: result.maxFlow, flows };
}

function initNetworkControls() {
  const toggle = document.getElementById('toggleNetworkFlow');
  const controlsDiv = document.getElementById('networkFlowControls');
  const sourceSelect = document.getElementById('netSourceSelect');
  const sinkSelect = document.getElementById('netSinkSelect');
  const slider = document.getElementById('netCongestionSlider');
  const sliderValue = document.getElementById('netSliderValue');

  if (!toggle || !controlsDiv || !sourceSelect || !sinkSelect || !slider || !sliderValue) return;

  // Populate source and sink options
  const nodes = Object.keys(nodeTypes);
  sourceSelect.innerHTML = '';
  sinkSelect.innerHTML = '';
  nodes.forEach(n => {
    sourceSelect.innerHTML += `<option value="${n}" ${n === 'W1' ? 'selected' : ''}>${n} (${nodeTypes[n]})</option>`;
    sinkSelect.innerHTML += `<option value="${n}" ${n === 'R1' ? 'selected' : ''}>${n} (${nodeTypes[n]})</option>`;
  });

  toggle.addEventListener('change', () => {
    networkFlowActive = toggle.checked;
    controlsDiv.style.display = networkFlowActive ? 'block' : 'none';
    updateNetworkFlowSim();
  });

  slider.addEventListener('input', () => {
    sliderValue.textContent = parseFloat(slider.value).toFixed(2);
    // Sync to simulation slider
    const simSlider = document.getElementById('congestionSlider');
    const simSliderVal = document.getElementById('sliderValue');
    if (simSlider) simSlider.value = slider.value;
    if (simSliderVal) simSliderVal.textContent = parseFloat(slider.value).toFixed(2);
    updateNetworkFlowSim();
  });

  sourceSelect.addEventListener('change', () => {
    if (sourceSelect.value === sinkSelect.value) {
      const other = nodes.find(n => n !== sourceSelect.value);
      if (other) sinkSelect.value = other;
    }
    // Sync to simulation selectors
    const simSource = document.getElementById('sourceSelect');
    if (simSource) simSource.value = sourceSelect.value;
    const simSink = document.getElementById('sinkSelect');
    if (simSink) simSink.value = sinkSelect.value;
    updateNetworkFlowSim();
  });

  sinkSelect.addEventListener('change', () => {
    if (sourceSelect.value === sinkSelect.value) {
      const other = nodes.find(n => n !== sinkSelect.value);
      if (other) sourceSelect.value = other;
    }
    // Sync to simulation selectors
    const simSource = document.getElementById('sourceSelect');
    if (simSource) simSource.value = sourceSelect.value;
    const simSink = document.getElementById('sinkSelect');
    if (simSink) simSink.value = sinkSelect.value;
    updateNetworkFlowSim();
  });

  // Run initial simulation if toggle starts as checked
  networkFlowActive = toggle.checked;
  controlsDiv.style.display = networkFlowActive ? 'block' : 'none';
  if (networkFlowActive) {
    updateNetworkFlowSim();
  }
}

async function updateNetworkFlowSim() {
  if (!networkFlowActive) {
    networkFlowResult = null;
    return;
  }

  const sourceSelect = document.getElementById('netSourceSelect');
  const sinkSelect = document.getElementById('netSinkSelect');
  const slider = document.getElementById('netCongestionSlider');
  const flowValEl = document.getElementById('netFlowValue');
  const flowUtilEl = document.getElementById('netFlowUtilization');

  if (!sourceSelect || !sinkSelect || !slider) return;

  const source = sourceSelect.value;
  const sink = sinkSelect.value;
  const congestion = parseFloat(slider.value);

  if (source === sink) return;

  try {
    // API first
    const response = await postJSON('/api/network/maxflow', { source, sink, congestionFactor: congestion });
    
    // Use client-side simulation to match the paths since client needs edge-by-edge flow mapping
    const clientFlows = getActiveNetworkFlows(source, sink, congestion);
    
    // In case API returns a different max flow, sync maxFlow
    clientFlows.maxFlow = response.maxFlow;
    networkFlowResult = clientFlows;

    if (flowValEl) flowValEl.textContent = `${response.maxFlow} units`;
    if (flowUtilEl) {
      const totalCapacity = networkEdges
        .filter(e => e[0] === source)
        .reduce((sum, e) => sum + e[2], 0);
      const utilPct = totalCapacity > 0 ? Math.round((response.maxFlow / totalCapacity) * 100) : 0;
      flowUtilEl.textContent = `Max capacity from ${source}: ${totalCapacity} (${utilPct}% usage)`;
    }
  } catch (err) {
    console.warn('API network flow simulation failed, using client-side fallback:', err.message);
    const clientFlows = getActiveNetworkFlows(source, sink, congestion);
    networkFlowResult = clientFlows;

    if (flowValEl) flowValEl.textContent = `${clientFlows.maxFlow} units`;
    if (flowUtilEl) {
      const totalCapacity = networkEdges
        .filter(e => e[0] === source)
        .reduce((sum, e) => sum + e[2], 0);
      const utilPct = totalCapacity > 0 ? Math.round((clientFlows.maxFlow / totalCapacity) * 100) : 0;
      flowUtilEl.textContent = `Max capacity from ${source}: ${totalCapacity} (${utilPct}% usage)`;
    }
  }
}

function renderNetworkCanvas() {
  const canvas = document.getElementById('networkCanvas');
  if (!canvas) return;

  const container = canvas.parentElement;
  const rect = container.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  canvas.width = rect.width * dpr;
  canvas.height = 500 * dpr;
  canvas.style.height = '500px';

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const W = rect.width;
  const H = 500;

  const nodePos = {};
  for (const [id, pct] of Object.entries(nodePositions)) {
    nodePos[id] = { x: pct.x * W, y: pct.y * H };
  }

  // Regenerate flow particles based on active flow config
  const sourceSelect = document.getElementById('netSourceSelect');
  const sinkSelect = document.getElementById('netSinkSelect');
  const slider = document.getElementById('netCongestionSlider');
  const configKey = `${networkFlowActive}_${sourceSelect?.value || ''}_${sinkSelect?.value || ''}_${slider?.value || ''}`;
  
  if (configKey !== currentFlowConfigKey) {
    currentFlowConfigKey = configKey;
    flowParticles = [];
  }

  if (flowParticles.length === 0) {
    for (const [from, to, cap] of networkEdges) {
      const flow = networkFlowActive ? (networkFlowResult?.flows?.get(`${from}->${to}`) || 0) : cap;
      if (flow > 0) {
        const count = Math.max(1, Math.floor(flow / 75));
        for (let i = 0; i < count; i++) {
          flowParticles.push({
            from, to,
            t: Math.random(),
            speed: 0.0015 + Math.random() * 0.002 + (flow / 15000),
          });
        }
      }
    }
  }

  renderEdgeInfo();

  const tooltip = document.getElementById('canvasTooltip');
  
  canvas.onmousedown = (e) => {
    const cr = canvas.getBoundingClientRect();
    const mx = e.clientX - cr.left;
    const my = e.clientY - cr.top;

    for (const [id, pos] of Object.entries(nodePos)) {
      const dx = mx - pos.x, dy = my - pos.y;
      if (dx * dx + dy * dy < 25 * 25) {
        draggedNode = id;
        canvas.style.cursor = 'grabbing';
        break;
      }
    }
  };

  canvas.onmousemove = (e) => {
    const cr = canvas.getBoundingClientRect();
    const mx = e.clientX - cr.left;
    const my = e.clientY - cr.top;

    if (draggedNode) {
      const pctX = Math.max(0.05, Math.min(0.95, mx / W));
      const pctY = Math.max(0.05, Math.min(0.95, my / H));
      nodePositions[draggedNode] = { x: pctX, y: pctY };
      nodePos[draggedNode] = { x: pctX * W, y: pctY * H };
      return;
    }

    let found = null;
    for (const [id, pos] of Object.entries(nodePos)) {
      const dx = mx - pos.x, dy = my - pos.y;
      if (dx * dx + dy * dy < 25 * 25) { found = id; break; }
    }

    hoveredNode = found;
    
    let hoveredEdge = null;
    if (!found) {
      for (const [from, to, cap, cong] of networkEdges) {
        const p1 = nodePos[from];
        const p2 = nodePos[to];
        if (!p1 || !p2) continue;
        const dist = getDistanceToSegment(mx, my, p1.x, p1.y, p2.x, p2.y);
        if (dist < 8) {
          hoveredEdge = { from, to, cap, cong };
          break;
        }
      }
    }

    if (found) {
      canvas.style.cursor = 'grab';
      const type = nodeTypes[found] || 'UNKNOWN';
      const edgeCount = networkEdges.filter(e => e[0] === found || e[1] === found).length;
      tooltip.innerHTML = `<strong>${found}</strong> &middot; ${type}<br><span style="color:#94a3b8;">Connections: ${edgeCount}</span>`;
      tooltip.style.left = (e.clientX + 14) + 'px';
      tooltip.style.top = (e.clientY - 10) + 'px';
      tooltip.classList.add('visible');
    } else if (hoveredEdge) {
      canvas.style.cursor = 'pointer';
      const flow = networkFlowActive ? (networkFlowResult?.flows?.get(`${hoveredEdge.from}->${hoveredEdge.to}`) || 0) : 0;
      const flowStr = networkFlowActive ? `<br><span style="color:#22d3ee; font-weight:700;">Active Flow: ${flow} units</span>` : '';
      const utilization = networkFlowActive && hoveredEdge.cap > 0 ? `<br><span style="color:var(--text-secondary);">Utilization: ${Math.round((flow / hoveredEdge.cap) * 100)}%</span>` : '';
      
      tooltip.innerHTML = `<strong>${hoveredEdge.from} ➔ ${hoveredEdge.to}</strong><br>
                           <span style="color:var(--text-secondary);">Capacity: ${hoveredEdge.cap}</span>
                           ${flowStr}
                           ${utilization}`;
      tooltip.style.left = (e.clientX + 14) + 'px';
      tooltip.style.top = (e.clientY - 10) + 'px';
      tooltip.classList.add('visible');
    } else {
      canvas.style.cursor = 'default';
      tooltip.classList.remove('visible');
    }
  };

  canvas.onmouseup = () => {
    draggedNode = null;
    canvas.style.cursor = hoveredNode ? 'grab' : 'default';
  };

  canvas.onmouseleave = () => {
    draggedNode = null;
    hoveredNode = null;
    canvas.style.cursor = 'default';
    tooltip.classList.remove('visible');
  };

  if (canvasAnimId) cancelAnimationFrame(canvasAnimId);

  function animate() {
    ctx.clearRect(0, 0, W, H);

    // Draw lines
    for (const [from, to, cap] of networkEdges) {
      const p1 = nodePos[from], p2 = nodePos[to];
      if (!p1 || !p2) continue;

      const flow = networkFlowActive ? (networkFlowResult?.flows?.get(`${from}->${to}`) || 0) : 0;
      const isFlowActive = networkFlowActive && flow > 0;

      // Base capacity line
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      if (networkFlowActive) {
        ctx.strokeStyle = isFlowActive ? 'rgba(71,85,105,0.2)' : 'rgba(71,85,105,0.06)';
      } else {
        ctx.strokeStyle = 'rgba(71,85,105,0.4)';
      }
      ctx.lineWidth = Math.max(1.5, Math.min(5, cap / 150));
      ctx.stroke();

      // Flow path glow overlay
      if (isFlowActive) {
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.8)'; // Cyan flow
        ctx.lineWidth = Math.max(2, Math.min(8, flow / 75));
        ctx.shadowColor = '#06b6d4';
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Draw capacity / flow text
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const offsetX = Math.sin(angle) * 14;
      const offsetY = -Math.cos(angle) * 14;

      ctx.font = '600 11px Inter, sans-serif';
      
      if (networkFlowActive) {
        if (isFlowActive) {
          ctx.fillStyle = '#22d3ee';
          ctx.fillText(`${flow}/${cap}`, mx + offsetX, my + offsetY);
        } else {
          ctx.fillStyle = 'rgba(148,163,184,0.2)';
          ctx.fillText(cap.toString(), mx + offsetX, my + offsetY);
        }
      } else {
        ctx.fillStyle = 'rgba(148,163,184,0.7)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cap.toString(), mx + offsetX, my + offsetY);
      }

      // Arrow
      const arrowLen = 10;
      const arrowAngle = 0.35;
      const endX = p2.x - Math.cos(angle) * 26;
      const endY = p2.y - Math.sin(angle) * 26;

      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - arrowLen * Math.cos(angle - arrowAngle), endY - arrowLen * Math.sin(angle - arrowAngle));
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - arrowLen * Math.cos(angle + arrowAngle), endY - arrowLen * Math.sin(angle + arrowAngle));
      ctx.strokeStyle = isFlowActive ? 'rgba(34, 211, 238, 0.9)' : (networkFlowActive ? 'rgba(71,85,105,0.15)' : 'rgba(71,85,105,0.5)');
      ctx.lineWidth = isFlowActive ? 2 : 1.5;
      ctx.stroke();
    }

    // Draw flow particles
    for (const p of flowParticles) {
      const p1 = nodePos[p.from], p2 = nodePos[p.to];
      if (!p1 || !p2) continue;
      const px = p1.x + (p2.x - p1.x) * p.t;
      const py = p1.y + (p2.y - p1.y) * p.t;

      ctx.beginPath();
      ctx.arc(px, py, networkFlowActive ? 3.5 : 3, 0, Math.PI * 2);
      ctx.fillStyle = networkFlowActive ? '#22d3ee' : (NODE_COLORS[nodeTypes[p.from]] || NODE_COLORS.HUB).fill;
      ctx.globalAlpha = networkFlowActive ? 0.9 : 0.6;
      ctx.fill();
      ctx.globalAlpha = 1;

      p.t += p.speed;
      if (p.t > 1) p.t = 0;
    }

    // Draw nodes
    for (const [id, pos] of Object.entries(nodePos)) {
      const type = nodeTypes[id] || 'HUB';
      const colors = NODE_COLORS[type] || NODE_COLORS.HUB;
      const isHovered = hoveredNode === id;
      const baseRadius = 22;
      const radius = isHovered ? 28 : baseRadius;

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius + 12, 0, Math.PI * 2);
      ctx.fillStyle = colors.ring;
      ctx.fill();

      const gradient = ctx.createRadialGradient(pos.x, pos.y, radius * 0.5, pos.x, pos.y, radius + 6);
      gradient.addColorStop(0, colors.fill);
      gradient.addColorStop(1, 'transparent');
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius + 6, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.globalAlpha = 0.3;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = colors.fill;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = isHovered ? '#fff' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = isHovered ? 3 : 1.5;
      ctx.stroke();

      ctx.font = `${isHovered ? '700' : '600'} 13px Inter, sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(id, pos.x, pos.y);

      ctx.font = '500 9px Inter, sans-serif';
      ctx.fillStyle = 'rgba(148,163,184,0.7)';
      ctx.fillText(type, pos.x, pos.y + radius + 16);
    }

    canvasAnimId = requestAnimationFrame(animate);
  }

  animate();
}

function renderEdgeInfo() {
  const panel = document.getElementById('edgeInfoPanel');
  if (!panel) return;

  panel.innerHTML = networkEdges.map(([from, to, cap, cong]) => `
    <div class="edge-info-row">
      <span class="edge-route">${from} → ${to}</span>
      <span class="edge-capacity" style="color:var(--text-secondary)">Capacity: <strong style="color:var(--text-primary)">${cap}</strong></span>
      <span class="edge-capacity" style="color:var(--text-muted)">Congestion: ${cong.toFixed(1)}</span>
    </div>
  `).join('');
}

// ---- SIMULATION (calls Spring Boot API with JS fallback) ----

function initSimulation() {
  const slider = document.getElementById('congestionSlider');
  const sliderValue = document.getElementById('sliderValue');
  const runBtn = document.getElementById('runSimBtn');
  const sourceSelect = document.getElementById('sourceSelect');
  const sinkSelect = document.getElementById('sinkSelect');

  const nodes = Object.keys(nodeTypes);
  nodes.forEach(n => {
    sourceSelect.innerHTML += `<option value="${n}" ${n === 'W1' ? 'selected' : ''}>${n} (${nodeTypes[n]})</option>`;
    sinkSelect.innerHTML += `<option value="${n}" ${n === 'R1' ? 'selected' : ''}>${n} (${nodeTypes[n]})</option>`;
  });

  slider.addEventListener('input', () => {
    sliderValue.textContent = parseFloat(slider.value).toFixed(2);
    // Sync to network slider
    const netSlider = document.getElementById('netCongestionSlider');
    const netSliderVal = document.getElementById('netSliderValue');
    if (netSlider) netSlider.value = slider.value;
    if (netSliderVal) netSliderVal.textContent = parseFloat(slider.value).toFixed(2);
    updateNetworkFlowSim();
  });

  runSimulation('W1', 'R1', 1.0);

  runBtn.addEventListener('click', () => {
    const source = sourceSelect.value;
    const sink = sinkSelect.value;
    const congestion = parseFloat(slider.value);
    if (source === sink) { alert('Source and Sink must be different nodes.'); return; }
    runSimulation(source, sink, congestion);
  });

  sourceSelect.addEventListener('change', () => {
    if (sourceSelect.value === sinkSelect.value) {
      const other = nodes.find(n => n !== sourceSelect.value);
      if (other) sinkSelect.value = other;
    }
    // Sync to network selectors
    const netSource = document.getElementById('netSourceSelect');
    if (netSource) netSource.value = sourceSelect.value;
    const netSink = document.getElementById('netSinkSelect');
    if (netSink) netSink.value = sinkSelect.value;
    updateNetworkFlowSim();
  });

  sinkSelect.addEventListener('change', () => {
    if (sourceSelect.value === sinkSelect.value) {
      const other = nodes.find(n => n !== sinkSelect.value);
      if (other) sourceSelect.value = other;
    }
    // Sync to network selectors
    const netSource = document.getElementById('netSourceSelect');
    if (netSource) netSource.value = sourceSelect.value;
    const netSink = document.getElementById('netSinkSelect');
    if (netSink) netSink.value = sinkSelect.value;
    updateNetworkFlowSim();
  });
}

async function runSimulation(source, sink, congestionFactor) {
  try {
    // Try API-backed simulation first
    const initialResult = await postJSON('/api/network/maxflow', { source, sink, congestionFactor: 1.0 });
    const initialMaxFlow = initialResult.maxFlow;

    document.getElementById('resultInitialValue').textContent = initialMaxFlow;
    renderPaths('pathsInitial', initialResult.augmentingPaths);

    const resultAfterEl = document.getElementById('resultAfter');
    const resultAfterValue = document.getElementById('resultAfterValue');
    const changeTag = document.getElementById('resultChangeTag');

    if (congestionFactor < 1.0) {
      const congestedResult = await postJSON('/api/network/maxflow', { source, sink, congestionFactor });
      const congestedMaxFlow = congestedResult.maxFlow;

      resultAfterEl.style.display = 'block';
      resultAfterValue.textContent = congestedMaxFlow;
      renderPaths('pathsAfter', congestedResult.augmentingPaths);
      updateBottleneckAnalysis(congestedResult.augmentingPaths);

      const diff = congestedMaxFlow - initialMaxFlow;
      if (diff < 0) {
        changeTag.className = 'result-change down';
        changeTag.textContent = `↓ ${Math.abs(diff)} units (${Math.abs(Math.round(diff / initialMaxFlow * 100))}% decrease)`;
        changeTag.style.display = 'inline-flex';
        resultAfterValue.className = 'result-value decreased';
      } else if (diff > 0) {
        changeTag.className = 'result-change up';
        changeTag.textContent = `↑ ${diff} units`;
        changeTag.style.display = 'inline-flex';
        resultAfterValue.className = 'result-value';
      } else {
        changeTag.className = 'result-change neutral';
        changeTag.textContent = '— No change';
        changeTag.style.display = 'inline-flex';
        resultAfterValue.className = 'result-value';
      }
    } else {
      resultAfterEl.style.display = 'none';
      changeTag.style.display = 'none';
      updateBottleneckAnalysis(initialResult.augmentingPaths);
    }
  } catch (err) {
    console.warn('API simulation failed, using client-side fallback:', err.message);
    runSimulationClientSide(source, sink, congestionFactor);
  }
}

function runSimulationClientSide(source, sink, congestionFactor) {
  const totalTruckLoad = fleetData.reduce((sum, f) => sum + f.currentLoad, 0);

  const net1 = buildNetworkJS(1.0);
  const result1 = edmondsKarpJS(net1, source, sink);
  const initialMaxFlow = Math.min(result1.maxFlow, totalTruckLoad);

  document.getElementById('resultInitialValue').textContent = initialMaxFlow;
  renderPaths('pathsInitial', result1.augmentingPaths);

  const resultAfterEl = document.getElementById('resultAfter');
  const resultAfterValue = document.getElementById('resultAfterValue');
  const changeTag = document.getElementById('resultChangeTag');

  if (congestionFactor < 1.0) {
    const net2 = buildNetworkJS(congestionFactor);
    const result2 = edmondsKarpJS(net2, source, sink);
    const congestedMaxFlow = Math.min(result2.maxFlow, totalTruckLoad);

    resultAfterEl.style.display = 'block';
    resultAfterValue.textContent = congestedMaxFlow;
    renderPaths('pathsAfter', result2.augmentingPaths);
    updateBottleneckAnalysis(result2.augmentingPaths);

    const diff = congestedMaxFlow - initialMaxFlow;
    if (diff < 0) {
      changeTag.className = 'result-change down';
      changeTag.textContent = `↓ ${Math.abs(diff)} units (${Math.abs(Math.round(diff / initialMaxFlow * 100))}% decrease)`;
      changeTag.style.display = 'inline-flex';
      resultAfterValue.className = 'result-value decreased';
    } else if (diff > 0) {
      changeTag.className = 'result-change up';
      changeTag.textContent = `↑ ${diff} units`;
      changeTag.style.display = 'inline-flex';
      resultAfterValue.className = 'result-value';
    } else {
      changeTag.className = 'result-change neutral';
      changeTag.textContent = '— No change';
      changeTag.style.display = 'inline-flex';
      resultAfterValue.className = 'result-value';
    }
  } else {
    resultAfterEl.style.display = 'none';
    changeTag.style.display = 'none';
    updateBottleneckAnalysis(result1.augmentingPaths);
  }
}

function renderPaths(containerId, paths) {
  const ul = document.getElementById(containerId);
  if (!ul) return;
  
  if (paths.length === 0) {
    ul.innerHTML = '<li style="color:var(--text-muted); padding: 12px; text-align: center; font-style: italic;">No augmenting paths found</li>';
    return;
  }

  ul.innerHTML = paths.map((pInfo, index) => {
    // Fallback if old format
    const pathNodes = Array.isArray(pInfo) ? pInfo : pInfo.path;
    const bottleneck = Array.isArray(pInfo) ? null : pInfo.bottleneck;
    const bFrom = Array.isArray(pInfo) ? null : pInfo.bottleneckFrom;
    const bTo = Array.isArray(pInfo) ? null : pInfo.bottleneckTo;

    const stepsHtml = pathNodes.map((node, i) => {
      const type = (nodeTypes[node] || 'HUB').toLowerCase();
      const nodeHtml = `<span class="visual-path-node ${type}">${node}</span>`;
      const arrowHtml = i < pathNodes.length - 1 ? `<span class="visual-path-arrow">➔</span>` : '';
      return nodeHtml + arrowHtml;
    }).join('');

    const flowHtml = bottleneck !== null 
      ? `<span class="visual-path-flow">+${bottleneck} units</span>`
      : '';

    const bottleneckHtml = (bFrom && bTo)
      ? `<span class="visual-path-bottleneck">⚠️ Bottleneck: ${bFrom} ➔ ${bTo}</span>`
      : '';

    return `
      <li class="visual-path-item animate-in" style="animation-delay: ${index * 0.05}s">
        <div class="visual-path-steps">
          ${stepsHtml}
        </div>
        <div class="visual-path-details">
          ${flowHtml}
          ${bottleneckHtml}
        </div>
      </li>
    `;
  }).join('');
}

function updateBottleneckAnalysis(paths) {
  const panel = document.getElementById('bottleneckAnalysisPanel');
  const list = document.getElementById('bottleneckAnalysisList');
  if (!panel || !list) return;

  if (!paths || paths.length === 0) {
    panel.style.display = 'none';
    return;
  }

  const aggregates = {};
  
  paths.forEach(p => {
    if (Array.isArray(p) || !p.bottleneckFrom || !p.bottleneckTo) return;
    
    const key = `${p.bottleneckFrom} ➔ ${p.bottleneckTo}`;
    if (!aggregates[key]) {
      aggregates[key] = { count: 0, flowBottlenecked: 0 };
    }
    aggregates[key].count += 1;
    aggregates[key].flowBottlenecked += p.bottleneck;
  });

  const entries = Object.entries(aggregates);
  if (entries.length === 0) {
    panel.style.display = 'none';
    return;
  }

  panel.style.display = 'block';
  list.innerHTML = entries.map(([link, data]) => {
    return `
      <div class="bottleneck-analysis-item animate-in">
        <span class="bottleneck-item-link">🔗 Link ${link}</span>
        <span class="bottleneck-item-meta">Restricted ${data.count} path(s) (Bottlenecked flow: ${data.flowBottlenecked} units)</span>
      </div>
    `;
  }).join('');
}

// Handle window resize
let resizeTimeout;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    if (document.getElementById('section-network').classList.contains('active')) {
      flowParticles = [];
      renderNetworkCanvas();
    }
    if (map) map.invalidateSize();
  }, 200);
});

// ---- DBMS PANEL IMPLEMENTATION ----

let dbmsItems = [];
let dbmsLocations = [];
let dbmsAuditLogs = [];

async function loadDbmsData() {
  try {
    const [items, locations, logs] = await Promise.all([
      fetchJSON('/api/db/items'),
      fetchJSON('/api/db/locations'),
      fetchJSON('/api/db/audit-logs')
    ]);

    dbmsItems = items;
    dbmsLocations = locations;
    dbmsAuditLogs = logs;

    renderDbmsItems();
    renderDbmsInventory();
    renderDbmsLogs();
    populateDbmsSelects();
  } catch (err) {
    console.error('Failed to load DBMS Panel data:', err);
  }
}

function renderDbmsItems() {
  const tbody = document.getElementById('dbmsItemsBody');
  if (!tbody) return;

  tbody.innerHTML = dbmsItems.map(item => `
    <tr style="border-bottom: 1px solid var(--border-color); background: rgba(255,255,255,0.01);">
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color);"><span class="sku-badge elec">${item.sku}</span></td>
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color); color: var(--text-primary);">${item.name}</td>
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color); color: var(--text-secondary);">₹${parseFloat(item.price).toLocaleString('en-IN')}</td>
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color); text-align: center;">
        <button class="btn-update-load" style="background: #ef4444; border: none; padding: 4px 8px; font-size: 0.7rem; border-radius: 4px;" onclick="deleteProduct('${item.sku}')">Delete</button>
      </td>
    </tr>
  `).join('');
}

function renderDbmsInventory() {
  const tbody = document.getElementById('dbmsInvBody');
  if (!tbody) return;

  tbody.innerHTML = inventoryData.map(item => `
    <tr style="border-bottom: 1px solid var(--border-color); background: rgba(255,255,255,0.01);">
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color);"><span class="sku-badge furn">${item.sku}</span></td>
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color);"><span class="warehouse-badge">🏭 ${item.warehouseId}</span></td>
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color); color: var(--text-primary);">${item.quantity.toLocaleString()}</td>
      <td style="padding: 8px; border-bottom: 1px solid var(--border-color); text-align: center;">
        <button class="btn-update-load" style="background: #ef4444; border: none; padding: 4px 8px; font-size: 0.7rem; border-radius: 4px;" onclick="deleteInventoryItem(${item.id})">Delete</button>
      </td>
    </tr>
  `).join('');
}

function renderDbmsLogs() {
  const viewer = document.getElementById('triggerLogViewer');
  if (!viewer) return;

  if (dbmsAuditLogs.length === 0) {
    viewer.innerHTML = '<div style="color: var(--text-muted); font-style: italic; padding: 12px; text-align: center;">No audit log entries found. Modify vehicle loads or statuses to trigger logs.</div>';
    return;
  }

  viewer.innerHTML = dbmsAuditLogs.map(log => {
    const timestamp = log.changedAt ? log.changedAt.replace('T', ' ').substring(0, 19) : '';
    const statusChange = log.oldStatus !== log.newStatus ? `[${log.oldStatus} ➔ ${log.newStatus}]` : '';
    const loadChange = log.oldLoad !== log.newLoad ? `Load: ${log.oldLoad} ➔ ${log.newLoad}` : '';
    
    return `<div style="margin-bottom: 8px; border-bottom: 1px dashed rgba(255,255,255,0.05); padding-bottom: 4px; font-family: monospace;">
      <span style="color: var(--primary); font-size: 0.7rem;">[${timestamp}]</span> 
      <strong style="color: #60a5fa;">${log.vehicleId}</strong> updated: 
      <span style="color: #f59e0b;">${loadChange}</span> 
      <span style="color: #10b981; font-weight: 600;">${statusChange}</span>
    </div>`;
  }).join('');
}

function populateDbmsSelects() {
  const skuSelect = document.getElementById('invSkuSelect');
  const locSelect = document.getElementById('invLocSelect');
  
  const txTruck = document.getElementById('txTruck');
  const txSku = document.getElementById('txSku');
  const txWarehouse = document.getElementById('txWarehouse');

  if (skuSelect && locSelect) {
    skuSelect.innerHTML = dbmsItems.map(i => `<option value="${i.sku}">${i.sku} - ${i.name}</option>`).join('');
    locSelect.innerHTML = dbmsLocations.map(l => `<option value="${l.id}">${l.id} (${l.type})</option>`).join('');
  }

  if (txTruck && txSku && txWarehouse) {
    txTruck.innerHTML = fleetData.map(f => `<option value="${f.vehicleId}">${f.vehicleId}</option>`).join('');
    txSku.innerHTML = dbmsItems.map(i => `<option value="${i.sku}">${i.sku}</option>`).join('');
    txWarehouse.innerHTML = dbmsLocations.filter(l => l.type === 'WAREHOUSE').map(l => `<option value="${l.id}">${l.id}</option>`).join('');
  }
}

window.addProduct = async function() {
  const sku = document.getElementById('prodSku').value.trim();
  const name = document.getElementById('prodName').value.trim();
  const price = parseFloat(document.getElementById('prodPrice').value);

  if (!sku || !name || isNaN(price)) return;

  try {
    await postJSON('/api/db/items', { sku, name, price });
    document.getElementById('productForm').reset();
    await loadDbmsData();
  } catch (err) {
    alert('Failed to add product: ' + err.message);
  }
};

window.deleteProduct = async function(sku) {
  try {
    const res = await fetch(`/api/db/items/${sku}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Could not delete product');
    await loadAllData();
    await loadDbmsData();
    renderInventory();
    renderOverviewCards();
    renderStats();
  } catch (err) {
    alert('Failed to delete product: ' + err.message);
  }
};

window.addInventoryItem = async function() {
  const sku = document.getElementById('invSkuSelect').value;
  const warehouseId = document.getElementById('invLocSelect').value;
  const quantity = parseInt(document.getElementById('invQty').value, 10);

  if (!sku || !warehouseId || isNaN(quantity)) return;

  try {
    await postJSON('/api/db/inventory', { sku, quantity, warehouseId });
    document.getElementById('inventoryForm').reset();
    await loadAllData();
    await loadDbmsData();
    renderInventory();
    renderOverviewCards();
    renderStats();
  } catch (err) {
    alert('Failed to add inventory: ' + err.message);
  }
};

window.deleteInventoryItem = async function(id) {
  try {
    const res = await fetch(`/api/db/inventory/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Could not delete inventory');
    await loadAllData();
    await loadDbmsData();
    renderInventory();
    renderOverviewCards();
    renderStats();
  } catch (err) {
    alert('Failed to delete inventory: ' + err.message);
  }
};

window.runReplenishProc = async function() {
  const threshold = parseInt(document.getElementById('procThreshold').value, 10);
  const reorderQty = parseInt(document.getElementById('procReorder').value, 10);
  const resultDiv = document.getElementById('replenishResult');

  if (isNaN(threshold) || isNaN(reorderQty)) return;

  resultDiv.innerHTML = '<span style="color:var(--text-muted); font-size:0.75rem;">Running stored procedure...</span>';

  try {
    const response = await postJSON('/api/db/replenish', { threshold, reorderQty });
    resultDiv.innerHTML = `<span style="color:#10b981; font-size:0.75rem;">✓ ${response.message}</span>`;
    
    // Refresh lists
    await loadAllData();
    await loadDbmsData();
    renderInventory();
    renderStats();
    renderOverviewCards();
  } catch (err) {
    resultDiv.innerHTML = `<span style="color:#ef4444; font-size:0.75rem;">✗ Error: ${err.message}</span>`;
  }
};

window.runShipmentTx = async function() {
  const vehicleId = document.getElementById('txTruck').value;
  const sku = document.getElementById('txSku').value;
  const warehouseId = document.getElementById('txWarehouse').value;
  const quantity = parseInt(document.getElementById('txQty').value, 10);
  const resultDiv = document.getElementById('shipmentTxResult');

  if (!vehicleId || !sku || !warehouseId || isNaN(quantity)) return;

  resultDiv.innerHTML = '<span style="color:var(--text-muted); font-size:0.75rem;">Processing canned transaction...</span>';

  try {
    const response = await postJSON('/api/db/shipment', { vehicleId, sku, quantity, warehouseId });
    if (response.success) {
      resultDiv.innerHTML = `<span style="color:#10b981; font-size:0.75rem;">✓ ${response.message}</span>`;
    } else {
      resultDiv.innerHTML = `<span style="color:#ef4444; font-size:0.75rem;">✗ Rollback triggered: ${response.message}</span>`;
    }
    
    // Refresh all states
    await loadAllData();
    await loadDbmsData();
    renderInventory();
    renderFleet();
    renderStats();
    renderOverviewCards();
  } catch (err) {
    resultDiv.innerHTML = `<span style="color:#ef4444; font-size:0.75rem;">✗ Connection Error: ${err.message}</span>`;
  }
};

// Periodic polling for Trigger Audit Log
setInterval(async () => {
  const activeSection = document.querySelector('.section.active');
  if (activeSection && activeSection.id === 'section-dbms') {
    try {
      const logs = await fetchJSON('/api/db/audit-logs');
      dbmsAuditLogs = logs;
      renderDbmsLogs();
    } catch (e) {
      // Ignore background errors
    }
  }
}, 3000);
