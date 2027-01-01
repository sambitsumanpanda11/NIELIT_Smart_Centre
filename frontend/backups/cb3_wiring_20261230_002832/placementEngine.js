/**
 * Pure JavaScript Breadboard Component Placement & Rotation Engine
 * - Immutable state updates (never mutates componentCatalog definitions)
 * - Snaps every component terminal to exact breadboard hole coordinates from CB-1
 * - Enforces board boundaries, valid terminal zones, DIP spacing, and collision avoidance
 */

import { BOT_ROWS, TOP_ROWS } from './breadboardModel.js';
import { getComponentDef } from './componentCatalog.js';

const ALL_TERMINAL_ROWS = [...TOP_ROWS, ...BOT_ROWS]; // ['a','b','c','d','e','f','g','h','i','j']

export function normalizeRotation(deg = 0) {
  const rounded = Math.round(Number(deg) / 90) * 90;
  return ((rounded % 360) + 360) % 360;
}

/** Rotates local (colOffset, rowOffset) grid offsets in exact 90-degree CW increments */
export function rotateOffset(colOffset, rowOffset, rotationDeg = 0) {
  const rot = normalizeRotation(rotationDeg);
  const clean = (n) => (n === 0 ? 0 : n);
  if (rot === 90) return { dc: clean(-rowOffset), dr: clean(colOffset) };
  if (rot === 180) return { dc: clean(-colOffset), dr: clean(-rowOffset) };
  if (rot === 270) return { dc: clean(rowOffset), dr: clean(-colOffset) };
  return { dc: clean(colOffset), dr: clean(rowOffset) };
}

/** Computes world-space centroid [x, y, z] across valid breadboard holes (ignores missing IDs) */
export function computeFootprintCenter(breadboard, holeIds) {
  if (!breadboard || !Array.isArray(holeIds) || holeIds.length === 0) return null;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let validCount = 0;
  for (const id of holeIds) {
    const pos = breadboard.getHolePosition(id);
    if (Array.isArray(pos) && pos.length === 3) {
      sx += pos[0];
      sy += pos[1];
      sz += pos[2];
      validCount += 1;
    }
  }
  if (validCount === 0) return null;
  return [
    Number((sx / validCount).toFixed(4)),
    Number((sy / validCount).toFixed(4)),
    Number((sz / validCount).toFixed(4)),
  ];
}

/** Returns true when resolved holes include both top (a–e) and bottom (f–j) terminal banks */
export function spansDipChannel(breadboard, holeIds) {
  if (!breadboard || !Array.isArray(holeIds)) return false;
  let hasTop = false;
  let hasBot = false;
  for (const id of holeIds) {
    const h = breadboard.getHole(id);
    if (!h) continue;
    if (h.zone === 'terminal_top') hasTop = true;
    if (h.zone === 'terminal_bot') hasBot = true;
    if (hasTop && hasBot) return true;
  }
  return false;
}

/**
 * Resolves exact breadboard hole IDs for all terminals of a component placed at anchorHoleId.
 * Returns { valid: true, terminalHoles, position } or { valid: false, reason }.
 */
export function resolvePlacementHoles(breadboard, componentTypeId, anchorHoleId, rotationDeg = 0) {
  const def = getComponentDef(componentTypeId);
  if (!def) {
    return { valid: false, reason: `Unknown component type: ${componentTypeId}` };
  }
  const anchor = breadboard.getHole(anchorHoleId);
  if (!anchor) {
    return { valid: false, reason: `Invalid anchor hole: ${anchorHoleId}` };
  }

  const isSinglePin = def.terminals.length === 1;
  if (isSinglePin) {
    return {
      valid: true,
      rotationDeg: normalizeRotation(rotationDeg),
      terminalHoles: { [def.terminals[0].id]: anchor.id },
      holeIds: [anchor.id],
      position: [...anchor.position],
    };
  }

  // Multi-pin components must be anchored on terminal strips (a..j), not power rails
  if (anchor.zone !== 'terminal_top' && anchor.zone !== 'terminal_bot') {
    return { valid: false, reason: 'Multi-pin components must be placed on terminal strips (a–j).' };
  }

  const anchorRowIdx = ALL_TERMINAL_ROWS.indexOf(anchor.row);
  if (anchorRowIdx === -1) {
    return { valid: false, reason: 'Anchor hole is not on a valid terminal row.' };
  }

  const rot = normalizeRotation(rotationDeg);
  const terminalHoles = {};
  const holeIds = [];

  for (const term of def.terminals) {
    const { dc, dr } = rotateOffset(term.colOffset, term.rowOffset, rot);
    const targetCol = anchor.col + dc;
    const targetRowIdx = anchorRowIdx + dr;

    if (targetCol < 1 || targetCol > breadboard.config.cols) {
      return { valid: false, reason: 'Component extends outside breadboard columns (1–30).' };
    }
    if (targetRowIdx < 0 || targetRowIdx >= ALL_TERMINAL_ROWS.length) {
      return { valid: false, reason: 'Component extends outside terminal rows (a–j).' };
    }

    const targetId = `${ALL_TERMINAL_ROWS[targetRowIdx]}${targetCol}`;
    const targetHole = breadboard.getHole(targetId);
    if (!targetHole) {
      return { valid: false, reason: `Target hole ${targetId} does not exist.` };
    }
    terminalHoles[term.id] = targetId;
    holeIds.push(targetId);
  }

  // Check duplicate hole assignment within same component
  if (new Set(holeIds).size !== holeIds.length) {
    return { valid: false, reason: 'Component terminals map to overlapping holes.' };
  }

  return {
    valid: true,
    rotationDeg: rot,
    terminalHoles,
    holeIds,
    spansDip: spansDipChannel(breadboard, holeIds),
    position: computeFootprintCenter(breadboard, holeIds),
  };
}

