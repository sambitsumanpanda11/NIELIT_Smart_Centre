/**
 * Pure JavaScript Virtual Jumper-Wire State & Endpoint Resolution Engine (CB-3)
 * - Zero React / Three.js dependencies
 * - Reuses existing ArduinoUnoData pin metadata & breadboardModel hole coordinates
 * - Immutable state updates; prevents invalid endpoints, self-loops & duplicates
 * - Connectivity / geometry only — NO electrical correctness validation or simulation
 */

export const UNO_WORLD_POS = [-4.6, 0, 0];
export const BREADBOARD_WORLD_POS = [4.4, 0, 0];

export const WIRE_COLORS = [
  { id: 'red', label: 'Red', hex: '#ef4444' },
  { id: 'black', label: 'Black', hex: '#1e293b' },
  { id: 'yellow', label: 'Yellow', hex: '#eab308' },
  { id: 'green', label: 'Green', hex: '#22c55e' },
  { id: 'blue', label: 'Blue', hex: '#3b82f6' },
  { id: 'orange', label: 'Orange', hex: '#f97316' },
  { id: 'white', label: 'White', hex: '#e2e8f0' },
  { id: 'purple', label: 'Purple', hex: '#a855f7' },
];

export const VALID_ENDPOINT_TYPES = ['uno_pin', 'breadboard_hole', 'component_terminal'];

function addVec3(a, b) {
  return [
    Number((a[0] + b[0]).toFixed(4)),
    Number((a[1] + b[1]).toFixed(4)),
    Number((a[2] + b[2]).toFixed(4)),
  ];
}

/** Stable string key identifying an endpoint (e.g. 'uno_pin:d13', 'breadboard_hole:a1', 'component_terminal:cmp_1:anode') */
export function endpointKey(ep) {
  if (!ep || !ep.type || !ep.id) return null;
  if (ep.type === 'component_terminal') {
    if (!ep.terminalId) return null;
    return `component_terminal:${ep.id}:${ep.terminalId}`;
  }
  return `${ep.type}:${ep.id}`;
}

function wirePairKey(a, b) {
  const ka = endpointKey(a);
  const kb = endpointKey(b);
  if (!ka || !kb) return null;
  return ka < kb ? `${ka}::${kb}` : `${kb}::${ka}`;
}

/**
 * Resolves any supported endpoint to exact world-space [x, y, z] coordinates.
 * Automatically tracks moved/rotated components via placementState.
 */
export function resolveEndpointPosition(
  ep,
  {
    unoPins = [],
    unoOffset = UNO_WORLD_POS,
    breadboard = null,
    breadboardOffset = BREADBOARD_WORLD_POS,
    placementState = null,
  } = {},
) {
  if (!ep || !VALID_ENDPOINT_TYPES.includes(ep.type) || !ep.id) return null;

  if (ep.type === 'uno_pin') {
    const pin = unoPins.find((p) => p.id === ep.id);
    if (!pin || !Array.isArray(pin.position)) return null;
    return addVec3(pin.position, unoOffset);
  }

  if (ep.type === 'breadboard_hole') {
    if (!breadboard) return null;
    const pos = breadboard.getHolePosition(ep.id);
    if (!pos) return null;
    return addVec3(pos, breadboardOffset);
  }

  if (ep.type === 'component_terminal') {
    if (!breadboard || !placementState || !ep.terminalId) return null;
    const inst = placementState.instances.find((i) => i.instanceId === ep.id);
    if (!inst) return null;
    const holeId = inst.terminalHoles?.[ep.terminalId];
    if (!holeId) return null;
    const pos = breadboard.getHolePosition(holeId);
    if (!pos) return null;
    return addVec3(pos, breadboardOffset);
  }

  return null;
}

export function createWireState() {
  return {
    wires: [],
    selectedWireId: null,
    pendingEndpoint: null,
    nextSeq: 1,
  };
}

export function startPendingWire(state, endpoint, context) {
  const pos = resolveEndpointPosition(endpoint, context);
  if (!pos) {
    return { state, error: 'Invalid starting endpoint.' };
  }
  return {
    state: { ...state, pendingEndpoint: { ...endpoint }, selectedWireId: null },
    error: null,
  };
}

export function cancelPendingWire(state) {
  if (!state.pendingEndpoint) return state;
  return { ...state, pendingEndpoint: null };
}

export function addWire(state, from, to, color = '#ef4444', context = {}) {
  const fromPos = resolveEndpointPosition(from, context);
  if (!fromPos) {
    return { state, wire: null, error: 'Invalid source endpoint.' };
  }
  const toPos = resolveEndpointPosition(to, context);
  if (!toPos) {
    return { state, wire: null, error: 'Invalid destination endpoint.' };
  }
  if (endpointKey(from) === endpointKey(to)) {
    return { state, wire: null, error: 'Cannot connect an endpoint to itself.' };
  }

  const pairKey = wirePairKey(from, to);
  const isDuplicate = state.wires.some((w) => wirePairKey(w.from, w.to) === pairKey);
  if (isDuplicate) {
    return { state, wire: null, error: 'A jumper wire already connects these two endpoints.' };
  }

  const id = `wire_${state.nextSeq}`;
  const wire = {
    id,
    from: { ...from },
    to: { ...to },
    color,
    status: 'connected',
  };

  return {
    state: {
      wires: [...state.wires, wire],
      selectedWireId: id,
      pendingEndpoint: null,
      nextSeq: state.nextSeq + 1,
    },
    wire,
    error: null,
  };
}

export function deleteWire(state, wireId) {
  const exists = state.wires.some((w) => w.id === wireId);
  if (!exists) return state;
  return {
    ...state,
    wires: state.wires.filter((w) => w.id !== wireId),
    selectedWireId: state.selectedWireId === wireId ? null : state.selectedWireId,
  };
}

export function selectWire(state, wireId) {
  if (wireId === null) {
    return state.selectedWireId === null ? state : { ...state, selectedWireId: null };
  }
  const exists = state.wires.some((w) => w.id === wireId);
  if (!exists) return state;
  return { ...state, selectedWireId: wireId, pendingEndpoint: null };
}

export function clearAllWires(state) {
  return {
    ...state,
    wires: [],
    selectedWireId: null,
    pendingEndpoint: null,
  };
}

/** Returns a Set of endpointKeys currently connected by at least one wire */
export function getConnectedEndpointKeys(state) {
  const set = new Set();
  for (const w of state.wires) {
    const ka = endpointKey(w.from);
    const kb = endpointKey(w.to);
    if (ka) set.add(ka);
    if (kb) set.add(kb);
  }
  return set;
}
