import test from 'node:test';
import assert from 'node:assert/strict';
import { UNO_PINS } from '../../ArduinoUnoData.js';
import { BREADBOARD_400 } from '../breadboardModel.js';
import { createPlacementState, placeComponent, rotateComponent } from '../placementEngine.js';
import { BREADBOARD_WORLD_POS, UNO_WORLD_POS, addWire, createWireState } from '../wireEngine.js';
import { evaluateCircuit } from '../circuitSimulator.js';
import { validateCircuit } from '../electricalValidator.js';

const ctx = (ps) => ({
  unoPins: UNO_PINS,
  unoOffset: UNO_WORLD_POS,
  breadboard: BREADBOARD_400,
  breadboardOffset: BREADBOARD_WORLD_POS,
  placementState: ps,
});
const wire = (ws, ps, from, to) => addWire(ws, from, to, '#ef4444', ctx(ps)).state;

test('Active-high LED with series resistor responds to HIGH, LOW, and PWM', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'a1', 0).state; // a1..a4
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'b4', 0).state;      // b4(A)..b5(K)
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd9' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e5' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const high = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d9: 'output_high' } });
  assert.equal(high.status, 'ok');
  assert.equal(high.accuracy, 'Simulated');
  assert.equal(high.ledStates.cmp_2.on, true);
  assert.equal(high.ledStates.cmp_2.brightness, 1);

  const low = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d9: 'output_low' } });
  assert.equal(low.ledStates.cmp_2.on, false);
  assert.equal(low.ledStates.cmp_2.brightness, 0);

  const pwm = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d9: 'pwm' }, pwmValues: { d9: 128 } });
  assert.equal(pwm.ledStates.cmp_2.on, true);
  assert.ok(pwm.ledStates.cmp_2.brightness > 0.48 && pwm.ledStates.cmp_2.brightness < 0.52);
});

test('Active-low LED (5V -> R -> LED -> D9) lights when D9 is LOW and dims inverted with PWM', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'a1', 0).state; // a1..a4
  ps = placeComponent(ps, BREADBOARD_400, 'led_green', 'b4', 0).state;    // b4(A)..b5(K)
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e5' }, { type: 'uno_pin', id: 'd9' });

  const low = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d9: 'output_low' } });
  assert.equal(low.ledStates.cmp_2.on, true);
  assert.equal(low.ledStates.cmp_2.brightness, 1);

  const high = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d9: 'output_high' } });
  assert.equal(high.ledStates.cmp_2.on, false);

  const pwm = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d9: 'pwm' }, pwmValues: { d9: 64 } });
  assert.equal(pwm.ledStates.cmp_2.on, true);
  // Active-low: 64/255 ≈ 0.251 HIGH => ≈ 0.749 LOW brightness
  assert.ok(pwm.ledStates.cmp_2.brightness > 0.73 && pwm.ledStates.cmp_2.brightness < 0.77);
});

test('LED without resistor reports overcurrent_risk (not normally lit); reversed LED stays off without blocking', () => {
  // No resistor
  let ps1 = createPlacementState();
  ps1 = placeComponent(ps1, BREADBOARD_400, 'led_red', 'a1', 0).state;
  let ws1 = createWireState();
  ws1 = wire(ws1, ps1, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e1' });
  ws1 = wire(ws1, ps1, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e2' });
  const r1 = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps1, wireState: ws1 });
  assert.equal(r1.blocked, false);
  assert.equal(r1.ledStates.cmp_1.overcurrentRisk, true);
  assert.equal(r1.ledStates.cmp_1.on, false);
  assert.equal(r1.ledStates.cmp_1.status, 'overcurrent_risk');

  // Reversed LED with resistor
  let ps2 = createPlacementState();
  ps2 = placeComponent(ps2, BREADBOARD_400, 'resistor_220', 'a1', 0).state;
  ps2 = placeComponent(ps2, BREADBOARD_400, 'led_blue', 'b4', 0).state;
  let ws2 = createWireState();
  ws2 = wire(ws2, ps2, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e1' });
  ws2 = wire(ws2, ps2, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e5' });
  const r2 = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps2, wireState: ws2 });
  assert.equal(r2.blocked, false);
  assert.equal(r2.ledStates.cmp_2.reversed, true);
  assert.equal(r2.ledStates.cmp_2.on, false);
  assert.equal(r2.ledStates.cmp_2.status, 'reversed');
});

