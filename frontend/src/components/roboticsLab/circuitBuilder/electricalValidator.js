/**
 * Pure JavaScript Electrical Validation Engine (CB-4 — Topology Hardened)
 * - Zero React / Three.js dependencies
 * - Reuses breadboardModel.js, componentCatalog.js, circuitNetlist.js, wireEngine.js, and UNO_PINS
 * - Connectivity & basic electrical safety rules ONLY (NOT transient / waveform / real-time simulation)
 * - Accepts optional explicit `pinModes` map; never invents firmware state when absent.
 */

import { UNO_PINS } from '../ArduinoUnoData.js';
import { getComponentDef } from './componentCatalog.js';
import { buildCircuitNetlist } from './circuitNetlist.js';
import { VALID_ENDPOINT_TYPES } from './wireEngine.js';

function classifyUnoPin(pin) {
  if (!pin) return 'unknown';
  if (pin.pin === '5V') return 'power_5v';
  if (pin.pin === '3.3V') return 'power_3v3';
  if (pin.pin === 'VIN') return 'power_vin';
  if (pin.pin.startsWith('GND')) return 'ground';
  if (pin.pin === 'NC') return 'nc';
  if (pin.pin === 'RESET' || pin.pin === 'AREF' || pin.pin === 'IOREF') return 'special';
  if (pin.categories?.includes('Analog') && !pin.categories?.includes('Digital')) return 'analog_in';
  if (pin.pwm) return 'pwm_gpio';
  return 'gpio';
}

function isGpioClass(role) {
  return role === 'gpio' || role === 'pwm_gpio' || role === 'analog_in';
}

function isOutputMode(mode) {
  return mode === 'output' || mode === 'output_high' || mode === 'output_low';
}

function isInputMode(mode) {
  return mode === 'input' || mode === 'input_pullup';
}

function makeWireNode(ep) {
  if (!ep) return null;
  if (ep.type === 'uno_pin') return `uno:${ep.id}`;
  if (ep.type === 'breadboard_hole') return ep.id;
  if (ep.type === 'component_terminal' && ep.terminalId) return `cmp:${ep.id}:${ep.terminalId}`;
  return null;
}

/**
 * Checks if a net contains any external connection beyond own component terminals
 * and the single internal strip/rail group of nodeId.
 */
