/**
 * Pure JavaScript Electrical Validation Engine (CB-4)
 * - Zero React / Three.js dependencies
 * - Reuses breadboardModel.js, componentCatalog.js, circuitNetlist.js, and UNO_PINS metadata
 * - Connectivity & basic electrical safety rules ONLY (NOT transient / waveform / real-time simulation)
 */

import { UNO_PINS } from '../ArduinoUnoData.js';
import { getComponentDef } from './componentCatalog.js';
import { buildCircuitNetlist } from './circuitNetlist.js';

function classifyUnoPin(pin) {
  if (!pin) return 'unknown';
  if (pin.pin === '5V') return 'power_5v';
  if (pin.pin === '3.3V') return 'power_3v3';
  if (pin.pin === 'VIN') return 'power_vin';
  if (pin.pin.startsWith('GND')) return 'ground';
  if (pin.pin === 'NC') return 'nc';
  if (pin.pin === 'RESET' || pin.pin === 'AREF' || pin.pin === 'IOREF') return 'special';
  return 'gpio';
}

function makeWireNode(ep) {
  if (!ep) return null;
  if (ep.type === 'uno_pin') return `uno:${ep.id}`;
  if (ep.type === 'breadboard_hole') return ep.id;
  if (ep.type === 'component_terminal' && ep.terminalId) return `cmp:${ep.id}:${ep.terminalId}`;
  return null;
}

/**
 * Checks if a net contains any external connection beyond the given set of member prefixes/holes
 * (i.e., at least one wire or another component terminal connects to that net).
 */
function netHasExternalLink(netlist, nodeId, ownComponentId, breadboard) {
  const members = netlist.getNetMembers(nodeId);
  const internalGroupId = breadboard?.getHole(nodeId)?.internalNetId || null;

  for (const m of members) {
    if (m.startsWith('uno:')) return true;
    if (m.startsWith('cmp:') && !m.startsWith(`cmp:${ownComponentId}:`)) return true;
    // Another breadboard hole on a DIFFERENT internal strip/rail means a jumper bridged them
    if (breadboard && !m.startsWith('cmp:') && !m.startsWith('uno:')) {
      const mGroup = breadboard.getHole(m)?.internalNetId || null;
      if (internalGroupId && mGroup && mGroup !== internalGroupId) return true;
    }
  }
  return false;
}

/**
 * Validates the current circuit state using the existing union-find netlist.
 *
 * @param {object} params
 * @param {object} params.breadboard - BREADBOARD_400 or createBreadboardModel()
 * @param {object} params.placementState - { instances: [] }
 * @param {object} params.wireState - { wires: [] }
 * @param {Array}  [params.unoPins] - Defaults to UNO_PINS
 */
