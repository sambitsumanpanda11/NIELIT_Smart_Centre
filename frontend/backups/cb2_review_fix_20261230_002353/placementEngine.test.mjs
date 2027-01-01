import test from 'node:test';
import assert from 'node:assert/strict';
import { BREADBOARD_400 } from '../breadboardModel.js';
import { COMPONENT_CATALOG } from '../componentCatalog.js';
import {
  clearAllComponents,
  createPlacementState,
  deleteComponent,
  moveComponent,
  placeComponent,
  previewPlacement,
  rotateComponent,
  rotateOffset,
} from '../placementEngine.js';

test('Component placement creates unique IDs and snaps leads to exact breadboard holes', () => {
  let state = createPlacementState();

  const p1 = placeComponent(state, BREADBOARD_400, 'led_red', 'a1', 0);
  assert.equal(p1.error, null);
  assert.equal(p1.instance.instanceId, 'cmp_1');
  assert.deepEqual(p1.instance.terminalHoles, { anode: 'a1', cathode: 'a2' });
  state = p1.state;

  const p2 = placeComponent(state, BREADBOARD_400, 'resistor_220', 'b5', 0);
  assert.equal(p2.error, null);
  assert.equal(p2.instance.instanceId, 'cmp_2');
  assert.deepEqual(p2.instance.terminalHoles, { lead_a: 'b5', lead_b: 'b8' });
  state = p2.state;

  assert.equal(state.instances.length, 2);
  assert.notEqual(p1.instance.instanceId, p2.instance.instanceId);
});

test('90-degree rotations update terminal holes accurately', () => {
  assert.deepEqual(rotateOffset(1, 0, 0), { dc: 1, dr: 0 });
  assert.deepEqual(rotateOffset(1, 0, 90), { dc: 0, dr: 1 });
  assert.deepEqual(rotateOffset(1, 0, 180), { dc: -1, dr: 0 });
  assert.deepEqual(rotateOffset(1, 0, 270), { dc: 0, dr: -1 });

  let state = createPlacementState();
  const res = placeComponent(state, BREADBOARD_400, 'led_green', 'c10', 0);
  state = res.state;
  assert.deepEqual(res.instance.terminalHoles, { anode: 'c10', cathode: 'c11' });

  const rot90 = rotateComponent(state, BREADBOARD_400, res.instance.instanceId, 90);
  assert.equal(rot90.error, null);
  assert.equal(rot90.instance.rotationDeg, 90);
  assert.deepEqual(rot90.instance.terminalHoles, { anode: 'c10', cathode: 'd10' });
});

test('Rejects out-of-bounds, power-rail multi-pin placement, and hole collisions', () => {
  let state = createPlacementState();

  // Out of bounds column 30 -> resistor needs col 33
  const oob = placeComponent(state, BREADBOARD_400, 'resistor_1k', 'a30', 0);
  assert.equal(oob.instance, null);
  assert.ok(oob.error);

  // Power rail multi-pin placement rejected
  const onRail = placeComponent(state, BREADBOARD_400, 'led_blue', 'tp_pos_1', 0);
  assert.equal(onRail.instance, null);
  assert.ok(onRail.error);

  // Valid LED at a5..a6
  state = placeComponent(state, BREADBOARD_400, 'led_blue', 'a5', 0).state;

  // Collision at a6 rejected
  const collide = previewPlacement(state, BREADBOARD_400, 'led_red', 'a6', 0);
  assert.equal(collide.valid, false);
  assert.ok(collide.reason.includes('occupied'));
});

test('Moving, deleting, clearing, and catalog immutability work correctly', () => {
  const catalogBefore = JSON.stringify(COMPONENT_CATALOG);

  let state = createPlacementState();
  const p = placeComponent(state, BREADBOARD_400, 'push_button', 'e12', 0);
  assert.equal(p.error, null);
  // Push button cleanly spans DIP channel e..g
  assert.deepEqual(p.instance.terminalHoles, {
    pin_1a: 'e12',
    pin_1b: 'e14',
    pin_2a: 'g12',
    pin_2b: 'g14',
  });
  state = p.state;

  // Move to e20
  const moved = moveComponent(state, BREADBOARD_400, p.instance.instanceId, 'e20');
  assert.equal(moved.error, null);
  assert.equal(moved.instance.terminalHoles.pin_1a, 'e20');
  state = moved.state;

  // Delete
  state = deleteComponent(state, p.instance.instanceId);
  assert.equal(state.instances.length, 0);
  assert.equal(state.selectedInstanceId, null);

  // Clear all
  state = placeComponent(state, BREADBOARD_400, 'piezo_buzzer', 'a1', 0).state;
  state = placeComponent(state, BREADBOARD_400, 'potentiometer_10k', 'b10', 0).state;
  assert.equal(state.instances.length, 2);
  state = clearAllComponents(state);
  assert.equal(state.instances.length, 0);

  // Catalog remained 100% immutable
  assert.equal(JSON.stringify(COMPONENT_CATALOG), catalogBefore);
});