function netHasExternalLink(netlist, nodeId, ownComponentId, breadboard, ownInternalGroups = null) {
  const members = netlist.getNetMembers(nodeId);
  const internalGroupId = breadboard?.getHole(nodeId)?.internalNetId || null;

  for (const m of members) {
    if (m.startsWith('uno:')) return true;
    if (m.startsWith('cmp:') && !m.startsWith(`cmp:${ownComponentId}:`)) return true;
    if (breadboard && !m.startsWith('cmp:') && !m.startsWith('uno:')) {
      const mGroup = breadboard.getHole(m)?.internalNetId || null;
      if (!mGroup) continue;
      if (ownInternalGroups ? !ownInternalGroups.has(mGroup) : (internalGroupId && mGroup !== internalGroupId)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * BFS over non-bypassed resistor edges between electrical nets.
 * Returns Set of all reachable nets matching `predicate(netId)` (excluding startNet itself).
 */
function findReachableViaResistors(startNet, resistorAdj, predicate) {
  if (!startNet) return new Set();
  const visited = new Set([startNet]);
  const queue = [startNet];
  const matches = new Set();

  while (queue.length > 0) {
    const cur = queue.shift();
    const neighbors = resistorAdj.get(cur);
    if (!neighbors) continue;
    for (const next of neighbors) {
      if (visited.has(next)) continue;
      visited.add(next);
      if (predicate(next)) matches.add(next);
      queue.push(next);
    }
  }
  return matches;
}

/**
 * Validates the current circuit state using the existing union-find netlist.
 *
 * @param {object} params
 * @param {object} params.breadboard - BREADBOARD_400 or createBreadboardModel()
 * @param {object} [params.placementState] - { instances: [] }
 * @param {object} [params.wireState] - { wires: [] }
 * @param {Array}  [params.unoPins] - Defaults to UNO_PINS
 * @param {object} [params.pinModes] - Optional map: { [unoPinId]: 'input'|'input_pullup'|'output'|'output_high'|'output_low' }
 */
export function validateCircuit({
  breadboard,
  placementState = { instances: [] },
  wireState = { wires: [] },
  unoPins = UNO_PINS,
  pinModes = {},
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

  const unoPinMap = new Map(unoPins.map((p) => [p.id, p]));
  const instanceMap = new Map(instances.map((i) => [i.instanceId, i]));

  // 1. Strict endpoint validation on every wire (never silently discard invalid records)
  const validWires = [];
  const validateEndpoint = (ep, wireId, label) => {
    if (!ep || typeof ep !== 'object' || !ep.type || !ep.id) {
      pushIssue(errors, {
        severity: 'error',
        code: 'INCOMPLETE_WIRE_RECORD',
        title: 'Incomplete wire endpoint record',
        explanation: `Wire ${wireId} is missing a valid ${label} endpoint.`,
        componentIds: [],
        terminalIds: [`${wireId}:${label}`],
        netIds: [],
        suggestion: 'Delete and recreate this jumper wire.',
      });
      return false;
    }
    if (!VALID_ENDPOINT_TYPES.includes(ep.type)) {
      pushIssue(errors, {
        severity: 'error',
        code: 'UNSUPPORTED_ENDPOINT_TYPE',
        title: 'Unsupported wire endpoint type',
        explanation: `Wire ${wireId} uses unsupported endpoint type "${ep.type}".`,
        componentIds: [],
        terminalIds: [ep.type],
        netIds: [],
        suggestion: `Use one of: ${VALID_ENDPOINT_TYPES.join(', ')}.`,
      });
      return false;
    }
    if (ep.type === 'uno_pin' && !unoPinMap.has(ep.id)) {
      pushIssue(errors, {
        severity: 'error',
        code: 'UNKNOWN_PIN_REFERENCE',
        title: 'Unknown Arduino pin reference',
        explanation: `Wire ${wireId} references unknown Arduino pin "${ep.id}".`,
        componentIds: [],
        terminalIds: [ep.id],
        netIds: [],
        suggestion: 'Reconnect this wire to a valid Arduino Uno R3 pin.',
      });
      return false;
    }
    if (ep.type === 'breadboard_hole' && (!breadboard || !breadboard.getHole(ep.id))) {
      pushIssue(errors, {
        severity: 'error',
        code: 'INVALID_BREADBOARD_HOLE',
        title: 'Invalid breadboard hole reference',
        explanation: `Wire ${wireId} references nonexistent breadboard hole "${ep.id}".`,
        componentIds: [],
        terminalIds: [ep.id],
        netIds: [],
        suggestion: 'Reconnect this wire to a valid breadboard hole.',
      });
      return false;
    }
    if (ep.type === 'component_terminal') {
      const inst = instanceMap.get(ep.id);
      if (!inst || !ep.terminalId || !inst.terminalHoles?.[ep.terminalId]) {
        pushIssue(errors, {
          severity: 'error',
          code: 'INVALID_COMPONENT_TERMINAL',
          title: 'Invalid component terminal reference',
          explanation: `Wire ${wireId} references missing component "${ep.id}" or terminal "${ep.terminalId || ''}".`,
          componentIds: inst ? [inst.instanceId] : [],
          terminalIds: [ep.terminalId || ep.id],
          netIds: [],
          suggestion: 'Delete and recreate this wire on a placed component terminal.',
        });
        return false;
      }
    }
    return true;
  };

  for (const w of wires) {
    const wireId = w?.id || 'unknown_wire';
    const fromOk = validateEndpoint(w?.from, wireId, 'source');
    const toOk = validateEndpoint(w?.to, wireId, 'destination');
    if (fromOk && toOk) {
      validWires.push(w);
    }
  }

  // Convert placed component terminals, permanent internal links & valid wires into netlist inputs
  const terminals = [];
  const internalLinks = [];
  for (const inst of instances) {
    for (const [terminalId, holeId] of Object.entries(inst.terminalHoles || {})) {
      if (holeId) {
        terminals.push({ componentId: inst.instanceId, terminalId, nodeId: holeId });
      }
    }
    const def = getComponentDef(inst.componentTypeId);
    if (Array.isArray(def?.internalLinks)) {
      for (const [tA, tB] of def.internalLinks) {
        const hA = inst.terminalHoles?.[tA];
        const hB = inst.terminalHoles?.[tB];
        if (hA && hB) {
          internalLinks.push([`cmp:${inst.instanceId}:${tA}`, `cmp:${inst.instanceId}:${tB}`]);
        }
      }
    }
  }

  const netlistWires = [];
  for (const w of validWires) {
    const from = makeWireNode(w.from);
    const to = makeWireNode(w.to);
    if (from && to) netlistWires.push({ id: w.id, from, to });
  }

  const netlist = buildCircuitNetlist({ breadboard, wires: netlistWires, terminals, internalLinks });

  // Empty circuit check (only when no components, no valid wires, and no endpoint errors)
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

  // 2. Classify nets using Arduino Uno pin metadata + optional explicit pinModes
  const netRoles = new Map();
  const ensureNetRole = (netId) => {
    if (!netRoles.has(netId)) {
      netRoles.set(netId, { roles: new Set(), unoPins: [], powerTypes: new Set(), hasGround: false });
    }
    return netRoles.get(netId);
  };

  for (const pin of unoPins) {
    const netId = netlist.getNetId(`uno:${pin.id}`);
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
    if (r.powerTypes.size > 0) return true;
    return r.unoPins.some((p) => {
      if (!isGpioClass(classifyUnoPin(p))) return false;
      const mode = pinModes[p.id];
      return mode ? isOutputMode(mode) : true; // unknown mode treated as potential source for LED safety
    });
  };
  const isPowerRailOnly = (netId) => {
    const r = netRoles.get(netId);
    return Boolean(r && r.powerTypes.size > 0);
  };
  const isGroundNet = (netId) => Boolean(netRoles.get(netId)?.hasGround);
  const getPowerTypes = (netId) => netRoles.get(netId)?.powerTypes || new Set();

  // Build resistor-net adjacency graph from non-bypassed resistors
  const resistorPairs = [];
  const resistorAdj = new Map();
  const resistorUsageByLed = new Map(); // resistorInstanceId -> Set<ledInstanceId>
  const addResistorEdge = (na, nb) => {
    if (!resistorAdj.has(na)) resistorAdj.set(na, new Set());
    if (!resistorAdj.has(nb)) resistorAdj.set(nb, new Set());
    resistorAdj.get(na).add(nb);
    resistorAdj.get(nb).add(na);
  };

  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (!def || !def.id.startsWith('resistor_')) continue;
    const netA = netlist.getNetId(inst.terminalHoles?.lead_a);
    const netB = netlist.getNetId(inst.terminalHoles?.lead_b);
    if (netA && netB) {
      const bypassed = netA === netB;
      resistorPairs.push({ instanceId: inst.instanceId, ohms: def.resistanceOhms || 0, netA, netB, bypassed });
      if (!bypassed) addResistorEdge(netA, netB);
    }
  }

  // 3. Power, Ground & Mode-Aware Arduino Pin Conflict Checks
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

    const gpioPins = entry.unoPins.filter((p) => isGpioClass(classifyUnoPin(p)));
    if (gpioPins.length > 0 && (entry.hasGround || powerList.length > 0)) {
      const hasExplicitOutput = gpioPins.some((p) => isOutputMode(pinModes[p.id]));
      const allExplicitInput = gpioPins.every((p) => isInputMode(pinModes[p.id]));

      if (hasExplicitOutput) {
        pushIssue(errors, {
          severity: 'error',
          code: 'GPIO_OUTPUT_SHORT',
          title: 'Arduino Output Pin Shorted to Power or GND',
          explanation: `Output pin(s) ${gpioPins.map((p) => p.pin).join(', ')} are directly shorted to ${entry.hasGround ? 'GND' : powerList.join(', ')}.`,
          componentIds: [],
          terminalIds: gpioPins.map((p) => p.pin),
          netIds: [netId],
          suggestion: 'Insert a current-limiting resistor or load between the output pin and power/GND.',
        });
      } else if (!allExplicitInput) {
        // Unknown pin mode: warn without claiming an active short (input-to-GND can be valid)
        pushIssue(warnings, {
          severity: 'warning',
          code: 'GPIO_TO_POWER_OR_GND_REVIEW',
          title: 'Arduino GPIO connected directly to Power or GND',
          explanation: `Pin(s) ${gpioPins.map((p) => p.pin).join(', ')} share ${netId} with ${entry.hasGround ? 'GND' : powerList.join(', ')}. Safe if configured as INPUT, unsafe if driven as OUTPUT.`,
          componentIds: [],
          terminalIds: gpioPins.map((p) => p.pin),
          netIds: [netId],
          suggestion: 'Confirm this pin is configured as INPUT (or add a series resistor/load if used as an output).',
        });
      }
    }

    if (gpioPins.length > 1) {
      const highOut = gpioPins.filter((p) => pinModes[p.id] === 'output_high');
      const lowOut = gpioPins.filter((p) => pinModes[p.id] === 'output_low');
      if (highOut.length > 0 && lowOut.length > 0) {
        pushIssue(errors, {
          severity: 'error',
          code: 'GPIO_OUTPUT_CONFLICT',
          title: 'Conflicting Arduino Output Pins Shorted',
          explanation: `HIGH output (${highOut.map((p) => p.pin).join(', ')}) and LOW output (${lowOut.map((p) => p.pin).join(', ')}) are shorted together on ${netId}.`,
          componentIds: [],
          terminalIds: gpioPins.map((p) => p.pin),
          netIds: [netId],
          suggestion: 'Disconnect the direct bridge between the two output pins.',
        });
      } else {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'MULTIPLE_GPIO_SHORTED',
          title: 'Multiple Arduino GPIO Pins Connected Together',
          explanation: `Pins ${gpioPins.map((p) => p.pin).join(', ')} share ${netId}. Pin mode is unknown — driving opposing outputs would cause bus contention.`,
          componentIds: [],
          terminalIds: gpioPins.map((p) => p.pin),
          netIds: [netId],
          suggestion: 'Remove unintended bridges between separate GPIO pins.',
        });
      }
    }
  }

  // 4. Metadata-driven independent power-rail check (NO hardcoded hole IDs)
  if (breadboard?.internalGroups && breadboard?.holes) {
    const touchedRailGroups = new Map(); // internalNetId -> { polarity, repHole }
    for (const w of validWires) {
      for (const ep of [w.from, w.to]) {
        if (ep.type !== 'breadboard_hole') continue;
        const hole = breadboard.getHole(ep.id);
        if (!hole || (hole.zone !== 'rail_top' && hole.zone !== 'rail_bot')) continue;
        if (!touchedRailGroups.has(hole.internalNetId)) {
          const repHole = breadboard.internalGroups.get(hole.internalNetId)?.[0] || hole.id;
          touchedRailGroups.set(hole.internalNetId, { polarity: hole.polarity, repHole });
        }
      }
    }

    const railEntries = Array.from(touchedRailGroups.entries());
    for (let i = 0; i < railEntries.length; i += 1) {
      for (let j = i + 1; j < railEntries.length; j += 1) {
        const [netA, infoA] = railEntries[i];
        const [netB, infoB] = railEntries[j];
        if (infoA.polarity === infoB.polarity && !netlist.areConnected(infoA.repHole, infoB.repHole)) {
          pushIssue(info, {
            severity: 'info',
            code: 'POWER_RAILS_INDEPENDENT',
            title: `Separate ${infoA.polarity === 'pos' ? 'positive (+)' : 'negative (−)'} power rails are unbridged`,
            explanation: `Rails "${netA}" and "${netB}" are both wired, and they are not internally connected on this breadboard.`,
            componentIds: [],
            terminalIds: [infoA.repHole, infoB.repHole],
            netIds: [],
            suggestion: 'Add a jumper wire between the rails if you intend them to share the same net.',
          });
        }
      }
    }
  }

  // 5. Per-component electrical checks
  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (!def) continue;

    const termEntries = Object.entries(inst.terminalHoles || {});
    // Map each terminalId to ONLY the internalNetIds connected to it by permanent internalLinks
    const termPairGroups = new Map();
    for (const [tId, hId] of termEntries) {
      const g = breadboard?.getHole(hId)?.internalNetId;
      termPairGroups.set(tId, new Set(g ? [g] : []));
    }
    if (Array.isArray(def.internalLinks)) {
      for (const [tA, tB] of def.internalLinks) {
        const gA = termPairGroups.get(tA);
        const gB = termPairGroups.get(tB);
        if (gA && gB) {
          for (const g of gB) gA.add(g);
          for (const g of gA) gB.add(g);
        }
      }
    }
    const linkedTerms = termEntries.filter(([tId, holeId]) =>
      netHasExternalLink(netlist, holeId, inst.instanceId, breadboard, termPairGroups.get(tId)),
    );

    // Check push-button physical side-to-side short even when unwired
    if (def.id === 'push_button') {
      const n1 = netlist.getNetId(inst.terminalHoles.pin_1a);
      const n2 = netlist.getNetId(inst.terminalHoles.pin_2a);
      if (n1 && n2 && n1 === n2) {
        pushIssue(errors, {
          severity: 'error',
          code: 'BUTTON_SIDES_SHORTED',
          title: 'Push button switch sides are shorted',
          explanation: `Side 1 and Side 2 of ${inst.instanceId} share ${n1}, bypassing the switch action.`,
          componentIds: [inst.instanceId],
          terminalIds: ['pin_1a', 'pin_2a'],
          netIds: [n1],
          suggestion: 'Straddle the push button across the central DIP channel so Side 1 and Side 2 stay isolated.',
        });
        continue;
      }
    }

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

    // Topology-aware LED checks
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

      const directAnodeSource = isSourceNet(aNet);
      const directAnodeGnd = isGroundNet(aNet);
      const directCathodeSource = isSourceNet(kNet);
      const directCathodeGnd = isGroundNet(kNet);

      const anodeResSources = findReachableViaResistors(aNet, resistorAdj, isSourceNet);
      const anodeResGnds = findReachableViaResistors(aNet, resistorAdj, isGroundNet);
      const cathodeResSources = findReachableViaResistors(kNet, resistorAdj, isSourceNet);
      const cathodeResGnds = findReachableViaResistors(kNet, resistorAdj, isGroundNet);

      // Direct unresisted source -> GND across LED (even if a parallel/unrelated resistor exists!)
      if (directAnodeSource && directCathodeGnd) {
        pushIssue(errors, {
          severity: 'error',
          code: 'LED_MISSING_RESISTOR',
          title: `${def.name} is missing a series current-limiting resistor`,
          explanation: `Anode (${aHole}) connects directly to a source/GPIO and Cathode (${kHole}) connects directly to GND with no resistor strictly in series.`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet, kNet].filter(Boolean),
          suggestion: 'Break one direct wire and insert a 220 Ω–330 Ω resistor strictly in series with the LED.',
        });
        continue;
      }

      // Reversed polarity check (direct or via resistor)
      const reversedDirect = directAnodeGnd && directCathodeSource;
      const reversedViaRes =
        (directAnodeGnd || anodeResGnds.size > 0) &&
        (directCathodeSource || cathodeResSources.size > 0) &&
        !directAnodeSource &&
        anodeResSources.size === 0;

      if (reversedDirect || reversedViaRes) {
        pushIssue(errors, {
          severity: 'error',
          code: 'LED_REVERSED_POLARITY',
          title: `${def.name} polarity is reversed`,
          explanation: `The anode (+) is wired toward GND or cathode (−) is wired toward a higher potential.`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet, kNet].filter(Boolean),
          suggestion: 'Rotate the LED 180° or swap wires so Anode (+) faces the source/GPIO and Cathode (−) faces GND.',
        });
        continue;
      }

      // Valid protected series paths
      const validSeries =
        (anodeResSources.size > 0 && (directCathodeGnd || cathodeResGnds.size > 0)) ||
        (directAnodeSource && cathodeResGnds.size > 0);

      if (validSeries) {
        // Track which non-bypassed resistor(s) serve this LED branch (Finding 3: shared resistor warning)
        const matchingRes = resistorPairs.filter(
          (r) => !r.bypassed && (r.netA === aNet || r.netB === aNet || r.netA === kNet || r.netB === kNet),
        );
        if (matchingRes.length === 1) {
          const rId = matchingRes[0].instanceId;
          if (!resistorUsageByLed.has(rId)) resistorUsageByLed.set(rId, new Set());
          resistorUsageByLed.get(rId).add(inst.instanceId);
        }
      }

      if (!validSeries && linkedTerms.length < 2) {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'PARTIAL_CONNECTION',
          title: `${def.name} is missing one connection`,
          explanation: `Both anode (+) and cathode (−) of ${inst.instanceId} must be connected to complete the LED circuit.`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet, kNet].filter(Boolean),
          suggestion: 'Connect the remaining LED leg through a resistor to supply/GPIO or GND.',
        });
      } else if (!validSeries && linkedTerms.length === 2) {
        pushIssue(warnings, {
          severity: 'warning',
          code: 'LED_TOPOLOGY_AMBIGUOUS',
          title: `${def.name} series protection could not be verified`,
          explanation: `Both LED legs are wired, but no clear source → series resistor → LED → GND path was identified.`,
          componentIds: [inst.instanceId],
          terminalIds: ['anode', 'cathode'],
          netIds: [aNet, kNet].filter(Boolean),
          suggestion: 'Verify that a non-bypassed resistor sits strictly in series between the driving pin/rail and the LED.',
        });
      }
      continue;
    }

    // Push Button checks
    if (def.id === 'push_button') {
      const n1 = netlist.getNetId(inst.terminalHoles.pin_1a);
      const n2 = netlist.getNetId(inst.terminalHoles.pin_2a);

      // Finding 1: Pressing button must not short a power rail directly to GND or another supply rail
      const n1Power = isPowerRailOnly(n1);
        const n2Power = isPowerRailOnly(n2);
        const n1Gnd = isGroundNet(n1);
        const n2Gnd = isGroundNet(n2);
        const crossPowerGnd = (n1Power && n2Gnd) || (n2Power && n1Gnd);
        const incompatibleSupplies =
          n1Power &&
          n2Power &&
          [...getPowerTypes(n1)].some((pt) => !getPowerTypes(n2).has(pt));

        if (crossPowerGnd || incompatibleSupplies) {
          pushIssue(errors, {
            severity: 'error',
            code: 'BUTTON_POWER_TO_GND_SHORT',
            title: 'Push button creates a short circuit when pressed',
            explanation: `Pressing ${inst.instanceId} directly connects ${crossPowerGnd ? 'a power rail to GND' : 'two incompatible supply rails'}.`,
            componentIds: [inst.instanceId],
            terminalIds: ['pin_1a', 'pin_2a'],
            netIds: [n1, n2].filter(Boolean),
            suggestion: 'Place a pull-up/pull-down resistor in series, or connect the button between a GPIO input and GND.',
          });
        }

        const s1Linked =
          netHasExternalLink(netlist, inst.terminalHoles.pin_1a, inst.instanceId, breadboard, termPairGroups.get('pin_1a')) ||
          netHasExternalLink(netlist, inst.terminalHoles.pin_1b, inst.instanceId, breadboard, termPairGroups.get('pin_1b'));
        const s2Linked =
          netHasExternalLink(netlist, inst.terminalHoles.pin_2a, inst.instanceId, breadboard, termPairGroups.get('pin_2a')) ||
          netHasExternalLink(netlist, inst.terminalHoles.pin_2b, inst.instanceId, breadboard, termPairGroups.get('pin_2b'));

        // If an INPUT/INPUT_PULLUP GPIO shares the SAME permanently linked leg pair as GND, flag it permanently LOW
        for (const [sideNet, sideTerms] of [[n1, ['pin_1a', 'pin_1b']], [n2, ['pin_2a', 'pin_2b']]]) {
          const entry = netRoles.get(sideNet);
          if (!entry || !entry.hasGround) continue;
          const pulledInputs = entry.unoPins.filter(
            (p) => isGpioClass(classifyUnoPin(p)) && isInputMode(pinModes[p.id]),
          );
          if (pulledInputs.length > 0) {
            pushIssue(warnings, {
              severity: 'warning',
              code: 'BUTTON_PERMANENTLY_LOW',
              title: 'Input pin is permanently tied LOW through button legs',
              explanation: `Pin(s) ${pulledInputs.map((p) => p.pin).join(', ')} and GND share the same internally connected leg pair (${sideTerms.join('/')}) of ${inst.instanceId}, so the pin always reads LOW regardless of button press.`,
              componentIds: [inst.instanceId],
              terminalIds: sideTerms,
              netIds: [sideNet],
              suggestion: 'Move the GND wire to the opposite side (different column) of the push button.',
            });
          }
        }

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
      continue;
    }

    // Potentiometer checks
    if (def.id === 'potentiometer_10k') {
      const vccNet = netlist.getNetId(inst.terminalHoles.vcc);
      const wiperNet = netlist.getNetId(inst.terminalHoles.wiper);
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
      } else {
        // Finding 2: Flag wiper short only when wiper and an end terminal reach DIFFERENT supply/GND nets
        const isRailOrGnd = (nid) => isPowerRailOnly(nid) || isGroundNet(nid);
        const wiperOnRail = wiperLinked && isRailOrGnd(wiperNet);
        const vccOnDiffRail = vccLinked && isRailOrGnd(vccNet) && vccNet !== wiperNet;
        const gndOnDiffRail = gndLinked && isRailOrGnd(gndNet) && gndNet !== wiperNet;

        if (wiperOnRail && (vccOnDiffRail || gndOnDiffRail)) {
          pushIssue(errors, {
            severity: 'error',
            code: 'POT_WIPER_SHORT_RISK',
            title: 'Potentiometer wiper can short supply to GND',
            explanation: `The wiper of ${inst.instanceId} is connected directly to a supply/GND rail while an end terminal connects to a different supply/GND net. Turning the knob creates a direct short.`,
            componentIds: [inst.instanceId],
            terminalIds: ['wiper', vccOnDiffRail ? 'vcc' : 'gnd'],
            netIds: [wiperNet, vccOnDiffRail ? vccNet : gndNet].filter(Boolean),
            suggestion: 'Connect the middle wiper pin to an analog input (A0–A5), not directly to a supply/GND rail.',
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
        } else if (wiperLinked && !vccLinked && !gndLinked) {
          pushIssue(warnings, {
            severity: 'warning',
            code: 'POT_INCOMPLETE_SUPPLY',
            title: 'Potentiometer supply rails incomplete',
            explanation: `The wiper of ${inst.instanceId} is connected, but both end terminals (VCC/GND) are missing.`,
            componentIds: [inst.instanceId],
            terminalIds: ['vcc', 'gnd'],
            netIds: [],
            suggestion: 'Connect at least one outer leg (rheostat) or both outer legs (5V and GND voltage divider).',
          });
        }
      }
      continue;
    }

    // Generic fallback for piezo buzzer / other multi-pin parts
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

  // Finding 3: Warn when multiple LEDs in parallel share one single series resistor
  for (const [resId, ledSet] of resistorUsageByLed.entries()) {
    if (ledSet.size >= 2) {
      pushIssue(warnings, {
        severity: 'warning',
        code: 'LED_SHARED_RESISTOR',
        title: 'Multiple LEDs share one current-limiting resistor',
        explanation: `Resistor ${resId} is shared by ${ledSet.size} LEDs (${[...ledSet].join(', ')}). Different forward voltages cause unequal brightness and current hogging.`,
        componentIds: [resId, ...ledSet],
        terminalIds: ['lead_a', 'lead_b'],
        netIds: [],
        suggestion: 'Give each parallel LED its own dedicated series current-limiting resistor.',
      });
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