export function validateCircuit({
  breadboard,
  placementState = { instances: [] },
  wireState = { wires: [] },
  unoPins = UNO_PINS,
} = {}) {
  const instances = placementState?.instances || [];
  const wires = wireState?.wires || [];
  const errors = [];
  const warnings = [];
  const info = [];
  const seenIssueKeys = new Set();

  const pushIssue = (list, issue) => {
    const key = `${issue.code}:${(issue.componentIds || []).join(',')}:${(issue.netIds || []).join(',')}:${(issue.terminalIds || []).join(',')}`;
    if (seenIssueKeys.has(key)) return;
    seenIssueKeys.add(key);
    list.push({
      id: `iss_${String(seenIssueKeys.size).padStart(3, '0')}`,
      ...issue,
    });
  };

  // Convert CB-3 wires & CB-2 component terminals into CB-1 netlist inputs
  const terminals = [];
  for (const inst of instances) {
    for (const [terminalId, holeId] of Object.entries(inst.terminalHoles || {})) {
      if (holeId) {
        terminals.push({ componentId: inst.instanceId, terminalId, nodeId: holeId });
      }
    }
  }

  const netlistWires = [];
  for (const w of wires) {
    const from = makeWireNode(w.from);
    const to = makeWireNode(w.to);
    if (from && to) netlistWires.push({ id: w.id, from, to });
  }

  const netlist = buildCircuitNetlist({ breadboard, wires: netlistWires, terminals });

  // Build quick net classification map from Arduino Uno pins
  const unoPinMap = new Map(unoPins.map((p) => [p.id, p]));
  const netRoles = new Map(); // netId -> { roles: Set, unoPins: [], powerRails: Set }

  const ensureNetRole = (netId) => {
    if (!netRoles.has(netId)) {
      netRoles.set(netId, { roles: new Set(), unoPins: [], powerTypes: new Set(), hasGround: false });
    }
    return netRoles.get(netId);
  };

  for (const pin of unoPins) {
    const node = `uno:${pin.id}`;
    const netId = netlist.getNetId(node);
    if (!netId) continue;
    const role = classifyUnoPin(pin);
    const entry = ensureNetRole(netId);
    entry.roles.add(role);
    entry.unoPins.push(pin);
    if (role === 'power_5v' || role === 'power_3v3' || role === 'power_vin') {
      entry.powerTypes.add(role);
    }
    if (role === 'ground') {
      entry.hasGround = true;
    }
  }

  const isSourceNet = (netId) => {
    const r = netRoles.get(netId);
    if (!r) return false;
    return r.powerTypes.size > 0 || r.roles.has('gpio');
  };

  const isPowerOnlyNet = (netId) => {
    const r = netRoles.get(netId);
    return Boolean(r && r.powerTypes.size > 0);
  };

  const isGroundNet = (netId) => Boolean(netRoles.get(netId)?.hasGround);

  // Empty circuit check
  if (instances.length === 0 && wires.length === 0) {
    pushIssue(info, {
      severity: 'info',
      code: 'EMPTY_CIRCUIT',
      title: 'Circuit is empty',
      explanation: 'No components or jumper wires have been placed yet.',
      componentIds: [],
      terminalIds: [],
      netIds: [],
      suggestion: 'Place components on the breadboard and connect jumper wires to begin.',
    });
    return {
      isValid: true,
      errors,
      warnings,
      info,
      checkedComponents: 0,
      checkedNets: netlist.nets.length,
    };
  }

  // Track resistors bridging pairs of nets (for LED series resistor checks)
  const resistorPairs = [];
  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (!def || !def.id.startsWith('resistor_')) continue;
    const aHole = inst.terminalHoles?.lead_a;
    const bHole = inst.terminalHoles?.lead_b;
    const netA = netlist.getNetId(aHole);
    const netB = netlist.getNetId(bHole);
    if (netA && netB) {
      resistorPairs.push({
        instanceId: inst.instanceId,
        ohms: def.resistanceOhms || 0,
        netA,
        netB,
        bypassed: netA === netB,
      });
    }
  }

  const hasSeriesResistorOnNet = (targetNetId) =>
    resistorPairs.find((r) => !r.bypassed && (r.netA === targetNetId || r.netB === targetNetId)) || null;

  const getOtherResistorNet = (r, netId) => (r.netA === netId ? r.netB : r.netA);

  // 1. Power, Ground & Arduino Pin Conflicts
  for (const [netId, entry] of netRoles.entries()) {
    const powerList = [...entry.powerTypes];

    if (entry.hasGround && powerList.length > 0) {
      pushIssue(errors, {
        severity: 'error',
        code: 'SHORT_POWER_TO_GND',
        title: 'Direct Power-to-Ground Short Circuit',
        explanation: `Supply (${powerList.join(', ')}) and GND are electrically connected on ${netId}.`,
        componentIds: [],
        terminalIds: entry.unoPins.map((p) => p.pin),
        netIds: [netId],
        suggestion: 'Remove the jumper wire or bridge connecting the power rail directly to GND.',
      });
    }

    if (powerList.length > 1) {
      pushIssue(errors, {
        severity: 'error',
        code: 'SHORT_INCOMPATIBLE_POWER',
        title: 'Incompatible Supply Rails Shorted',
        explanation: `Multiple distinct supply voltages (${powerList.join(', ')}) share ${netId}.`,
        componentIds: [],
        terminalIds: entry.unoPins.map((p) => p.pin),
        netIds: [netId],
        suggestion: 'Separate 5V, 3.3V, and VIN onto independent breadboard rails.',
      });
    }

    const gpioPins = entry.unoPins.filter((p) => classifyUnoPin(p) === 'gpio');
    if (gpioPins.length > 0 && (entry.hasGround || powerList.length > 0)) {
      pushIssue(errors, {
        severity: 'error',
        code: 'GPIO_DIRECT_TO_POWER_OR_GND',
        title: 'Arduino GPIO Shorted to Power or GND',
        explanation: `GPIO pin(s) ${gpioPins.map((p) => p.pin).join(', ')} are directly connected to ${entry.hasGround ? 'GND' : powerList.join(', ')} without a load or resistor.`,
        componentIds: [],
        terminalIds: gpioPins.map((p) => p.pin),
        netIds: [netId],
        suggestion: 'Insert a load (e.g., LED + resistor or button) between the GPIO pin and power/GND.',
      });
    }

    if (gpioPins.length > 1) {
      pushIssue(warnings, {
        severity: 'warning',
        code: 'MULTIPLE_GPIO_SHORTED',
        title: 'Multiple Arduino GPIO Pins Connected Together',
        explanation: `Pins ${gpioPins.map((p) => p.pin).join(', ')} share ${netId}. If both drive outputs at different logic levels, they can damage the microcontroller.`,
        componentIds: [],
        terminalIds: gpioPins.map((p) => p.pin),
        netIds: [netId],
        suggestion: 'Disconnect unintended bridges between separate GPIO pins.',
      });
    }
  }

  // Note if both top & bottom power rails are touched without bridging them
  const touchedRails = new Set();
  for (const w of wires) {
    for (const ep of [w.from, w.to]) {
      if (ep?.type === 'breadboard_hole') {
        const hole = breadboard?.getHole(ep.id);
        if (hole?.zone === 'rail_top' || hole?.zone === 'rail_bot') {
          touchedRails.add(hole.internalNetId);
        }
      }
    }
  }
  if (
    touchedRails.has('rail_top_pos') &&
    touchedRails.has('rail_bot_pos') &&
    !netlist.areConnected('tp_pos_1', 'bp_pos_1')
  ) {
    pushIssue(info, {
      severity: 'info',
      code: 'POWER_RAILS_INDEPENDENT',
      title: 'Top and bottom power rails are separate',
      explanation: 'Both top and bottom positive rails are wired, and they are not internally connected on a 400-point breadboard.',
      componentIds: [],
      terminalIds: ['tp_pos_1', 'bp_pos_1'],
      netIds: [],
      suggestion: 'Add a jumper wire between the rails if you intend to share the same supply voltage.',
    });
  }

  // 2. Per-component electrical checks
  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (!def) continue;

    const termEntries = Object.entries(inst.terminalHoles || {});
    const linkedTerms = termEntries.filter(([, holeId]) =>
      netHasExternalLink(netlist, holeId, inst.instanceId, breadboard),
    );

    // Unused / disconnected component
    if (linkedTerms.length === 0) {
      pushIssue(warnings, {
        severity: 'warning',
        code: 'COMPONENT_UNCONNECTED',
        title: `${def.name} is not connected`,
        explanation: `Component ${inst.instanceId} has no external wire or component connections.`,
        componentIds: [inst.instanceId],
        terminalIds: termEntries.map(([t]) => t),
        netIds: [],
        suggestion: 'Connect its terminals into the circuit, or remove it if unused.',
      });
      continue;
    }

    // Resistor checks
    if (def.id.startsWith('resistor_')) {
      const aNet = netlist.getNetId(inst.terminalHoles.lead_a);
      const bNet = netlist.getNetId(inst.terminalHoles.lead_b);
      if (aNet && bNet && aNet === bNet) {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'RESISTOR_BYPASSED',
          title: `${def.name} is bypassed / shorted`,
          explanation: `Both leads (${inst.terminalHoles.lead_a}, ${inst.terminalHoles.lead_b}) share ${aNet}, so current bypasses the resistor.`,
          componentIds: [inst.instanceId],
          terminalIds: ['lead_a', 'lead_b'],
          netIds: [aNet],
          suggestion: 'Place the resistor leads across two different terminal-strip columns and remove any parallel shorting wire.',
        });
      } else if (linkedTerms.length < termEntries.length) {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'PARTIAL_CONNECTION',
          title: `${def.name} has an unconnected lead`,
          explanation: `Only one terminal of ${inst.instanceId} is connected to the circuit.`,
          componentIds: [inst.instanceId],
          terminalIds: termEntries.map(([t]) => t),
          netIds: [],
          suggestion: 'Connect both resistor leads to complete the path.',
        });
      }
      continue;
    }

    // LED checks
    if (def.id.startsWith('led_')) {
      const aHole = inst.terminalHoles.anode;
      const kHole = inst.terminalHoles.cathode;
      const aNet = netlist.getNetId(aHole);
      const kNet = netlist.getNetId(kHole);

      if (aNet && kNet && aNet === kNet) {
        pushIssue(errors, {
          severity: 'error',
          code: 'LED_DIRECT_SHORT',
          title: `${def.name} terminals are shorted`,
          explanation: `Anode (${aHole}) and Cathode (${kHole}) belong to the same electrical net (${aNet}).`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet],
          suggestion: 'Rotate or move the LED so anode and cathode sit in different terminal-strip columns.',
        });
        continue;
      }

      const anodeRes = hasSeriesResistorOnNet(aNet);
      const cathodeRes = hasSeriesResistorOnNet(kNet);
      const anodeEffNet = anodeRes ? getOtherResistorNet(anodeRes, aNet) : aNet;
      const cathodeEffNet = cathodeRes ? getOtherResistorNet(cathodeRes, kNet) : kNet;

      const anodeSource = isSourceNet(anodeEffNet);
      const anodeGnd = isGroundNet(anodeEffNet);
      const cathodeSource = isSourceNet(cathodeEffNet);

      if ((anodeGnd && (cathodeSource || isPowerOnlyNet(kNet))) || (cathodeSource && !anodeSource)) {
        pushIssue(errors, {
          severity: 'error',
          code: 'LED_REVERSED_POLARITY',
          title: `${def.name} polarity is reversed`,
          explanation: `The anode (+) is wired toward GND/lower potential or cathode (−) is wired toward positive supply.`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet, kNet].filter(Boolean),
          suggestion: 'Rotate the LED 180° or swap wires so Anode (+) faces the source/GPIO and Cathode (−) faces GND.',
        });
        continue;
      }

      // Check missing series resistor when driven by power or GPIO to GND
      const directPowered = isSourceNet(aNet) && isGroundNet(kNet);
      if (directPowered && !anodeRes && !cathodeRes) {
        pushIssue(errors, {
          severity: 'error',
          code: 'LED_MISSING_RESISTOR',
          title: `${def.name} is missing a current-limiting resistor`,
          explanation: `Component ${inst.instanceId} is wired directly from supply/GPIO to GND without a resistor in series. Excessive current can burn out the LED or Arduino pin.`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet, kNet].filter(Boolean),
          suggestion: 'Place a 220 Ω–330 Ω resistor in series with either the anode or cathode.',
        });
      } else if (linkedTerms.length < 2) {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'PARTIAL_CONNECTION',
          title: `${def.name} is missing one connection`,
          explanation: `Both anode (+) and cathode (−) of ${inst.instanceId} must be connected to complete the LED circuit.`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet, kNet].filter(Boolean),
          suggestion: 'Connect the remaining LED leg through a resistor to the supply/GPIO or GND.',
        });
      }
      continue;
    }

    // Push Button checks (side 1 = pin_1a/1b, side 2 = pin_2a/2b)
    if (def.id === 'push_button') {
      const s1a = inst.terminalHoles.pin_1a;
      const s2a = inst.terminalHoles.pin_2a;
      const n1 = netlist.getNetId(s1a);
      const n2 = netlist.getNetId(s2a);

      if (n1 && n2 && n1 === n2) {
        pushIssue(errors, {
          severity: 'error',
          code: 'BUTTON_SIDES_SHORTED',
          title: 'Push button switch sides are shorted',
          explanation: `Side 1 and Side 2 of ${inst.instanceId} are permanently connected on ${n1}, bypassing the switch action.`,
          componentIds: [inst.instanceId],
          terminalIds: ['pin_1a', 'pin_2a'],
          netIds: [n1],
          suggestion: 'Straddle the push button across the central DIP channel so Side 1 and Side 2 remain isolated until pressed.',
        });
      } else {
        const s1Linked =
          netHasExternalLink(netlist, inst.terminalHoles.pin_1a, inst.instanceId, breadboard) ||
          netHasExternalLink(netlist, inst.terminalHoles.pin_1b, inst.instanceId, breadboard);
        const s2Linked =
          netHasExternalLink(netlist, inst.terminalHoles.pin_2a, inst.instanceId, breadboard) ||
          netHasExternalLink(netlist, inst.terminalHoles.pin_2b, inst.instanceId, breadboard);
        if (!s1Linked || !s2Linked) {
          pushIssue(warnings, {
            severity: 'warning',
            code: 'BUTTON_INCOMPLETE',
            title: 'Push button needs connections on both sides',
            explanation: `Only one side of ${inst.instanceId} is wired into the circuit.`,
            componentIds: [inst.instanceId],
            terminalIds: ['pin_1a', 'pin_2a'],
            netIds: [],
            suggestion: 'Wire one side to a GPIO input and the opposite side to GND (or VCC with pull-down resistor).',
          });
        }
      }
      continue;
    }

    // Potentiometer checks (vcc, wiper, gnd)
    if (def.id === 'potentiometer_10k') {
      const vccNet = netlist.getNetId(inst.terminalHoles.vcc);
      const gndNet = netlist.getNetId(inst.terminalHoles.gnd);
      const vccLinked = netHasExternalLink(netlist, inst.terminalHoles.vcc, inst.instanceId, breadboard);
      const wiperLinked = netHasExternalLink(netlist, inst.terminalHoles.wiper, inst.instanceId, breadboard);
      const gndLinked = netHasExternalLink(netlist, inst.terminalHoles.gnd, inst.instanceId, breadboard);

      if (vccNet && gndNet && vccNet === gndNet) {
        pushIssue(errors, {
          severity: 'error',
          code: 'POT_SUPPLY_SHORT',
          title: 'Potentiometer end terminals are shorted',
          explanation: `VCC and GND terminals of ${inst.instanceId} share ${vccNet}.`,
          componentIds: [inst.instanceId],
          terminalIds: ['vcc', 'gnd'],
          netIds: [vccNet],
          suggestion: 'Place potentiometer pins across three separate terminal columns.',
        });
      } else if (vccLinked && gndLinked && !wiperLinked) {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'POT_MISSING_WIPER',
          title: 'Potentiometer wiper is unconnected',
          explanation: `Both end terminals of ${inst.instanceId} are wired, but the middle wiper (OUT) terminal is floating.`,
          componentIds: [inst.instanceId],
          terminalIds: ['wiper'],
          netIds: [],
          suggestion: 'Connect the middle wiper pin to an Arduino analog input (A0–A5).',
        });
      } else if (wiperLinked && (!vccLinked || !gndLinked)) {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'POT_INCOMPLETE_SUPPLY',
          title: 'Potentiometer supply rails incomplete',
          explanation: `The wiper of ${inst.instanceId} is connected, but one or both end terminals (VCC/GND) are missing.`,
          componentIds: [inst.instanceId],
          terminalIds: ['vcc', 'gnd'],
          netIds: [],
          suggestion: 'Connect one outer leg to 5V and the other outer leg to GND.',
        });
      }
      continue;
    }

    // Generic fallback for piezo buzzer or other multi-pin parts
    if (linkedTerms.length < termEntries.length) {
      pushIssue(warnings, {
        severity: 'warning',
        code: 'PARTIAL_CONNECTION',
        title: `${def.name} has unconnected terminals`,
        explanation: `Not all terminals of ${inst.instanceId} are connected to the circuit.`,
        componentIds: [inst.instanceId],
        terminalIds: termEntries.map(([t]) => t),
        netIds: [],
        suggestion: 'Connect remaining terminals to complete the circuit path.',
      });
    }
  }

  // Flag any unknown Arduino pin references in wires
  for (const w of wires) {
    for (const ep of [w.from, w.to]) {
      if (ep?.type === 'uno_pin' && !unoPinMap.has(ep.id)) {
        pushIssue(errors, {
          severity: 'error',
          code: 'UNKNOWN_PIN_REFERENCE',
          title: 'Unknown Arduino pin reference',
          explanation: `Wire ${w.id} references unknown pin "${ep.id}".`,
          componentIds: [],
          terminalIds: [ep.id],
          netIds: [],
          suggestion: 'Delete and re-create this wire on a valid Arduino Uno R3 pin.',
        });
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    info,
    checkedComponents: instances.length,
    checkedNets: netlist.nets.length,
  };
}
