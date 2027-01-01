import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BREADBOARD_400,
  DEFAULT_BREADBOARD_CONFIG,
  createBreadboardModel,
} from '../breadboardModel.js';
import { COMPONENT_LIST, getComponentDef } from '../componentCatalog.js';
import { buildCircuitNetlist } from '../circuitNetlist.js';

test('Breadboard has exactly 400 unique holes with accurate 2.54 mm pitch', () => {
  assert.equal(BREADBOARD_400.holes.length, 400);
  const ids = new Set(BREADBOARD_400.holes.map((h) => h.id));
  assert.equal(ids.size, 400);

  // Adjacent terminal columns spaced by exact pitch (0.254 units = 2.54 mm)
  const a1 = BREADBOARD_400.getHole('a1');
  const a2 = BREADBOARD_400.getHole('a2');
  assert.ok(a1 && a2);
  assert.ok(Math.abs(a2.position[0] - a1.position[0] - DEFAULT_BREADBOARD_CONFIG.pitch) < 0.0005);

  // Adjacent rows in same bank spaced by exact pitch
  const b1 = BREADBOARD_400.getHole('b1');
  assert.ok(Math.abs(b1.position[2] - a1.position[2] - DEFAULT_BREADBOARD_CONFIG.pitch) < 0.0005);
});

test('5-hole terminal strips connect vertically and remain isolated across DIP channel', () => {
  const net = buildCircuitNetlist({ breadboard: BREADBOARD_400 });

  // Top bank column 1: a1..e1 connected
  assert.equal(net.areConnected('a1', 'e1'), true);
  assert.equal(net.areConnected('b1', 'd1'), true);
  // Different columns isolated
  assert.equal(net.areConnected('a1', 'a2'), false);

  // Bottom bank column 1: f1..j1 connected
  assert.equal(net.areConnected('f1', 'j1'), true);

  // Central DIP isolation channel: e1 is NOT connected to f1
  assert.equal(net.areConnected('e1', 'f1'), false);
});

test('All four power rails remain electrically independent (positive, negative, top, bottom)', () => {
  const net = buildCircuitNetlist({ breadboard: BREADBOARD_400 });

  // Internal horizontal rail continuity
  assert.equal(net.areConnected('tp_pos_1', 'tp_pos_25'), true);
  assert.equal(net.areConnected('tp_neg_1', 'tp_neg_25'), true);
  assert.equal(net.areConnected('bp_pos_1', 'bp_pos_25'), true);
  assert.equal(net.areConnected('bp_neg_1', 'bp_neg_25'), true);

  // Polarity & top/bottom isolation
  assert.equal(net.areConnected('tp_pos_1', 'tp_neg_1'), false);
  assert.equal(net.areConnected('bp_pos_1', 'bp_neg_1'), false);
  assert.equal(net.areConnected('tp_pos_1', 'bp_pos_1'), false);
  assert.equal(net.areConnected('tp_neg_1', 'bp_neg_1'), false);
});

test('Netlist supports external jumper wires, component terminals, and rejects duplicates/invalid', () => {
  const net = buildCircuitNetlist({
    breadboard: BREADBOARD_400,
    terminals: [
      { componentId: 'r1', terminalId: 'lead_a', nodeId: 'a1' },
      { componentId: 'r1', terminalId: 'lead_b', nodeId: 'a4' },
      { componentId: 'led1', terminalId: 'anode', nodeId: 'b4' },
      { componentId: 'led1', terminalId: 'cathode', nodeId: 'b5' },
    ],
    wires: [
      { id: 'w1', from: 'tp_pos_1', to: 'a1' },
      { id: 'w2', from: 'a1', to: 'tp_pos_1' }, // duplicate reversed
      { id: 'w3', from: 'b5', to: 'b5' },       // self-loop
      { id: 'w4', from: 'e5', to: 'tp_neg_2' },
      { id: 'w5', from: '', to: 'a2' },         // invalid endpoint
    ],
  });

  // Valid connections propagate through strip & terminals
  assert.equal(net.areConnected('tp_pos_1', 'cmp:r1:lead_a'), true);
  assert.equal(net.areConnected('cmp:r1:lead_b', 'cmp:led1:anode'), true);
  assert.equal(net.areConnected('cmp:led1:cathode', 'tp_neg_25'), true);

  // Resistor ends are NOT internally shorted
  assert.equal(net.areConnected('cmp:r1:lead_a', 'cmp:r1:lead_b'), false);

  // Duplicate, self-loop, and invalid wires rejected cleanly
  assert.equal(net.acceptedWires.length, 2);
  assert.equal(net.rejectedConnections.length, 3);
  const reasons = net.rejectedConnections.map((r) => r.reason).sort();
  assert.deepEqual(reasons, ['duplicate_wire', 'invalid_endpoint', 'self_loop']);
});

test('Component catalog contains all required CB-1 parts with valid terminal metadata', () => {
  const required = [
    'led_red', 'led_green', 'led_blue',
    'resistor_220', 'resistor_1k', 'resistor_4k7', 'resistor_10k',
    'push_button', 'potentiometer_10k', 'piezo_buzzer', 'jumper_endpoint',
  ];
  for (const id of required) {
    const def = getComponentDef(id);
    assert.ok(def, `Missing component ${id}`);
    assert.ok(def.terminals.length > 0, `${id} must define terminals`);
    assert.ok(def.accuracy, `${id} must define accuracy`);
  }
  assert.equal(COMPONENT_LIST.length, required.length);

  // Configurable pitch check
  const custom = createBreadboardModel({ pitch: 0.5 });
  assert.equal(custom.holes.length, 400);
  const dx = custom.getHole('a2').position[0] - custom.getHole('a1').position[0];
  assert.ok(Math.abs(dx - 0.5) < 0.0005);
});
