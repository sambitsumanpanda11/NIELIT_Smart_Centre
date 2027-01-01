import test from 'node:test';
import assert from 'node:assert/strict';
import { UNO_PINS } from '../../ArduinoUnoData.js';
import { BREADBOARD_400 } from '../breadboardModel.js';
import { createPlacementState, moveComponent, placeComponent } from '../placementEngine.js';
import {
  BREADBOARD_WORLD_POS,
  UNO_WORLD_POS,
  addWire,
  cancelPendingWire,
  clearAllWires,
  createWireState,
  deleteWire,
  endpointKey,
  getConnectedEndpointKeys,
  resolveEndpointPosition,
  selectWire,
  startPendingWire,
} from '../wireEngine.js';

function makeCtx(placementState = createPlacementState()) {
  return {
    unoPins: UNO_PINS,
    unoOffset: UNO_WORLD_POS,
    breadboard: BREADBOARD_400,
    breadboardOffset: BREADBOARD_WORLD_POS,
    placementState,
  };
}

test('Arduino pin and breadboard hole endpoints resolve to non-overlapping world positions', () => {
  const ctx = makeCtx();
  const d13Pos = resolveEndpointPosition({ type: 'uno_pin', id: 'd13' }, ctx);
  const a1Pos = resolveEndpointPosition({ type: 'breadboard_hole', id: 'a1' }, ctx);

  assert.ok(d13Pos && a1Pos);
  // Uno sits strictly left of X=0; breadboard sits strictly right of X=0
  assert.ok(d13Pos[0] < 0);
  assert.ok(a1Pos[0] > 0);
  assert.equal(resolveEndpointPosition({ type: 'uno_pin', id: 'no_pin' }, ctx), null);
  assert.equal(resolveEndpointPosition({ type: 'breadboard_hole', id: 'z99' }, ctx), null);
});

test('Wire creation, multiple independent wires, duplicate & invalid rejection work cleanly', () => {
  const ctx = makeCtx();
  let state = createWireState();

  // Valid wire: D13 -> a1
  const w1 = addWire(
    state,
    { type: 'uno_pin', id: 'd13' },
    { type: 'breadboard_hole', id: 'a1' },
    '#ef4444',
    ctx,
  );
  assert.equal(w1.error, null);
  assert.equal(w1.wire.id, 'wire_1');
  assert.equal(w1.wire.status, 'connected');
  state = w1.state;

  // Duplicate reversed wire rejected without mutating state
  const dup = addWire(
    state,
    { type: 'breadboard_hole', id: 'a1' },
    { type: 'uno_pin', id: 'd13' },
    '#3b82f6',
    ctx,
  );
  assert.equal(dup.wire, null);
  assert.equal(dup.state, state);
  assert.ok(dup.error.includes('already connects'));

  // Self-loop rejected
  const self = addWire(
    state,
    { type: 'uno_pin', id: 'd9' },
    { type: 'uno_pin', id: 'd9' },
    '#22c55e',
    ctx,
  );
  assert.equal(self.wire, null);
  assert.ok(self.error);

  // Invalid endpoint rejected
  const invalid = addWire(
    state,
    { type: 'uno_pin', id: 'bad' },
    { type: 'breadboard_hole', id: 'a2' },
    '#eab308',
    ctx,
  );
  assert.equal(invalid.wire, null);
  assert.ok(invalid.error);

  // Second independent wire: GND -> tp_neg_1
  const w2 = addWire(
    state,
    { type: 'uno_pin', id: 'pwr_gnd1' },
    { type: 'breadboard_hole', id: 'tp_neg_1' },
    '#1e293b',
    ctx,
  );
  assert.equal(w2.error, null);
  assert.equal(w2.wire.id, 'wire_2');
  state = w2.state;

  assert.equal(state.wires.length, 2);
  const connected = getConnectedEndpointKeys(state);
  assert.equal(connected.has(endpointKey({ type: 'uno_pin', id: 'd13' })), true);
  assert.equal(connected.has(endpointKey({ type: 'breadboard_hole', id: 'tp_neg_1' })), true);
});

test('Pending wire, selection, deletion, and clear maintain immutable state', () => {
  const ctx = makeCtx();
  let state = createWireState();

  const started = startPendingWire(state, { type: 'uno_pin', id: 'd9' }, ctx);
  assert.equal(started.error, null);
  assert.deepEqual(started.state.pendingEndpoint, { type: 'uno_pin', id: 'd9' });
  state = cancelPendingWire(started.state);
  assert.equal(state.pendingEndpoint, null);

  state = addWire(state, { type: 'uno_pin', id: 'd9' }, { type: 'breadboard_hole', id: 'b4' }, '#22c55e', ctx).state;
  const unchanged = selectWire(state, 'wire_999');
  assert.equal(unchanged, state);

  state = deleteWire(state, 'wire_1');
  assert.equal(state.wires.length, 0);
  assert.equal(state.selectedWireId, null);

  state = addWire(state, { type: 'uno_pin', id: 'd2' }, { type: 'breadboard_hole', id: 'c2' }, '#f97316', ctx).state;
  state = clearAllWires(state);
  assert.equal(state.wires.length, 0);
});

test('Component terminal wire endpoints update automatically when a component moves', () => {
  let placement = createPlacementState();
  const placed = placeComponent(placement, BREADBOARD_400, 'led_red', 'a5', 0);
  placement = placed.state;

  const termEp = { type: 'component_terminal', id: placed.instance.instanceId, terminalId: 'anode' };
  const before = resolveEndpointPosition(termEp, makeCtx(placement));
  assert.ok(before);

  const moved = moveComponent(placement, BREADBOARD_400, placed.instance.instanceId, 'a10');
  placement = moved.state;

  const after = resolveEndpointPosition(termEp, makeCtx(placement));
  assert.ok(after);
  assert.ok(after[0] > before[0] + 1.0, `Expected X coordinate to shift by 5 columns, got ${before[0]} -> ${after[0]}`);
});