/** Collects all holes currently occupied by placed instances (optionally excluding one instanceId) */
export function getOccupiedHoleSet(state, excludeInstanceId = null) {
  const occupied = new Set();
  for (const inst of state.instances) {
    if (inst.instanceId === excludeInstanceId) continue;
    for (const holeId of Object.values(inst.terminalHoles)) {
      occupied.add(holeId);
    }
  }
  return occupied;
}

export function createPlacementState() {
  return {
    instances: [],
    selectedInstanceId: null,
    nextSeq: 1,
  };
}

export function previewPlacement(
  state,
  breadboard,
  componentTypeId,
  anchorHoleId,
  rotationDeg = 0,
  excludeInstanceId = null,
) {
  const resolved = resolvePlacementHoles(breadboard, componentTypeId, anchorHoleId, rotationDeg);
  if (!resolved.valid) return resolved;

  const occupied = getOccupiedHoleSet(state, excludeInstanceId);
  const collidingHole = resolved.holeIds.find((id) => occupied.has(id));
  if (collidingHole) {
    return {
      ...resolved,
      valid: false,
      reason: `Hole ${collidingHole} is already occupied by another component.`,
    };
  }
  return resolved;
}

export function placeComponent(state, breadboard, componentTypeId, anchorHoleId, rotationDeg = 0) {
  const check = previewPlacement(state, breadboard, componentTypeId, anchorHoleId, rotationDeg);
  if (!check.valid) {
    return { state, instance: null, error: check.reason };
  }

  const instanceId = `cmp_${state.nextSeq}`;
  const instance = {
    instanceId,
    componentTypeId,
    anchorHoleId,
    rotationDeg: check.rotationDeg,
    position: check.position,
    terminalHoles: { ...check.terminalHoles },
  };

  return {
    state: {
      instances: [...state.instances, instance],
      selectedInstanceId: instanceId,
      nextSeq: state.nextSeq + 1,
    },
    instance,
    error: null,
  };
}

export function moveComponent(state, breadboard, instanceId, newAnchorHoleId) {
  const existing = state.instances.find((i) => i.instanceId === instanceId);
  if (!existing) {
    return { state, instance: null, error: `Component ${instanceId} not found.` };
  }

  const check = previewPlacement(
    state,
    breadboard,
    existing.componentTypeId,
    newAnchorHoleId,
    existing.rotationDeg,
    instanceId,
  );
  if (!check.valid) {
    return { state, instance: null, error: check.reason };
  }

  const updated = {
    ...existing,
    anchorHoleId: newAnchorHoleId,
    position: check.position,
    terminalHoles: { ...check.terminalHoles },
  };

  return {
    state: {
      ...state,
      instances: state.instances.map((i) => (i.instanceId === instanceId ? updated : i)),
    },
    instance: updated,
    error: null,
  };
}

export function rotateComponent(state, breadboard, instanceId, deltaDeg = 90) {
  const existing = state.instances.find((i) => i.instanceId === instanceId);
  if (!existing) {
    return { state, instance: null, error: `Component ${instanceId} not found.` };
  }

  const nextRot = normalizeRotation(existing.rotationDeg + deltaDeg);
  const check = previewPlacement(
    state,
    breadboard,
    existing.componentTypeId,
    existing.anchorHoleId,
    nextRot,
    instanceId,
  );
  if (!check.valid) {
    return { state, instance: null, error: check.reason };
  }

  const updated = {
    ...existing,
    rotationDeg: nextRot,
    position: check.position,
    terminalHoles: { ...check.terminalHoles },
  };

  return {
    state: {
      ...state,
      instances: state.instances.map((i) => (i.instanceId === instanceId ? updated : i)),
    },
    instance: updated,
    error: null,
  };
}

export function deleteComponent(state, instanceId) {
  const exists = state.instances.some((i) => i.instanceId === instanceId);
  if (!exists) return state;
  return {
    ...state,
    instances: state.instances.filter((i) => i.instanceId !== instanceId),
    selectedInstanceId: state.selectedInstanceId === instanceId ? null : state.selectedInstanceId,
  };
}

export function selectComponent(state, instanceId) {
  if (instanceId === null) {
    return state.selectedInstanceId === null
      ? state
      : { ...state, selectedInstanceId: null };
  }
  const exists = state.instances.some((i) => i.instanceId === instanceId);
  if (!exists) return state;
  return {
    ...state,
    selectedInstanceId: instanceId,
  };
}

export function clearAllComponents(state) {
  return {
    ...state,
    instances: [],
    selectedInstanceId: null,
  };
}