test('Push button released vs pressed toggles INPUT_PULLUP D2 HIGH -> LOW, and blocks dynamic OUTPUT short', () => {
  // Valid INPUT_PULLUP button
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'push_button', 'e10', 0).state;
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd2' }, { type: 'breadboard_hole', id: 'a10' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'j12' });

  const released = evaluateCircuit({
    breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d2: 'input_pullup' }, pressedButtons: { cmp_1: false },
  });
  assert.equal(released.blocked, false);
  assert.equal(released.gpioReadings.d2.state, 'HIGH');

  const pressed = evaluateCircuit({
    breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d2: 'input_pullup' }, pressedButtons: { cmp_1: true },
  });
  assert.equal(pressed.blocked, false);
  assert.equal(pressed.gpioReadings.d2.state, 'LOW');

  // Dynamic short when D2 is configured as OUTPUT_HIGH and button is PRESSED
  const shorted = evaluateCircuit({
    breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d2: 'output_high' }, pressedButtons: { cmp_1: true },
  });
  assert.equal(shorted.blocked, true);
  assert.ok(shorted.blockedReasons.some((r) => r.code === 'GPIO_OUTPUT_SHORT'));
});

test('Potentiometer derives wiper voltage from actual end nets (5V, 3.3V, swapped, floating) with 5V ADC ref', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'potentiometer_10k', 'a10', 0).state; // a10(vcc), a11(wiper), a12(gnd)

  // Normal 5V / GND
  let ws5 = createWireState();
  ws5 = wire(ws5, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e10' });
  ws5 = wire(ws5, ps, { type: 'uno_pin', id: 'a0' }, { type: 'breadboard_hole', id: 'e11' });
  ws5 = wire(ws5, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e12' });
  const r5 = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws5, potPositions: { cmp_1: 0.5 } });
  assert.equal(r5.analogReadings.a0.voltage, 2.5);
  assert.equal(r5.analogReadings.a0.adc, 512);

  // 3.3V / GND with 5V ADC ref
  let ws33 = createWireState();
  ws33 = wire(ws33, ps, { type: 'uno_pin', id: 'pwr_3v3' }, { type: 'breadboard_hole', id: 'e10' });
  ws33 = wire(ws33, ps, { type: 'uno_pin', id: 'a0' }, { type: 'breadboard_hole', id: 'e11' });
  ws33 = wire(ws33, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e12' });
  const r33 = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws33, potPositions: { cmp_1: 1.0 } });
  assert.equal(r33.analogReadings.a0.voltage, 3.3);
  assert.equal(r33.analogReadings.a0.adc, Math.round((3.3 / 5.0) * 1023));

  // Swapped GND / 5V
  let wsSwap = createWireState();
  wsSwap = wire(wsSwap, ps, { type: 'uno_pin', id: 'pwr_gnd1' }, { type: 'breadboard_hole', id: 'e10' });
  wsSwap = wire(wsSwap, ps, { type: 'uno_pin', id: 'a0' }, { type: 'breadboard_hole', id: 'e11' });
  wsSwap = wire(wsSwap, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e12' });
  const rSwap = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: wsSwap, potPositions: { cmp_1: 0.0 } });
  assert.equal(rSwap.analogReadings.a0.voltage, 5);
  assert.equal(rSwap.analogReadings.a0.adc, 1023);

  // Floating end
  let wsFloat = createWireState();
  wsFloat = wire(wsFloat, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e10' });
  wsFloat = wire(wsFloat, ps, { type: 'uno_pin', id: 'a0' }, { type: 'breadboard_hole', id: 'e11' });
  const rFloat = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: wsFloat, potPositions: { cmp_1: 0.5 } });
  assert.equal(rFloat.potStates.cmp_1.floating, true);
  assert.equal(rFloat.analogReadings.a0.floating, true);
});

test('Undriven INPUT pin reports FLOATING and state is never mutated', () => {
  const ps = placeComponent(createPlacementState(), BREADBOARD_400, 'led_red', 'a1', 0).state;
  const ws = createWireState();
  const psBefore = JSON.stringify(ps);
  const wsBefore = JSON.stringify(ws);

  const res = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d7: 'input' } });
  assert.equal(res.gpioReadings.d7.state, 'FLOATING');
  assert.equal(res.gpioReadings.d7.floating, true);
  assert.equal(JSON.stringify(ps), psBefore);
  assert.equal(JSON.stringify(ws), wsBefore);
});

// --- CB-5a Fix 1 & Fix 2 Regression Tests ---

test('Fix 1a: INPUT with 10k pull-down to GND + button to 5V reads LOW released, HIGH pressed (direct overrides resistor)', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'push_button', 'e10', 0).state;  // S1=e10/g10, S2=e12/g12
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_10k', 'a10', 0).state; // a10..a13
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd2' }, { type: 'breadboard_hole', id: 'b10' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e13' }, { type: 'uno_pin', id: 'pwr_gnd1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'j12' }, { type: 'uno_pin', id: 'pwr_5v' });

  const rel = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d2: 'input' }, pressedButtons: { cmp_1: false } });
  assert.equal(rel.gpioReadings.d2.state, 'LOW');
  assert.equal(rel.gpioReadings.d2.floating, false);

  const prs = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d2: 'input' }, pressedButtons: { cmp_1: true } });
  assert.equal(prs.gpioReadings.d2.state, 'HIGH');
});

