import test from 'node:test';
import assert from 'node:assert/strict';
import { UNO_PINS } from '../../ArduinoUnoData.js';
import { BREADBOARD_400 } from '../breadboardModel.js';
import { createPlacementState, placeComponent } from '../placementEngine.js';
import {
  BREADBOARD_WORLD_POS,
  UNO_WORLD_POS,
  addWire,
  createWireState,
} from '../wireEngine.js';
import { validateCircuit } from '../electricalValidator.js';

function makeCtx(placementState) {
  return {
    unoPins: UNO_PINS,
    unoOffset: UNO_WORLD_POS,
    breadboard: BREADBOARD_400,
    breadboardOffset: BREADBOARD_WORLD_POS,
    placementState,
  };
}

function wire(ws, ps, from, to, color = '#ef4444') {
  const res = addWire(ws, from, to, color, makeCtx(ps));
  assert.equal(res.error, null, `Failed to wire ${JSON.stringify(from)} -> ${JSON.stringify(to)}: ${res.error}`);
  return res.state;
}

const codes = (result) => [
  ...result.errors.map((i) => i.code),
  ...result.warnings.map((i) => i.code),
  ...result.info.map((i) => i.code),
];

test('1. Empty circuit returns valid with EMPTY_CIRCUIT info', () => {
  const res = validateCircuit({ breadboard: BREADBOARD_400 });
  assert.equal(res.isValid, true);
  assert.equal(res.errors.length, 0);
  assert.ok(codes(res).includes('EMPTY_CIRCUIT'));
});

test('2. Unconnected LED emits COMPONENT_UNCONNECTED warning (not error)', () => {
  const ps = placeComponent(createPlacementState(), BREADBOARD_400, 'led_red', 'a1', 0).state;
  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps });
  assert.equal(res.isValid, true);
  assert.ok(res.warnings.some((w) => w.code === 'COMPONENT_UNCONNECTED' && w.componentIds.includes('cmp_1')));
});

test('3. Correctly oriented LED with series resistor passes with zero errors', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'a1', 0).state; // a1..a4
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'b4', 0).state;      // b4(A)..b5(K)
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd13' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e5' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
});

test('4. Reversed LED polarity raises LED_REVERSED_POLARITY error', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'a1', 0).state; // a1(A), a2(K)
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd13' }, { type: 'breadboard_hole', id: 'e2' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, false);
  assert.ok(res.errors.some((e) => e.code === 'LED_REVERSED_POLARITY' && e.componentIds.includes('cmp_1')));
});

test('5. LED without current-limiting resistor raises LED_MISSING_RESISTOR', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'led_green', 'a1', 0).state; // a1(A), a2(K)
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd13' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e2' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, false);
  assert.ok(res.errors.some((e) => e.code === 'LED_MISSING_RESISTOR' && e.componentIds.includes('cmp_1')));
});

test('6. Resistor bypassed by parallel wire raises RESISTOR_BYPASSED warning', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_1k', 'a1', 0).state; // a1..a4
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e1' }, { type: 'breadboard_hole', id: 'e4' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.ok(res.warnings.some((w) => w.code === 'RESISTOR_BYPASSED' && w.componentIds.includes('cmp_1')));
});

test('7. Direct 5V-to-GND short raises SHORT_POWER_TO_GND error', () => {
  const ps = createPlacementState();
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'tp_pos_1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'tp_pos_2' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, false);
  assert.ok(res.errors.some((e) => e.code === 'SHORT_POWER_TO_GND'));
});

test('8. Correctly connected power rails pass with zero errors', () => {
  const ps = createPlacementState();
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'tp_pos_1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'tp_neg_1' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, true);
  assert.equal(res.errors.length, 0);
});

test('9. Independent unconnected top and bottom power rails emit POWER_RAILS_INDEPENDENT info', () => {
  const ps = createPlacementState();
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'tp_pos_1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_3v3' }, { type: 'breadboard_hole', id: 'bp_pos_1' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, true); // no short because rails are independent!
  assert.ok(res.info.some((i) => i.code === 'POWER_RAILS_INDEPENDENT'));
});

test('10. Breadboard terminal-strip connectivity recognized (a1..e1)', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'a1', 0).state; // a1..a4
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd13' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e4' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, true);
  assert.equal(res.warnings.length, 0);
});

test('11. Disconnected breadboard rows across DIP channel stay isolated', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'e1', 0).state; // e1..e2
  let ws = createWireState();
  // Wire on f1 (across DIP channel from e1) does NOT connect to LED on e1
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd13' }, { type: 'breadboard_hole', id: 'f1' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.ok(res.warnings.some((w) => w.code === 'COMPONENT_UNCONNECTED' && w.componentIds.includes('cmp_1')));
});

test('12. Push-button terminal connectivity flags incomplete vs valid DIP-straddling button', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'push_button', 'e10', 0).state; // e10/e12 & g10/g12
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd2' }, { type: 'breadboard_hole', id: 'a10' });

  const inc = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.ok(inc.warnings.some((w) => w.code === 'BUTTON_INCOMPLETE'));

  // Connect opposite side (j10) to GND
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'j10' }, { type: 'uno_pin', id: 'pwr_gnd1' });
  const ok = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(ok.isValid, true);
  assert.ok(!codes(ok).includes('BUTTON_INCOMPLETE'));
});

test('13. Potentiometer detects missing wiper and passes when VCC/wiper/GND wired', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'potentiometer_10k', 'a10', 0).state; // a10(vcc), a11(wiper), a12(gnd)
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e10' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e12' });

  const miss = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.ok(miss.warnings.some((w) => w.code === 'POT_MISSING_WIPER'));

  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e11' }, { type: 'uno_pin', id: 'a0' });
  const ok = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(ok.isValid, true);
  assert.equal(ok.warnings.length, 0);
});

test('14. Conflicting Arduino GPIO output connections flagged', () => {
  const ps = createPlacementState();
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd8' }, { type: 'breadboard_hole', id: 'a1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd9' }, { type: 'breadboard_hole', id: 'e1' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.ok(res.warnings.some((w) => w.code === 'MULTIPLE_GPIO_SHORTED'));
});

test('15. Multiple independent circuit faults reported simultaneously without duplicates', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'a1', 0).state;     // cmp_1 missing resistor
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_1k', 'a10', 0).state; // cmp_2 bypassed
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd13' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e2' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e10' }, { type: 'breadboard_hole', id: 'e13' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, false);
  assert.ok(res.errors.some((e) => e.code === 'LED_MISSING_RESISTOR'));
  assert.ok(res.warnings.some((w) => w.code === 'RESISTOR_BYPASSED'));
});

test('16. Valid multi-component circuit reports isValid=true and zero errors', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'a1', 0).state;
  ps = placeComponent(ps, BREADBOARD_400, 'led_blue', 'b4', 0).state;
  ps = placeComponent(ps, BREADBOARD_400, 'potentiometer_10k', 'a15', 0).state;
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd9' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e5' }, { type: 'uno_pin', id: 'pwr_gnd1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e15' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'a0' }, { type: 'breadboard_hole', id: 'e16' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd2' }, { type: 'breadboard_hole', id: 'e17' });

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.isValid, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.checkedComponents, 3);
  assert.ok(res.checkedNets > 0);
});
