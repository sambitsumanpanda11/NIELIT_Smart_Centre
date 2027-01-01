import test from 'node:test';
import assert from 'node:assert/strict';
import { BREADBOARD_400 } from '../breadboardModel.js';
import { COMPONENT_CATALOG } from '../componentCatalog.js';
import {
  clearAllComponents,
  computeFootprintCenter,
  createPlacementState,
  deleteComponent,
  moveComponent,
  placeComponent,
  previewPlacement,
  rotateComponent,
  rotateOffset,
  selectComponent,
  spansDipChannel,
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
  // Push button cleanly spans DIP channel e..g; internally linked pairs cross the channel
  assert.deepEqual(p.instance.terminalHoles, {
    pin_1a: 'e12',
    pin_1b: 'g12',
    pin_2a: 'e14',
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

test('All four rotations (0, 90, 180, 270) compute exact terminal coordinates', () => {
  const base = createPlacementState();

  const r0 = placeComponent(base, BREADBOARD_400, 'potentiometer_10k', 'c10', 0);
  assert.deepEqual(r0.instance.terminalHoles, { vcc: 'c10', wiper: 'c11', gnd: 'c12' });

  const r90 = rotateComponent(r0.state, BREADBOARD_400, r0.instance.instanceId, 90);
  assert.deepEqual(r90.instance.terminalHoles, { vcc: 'c10', wiper: 'd10', gnd: 'e10' });

  const r180 = rotateComponent(r90.state, BREADBOARD_400, r0.instance.instanceId, 90);
  assert.deepEqual(r180.instance.terminalHoles, { vcc: 'c10', wiper: 'c9', gnd: 'c8' });

  const r270 = rotateComponent(r180.state, BREADBOARD_400, r0.instance.instanceId, 90);
  assert.deepEqual(r270.instance.terminalHoles, { vcc: 'c10', wiper: 'b10', gnd: 'a10' });
});

test('DIP channel detection and single-pin placement rules behave accurately', () => {
  assert.equal(spansDipChannel(BREADBOARD_400, ['e12', 'g12']), true);
  assert.equal(spansDipChannel(BREADBOARD_400, ['a1', 'e1']), false);

  // Push button placed across e..g spans DIP channel
  const btn = previewPlacement(createPlacementState(), BREADBOARD_400, 'push_button', 'e12', 0);
  assert.equal(btn.valid, true);
  assert.equal(btn.spansDip, true);

  // Single-pin jumper endpoint allowed on both power rail and terminal strip
  const railPin = placeComponent(createPlacementState(), BREADBOARD_400, 'jumper_endpoint', 'tp_pos_1', 0);
  assert.equal(railPin.error, null);
  assert.deepEqual(railPin.instance.terminalHoles, { tip: 'tp_pos_1' });

  const termPin = placeComponent(railPin.state, BREADBOARD_400, 'jumper_endpoint', 'd5', 0);
  assert.equal(termPin.error, null);
  assert.deepEqual(termPin.instance.terminalHoles, { tip: 'd5' });
});

test('computeFootprintCenter and selectComponent handle missing/invalid IDs safely', () => {
  assert.equal(computeFootprintCenter(BREADBOARD_400, []), null);
  assert.equal(computeFootprintCenter(BREADBOARD_400, ['no_such_hole', 'bad_id']), null);

  const a1Pos = BREADBOARD_400.getHolePosition('a1');
  const mixed = computeFootprintCenter(BREADBOARD_400, ['a1', 'no_such_hole']);
  assert.deepEqual(mixed, a1Pos);

  let state = createPlacementState();
  state = placeComponent(state, BREADBOARD_400, 'led_red', 'a1', 0).state;
  assert.equal(state.selectedInstanceId, 'cmp_1');

  // Selecting nonexistent ID must return unchanged state
  const unchanged = selectComponent(state, 'cmp_999');
  assert.equal(unchanged, state);
  assert.equal(unchanged.selectedInstanceId, 'cmp_1');

  // Clearing selection with null works
  const cleared = selectComponent(state, null);
  assert.equal(cleared.selectedInstanceId, null);
});

test('Failed move or rotate leaves placement state unchanged and immutable', () => {
  let state = createPlacementState();
  const a = placeComponent(state, BREADBOARD_400, 'led_red', 'a1', 0);
  state = a.state;
  const b = placeComponent(state, BREADBOARD_400, 'led_green', 'a3', 0);
  state = b.state;

  // Moving cmp_1 onto occupied a3 must fail and leave state unchanged
  const badMove = moveComponent(state, BREADBOARD_400, 'cmp_1', 'a3');
  assert.equal(badMove.instance, null);
  assert.equal(badMove.state, state);

  // Rotating cmp_1 into row above 'a' (270 deg) must fail and leave state unchanged
  const badRot = rotateComponent(state, BREADBOARD_400, 'cmp_1', 270);
  assert.equal(badRot.instance, null);
  assert.equal(badRot.state, state);
});

test('Push-button internal leg pairing (pin_1a-pin_1b & pin_2a-pin_2b) holds across all 4 rotations', () => {
  const base = createPlacementState();
  const placed = placeComponent(base, BREADBOARD_400, 'push_button', 'e10', 0);
  assert.deepEqual(placed.instance.terminalHoles, {
    pin_1a: 'e10',
    pin_1b: 'g10',
    pin_2a: 'e12',
    pin_2b: 'g12',
  });

  const rot90 = rotateComponent(placed.state, BREADBOARD_400, placed.instance.instanceId, 90);
  assert.equal(rot90.error, null);
  assert.deepEqual(rot90.instance.terminalHoles, {
    pin_1a: 'e10',
    pin_1b: 'e8',
    pin_2a: 'g10',
    pin_2b: 'g8',
  });

  const rot180 = rotateComponent(rot90.state, BREADBOARD_400, placed.instance.instanceId, 90);
  assert.equal(rot180.error, null);
  assert.deepEqual(rot180.instance.terminalHoles, {
    pin_1a: 'e10',
    pin_1b: 'c10',
    pin_2a: 'e8',
    pin_2b: 'c8',
  });

  const rot270 = rotateComponent(rot180.state, BREADBOARD_400, placed.instance.instanceId, 90);
  assert.equal(rot270.error, null);
  assert.deepEqual(rot270.instance.terminalHoles, {
    pin_1a: 'e10',
    pin_1b: 'e12',
    pin_2a: 'c10',
    pin_2b: 'c12',
  });
});