test('Fix 1b: INPUT_PULLUP with external 10k to GND reads LOW', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_10k', 'a1', 0).state; // a1..a4
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd2' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e4' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const res = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { d2: 'input_pullup' } });
  assert.equal(res.gpioReadings.d2.state, 'LOW');
  assert.equal(res.gpioReadings.d2.voltage, 0);
});

test('Fix 1c: External resistors to both 5V and GND report INDETERMINATE on both digital and analog pins', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_10k', 'a1', 0).state; // a1..a4 (5V)
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_10k', 'a5', 0).state; // a5..a8 (GND)
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'a0' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e1' }, { type: 'breadboard_hole', id: 'e5' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e4' }, { type: 'uno_pin', id: 'pwr_5v' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e8' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const res = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws, pinModes: { a0: 'input' } });
  assert.equal(res.gpioReadings.a0.state, 'INDETERMINATE');
  assert.equal(res.gpioReadings.a0.indeterminate, true);
  assert.equal(res.analogReadings.a0.indeterminate, true);
  assert.equal(res.analogReadings.a0.adc, null);
});

test('Fix 2a: Red + Blue LEDs sharing one resistor: Red lit, Blue off, BOTH flagged shared', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'a1', 0).state;
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'b4', 0).state;
  ps = placeComponent(ps, BREADBOARD_400, 'led_blue', 'c4', 0).state;
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e5' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const res = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.ledStates.cmp_2.on, true);
  assert.equal(res.ledStates.cmp_2.sharedResistor, true);
  assert.equal(res.ledStates.cmp_2.status, 'shared_resistor');
  assert.equal(res.ledStates.cmp_3.on, false);
  assert.equal(res.ledStates.cmp_3.sharedResistor, true);
  assert.equal(res.ledStates.cmp_3.status, 'shared_resistor');
});

test('Fix 2b: Two LEDs of the SAME colour sharing one resistor: BOTH lit and BOTH marked shared', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'a1', 0).state;
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'b4', 0).state;
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'c4', 0).state;
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'pwr_5v' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e5' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const res = evaluateCircuit({ breadboard: BREADBOARD_400, placementState: ps, wireState: ws });
  assert.equal(res.ledStates.cmp_2.on, true);
  assert.equal(res.ledStates.cmp_2.sharedResistor, true);
  assert.equal(res.ledStates.cmp_3.on, true);
  assert.equal(res.ledStates.cmp_3.sharedResistor, true);
});

test('Fix 2c: LEDs on separate pins with one common cathode resistor, lit ONE at a time, show as normal', () => {
  let ps = createPlacementState();
  ps = placeComponent(ps, BREADBOARD_400, 'led_red', 'a1', 0).state;       // a1(A), a2(K)
  ps = placeComponent(ps, BREADBOARD_400, 'led_blue', 'a10', 0).state;     // a10(A), a11(K)
  ps = placeComponent(ps, BREADBOARD_400, 'resistor_220', 'b2', 0).state;  // b2..b5
  let ws = createWireState();
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd8' }, { type: 'breadboard_hole', id: 'e1' });
  ws = wire(ws, ps, { type: 'uno_pin', id: 'd9' }, { type: 'breadboard_hole', id: 'e10' });
  // Share common cathode node (col 2) across to blue cathode (col 11)
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e2' }, { type: 'breadboard_hole', id: 'e11' });
  ws = wire(ws, ps, { type: 'breadboard_hole', id: 'e5' }, { type: 'uno_pin', id: 'pwr_gnd1' });

  const res = evaluateCircuit({
    breadboard: BREADBOARD_400,
    placementState: ps,
    wireState: ws,
    pinModes: { d8: 'output_high', d9: 'output_low' },
  });
  assert.equal(res.ledStates.cmp_1.on, true);
  assert.equal(res.ledStates.cmp_1.sharedResistor, false);
  assert.equal(res.ledStates.cmp_1.status, 'lit');
  assert.equal(res.ledStates.cmp_2.on, false);
});

test('Button rotated 270 deg at e10 (pin_1a=e10, pin_2a=c10 same strip) raises BUTTON_SIDES_SHORTED', () => {
  const placed = placeComponent(createPlacementState(), BREADBOARD_400, 'push_button', 'e10', 0);
  const rot = rotateComponent(placed.state, BREADBOARD_400, placed.instance.instanceId, 270);
  assert.equal(rot.error, null);
  assert.equal(rot.instance.terminalHoles.pin_1a, 'e10');
  assert.equal(rot.instance.terminalHoles.pin_2a, 'c10');

  const res = validateCircuit({ breadboard: BREADBOARD_400, placementState: rot.state });
  assert.equal(res.isValid, false);
  assert.ok(res.errors.some((e) => e.code === 'BUTTON_SIDES_SHORTED'));
});
