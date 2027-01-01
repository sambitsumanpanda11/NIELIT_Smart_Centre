/**
 * Pure JavaScript Educational Circuit Simulator (CB-5a)
 * - Zero React / Three.js dependencies
 * - Reuses buildCircuitNetlist() (with permanent + pressed-button internalLinks) and validateCircuit()
 * - Simplified educational DC / duty-cycle logic model — NOT SPICE, NOT transient analysis, NOT live hardware
 * - Never mutates placementState, wireState, or input option objects.
 */

import { UNO_PINS } from '../ArduinoUnoData.js';
import { getComponentDef } from './componentCatalog.js';
import { buildCircuitNetlist } from './circuitNetlist.js';
import { validateCircuit } from './electricalValidator.js';
import { VALID_ENDPOINT_TYPES } from './wireEngine.js';

const ADC_REF_VOLTAGE = 5.0;
const NOMINAL_VIN_VOLTAGE = 9.0;

const BLOCKING_ERROR_CODES = new Set([
  'SHORT_POWER_TO_GND',
  'SHORT_INCOMPATIBLE_POWER',
  'GPIO_OUTPUT_SHORT',
  'GPIO_OUTPUT_CONFLICT',
  'BUTTON_POWER_TO_GND_SHORT',
  'POT_WIPER_SHORT_RISK',
]);

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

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
  return mode === 'output' || mode === 'output_high' || mode === 'output_low' || mode === 'pwm';
}

function makeWireNode(ep) {
  if (!ep) return null;
  if (ep.type === 'uno_pin') return `uno:${ep.id}`;
  if (ep.type === 'breadboard_hole') return ep.id;
  if (ep.type === 'component_terminal' && ep.terminalId) return `cmp:${ep.id}:${ep.terminalId}`;
  return null;
}

/**
 * Evaluates a circuit's educational logic, LED brightness (incl. active-low & PWM),
 * button input state (pressed/released), potentiometer wiper voltage & 10-bit ADC,
 * and dynamic short-circuit protection.
 */
export function evaluateCircuit({
  breadboard,
  placementState = { instances: [] },
  wireState = { wires: [] },
  unoPins = UNO_PINS,
  pinModes = {},
  pwmValues = {},
  pressedButtons = {},
  potPositions = {},
} = {}) {
  const instances = placementState?.instances || [];
  const wires = wireState?.wires || [];
  const unoPinMap = new Map(unoPins.map((p) => [p.id, p]));
  const instanceMap = new Map(instances.map((i) => [i.instanceId, i]));

  // 1. Run static validation first (unpressed state)
  const validation = validateCircuit({
    breadboard,
    placementState,
    wireState,
    unoPins,
    pinModes,
  });

  // Collect valid wires matching validator rules
  const validWires = wires.filter((w) => {
    if (!w?.from || !w?.to) return false;
    if (!VALID_ENDPOINT_TYPES.includes(w.from.type) || !VALID_ENDPOINT_TYPES.includes(w.to.type)) return false;
    if (w.from.type === 'uno_pin' && !unoPinMap.has(w.from.id)) return false;
    if (w.to.type === 'uno_pin' && !unoPinMap.has(w.to.id)) return false;
    if (w.from.type === 'breadboard_hole' && !breadboard?.getHole(w.from.id)) return false;
    if (w.to.type === 'breadboard_hole' && !breadboard?.getHole(w.to.id)) return false;
    if (w.from.type === 'component_terminal' && !instanceMap.get(w.from.id)?.terminalHoles?.[w.from.terminalId]) return false;
    if (w.to.type === 'component_terminal' && !instanceMap.get(w.to.id)?.terminalHoles?.[w.to.terminalId]) return false;
    return true;
  });

  // 2. Build DYNAMIC netlist (permanent def.internalLinks + currently pressed button bridges)
  const terminals = [];
  const internalLinks = [];
  for (const inst of instances) {
    for (const [terminalId, holeId] of Object.entries(inst.terminalHoles || {})) {
      if (holeId) terminals.push({ componentId: inst.instanceId, terminalId, nodeId: holeId });
    }
    const def = getComponentDef(inst.componentTypeId);
    if (Array.isArray(def?.internalLinks)) {
      for (const [tA, tB] of def.internalLinks) {
        if (inst.terminalHoles?.[tA] && inst.terminalHoles?.[tB]) {
          internalLinks.push([`cmp:${inst.instanceId}:${tA}`, `cmp:${inst.instanceId}:${tB}`]);
        }
      }
    }
    // Temporary switch closure while button is held pressed
    if (def?.id === 'push_button' && pressedButtons[inst.instanceId]) {
      if (inst.terminalHoles?.pin_1a && inst.terminalHoles?.pin_2a) {
        internalLinks.push([`cmp:${inst.instanceId}:pin_1a`, `cmp:${inst.instanceId}:pin_2a`]);
      }
    }
  }

  const netlistWires = validWires
    .map((w) => ({ id: w.id, from: makeWireNode(w.from), to: makeWireNode(w.to) }))
    .filter((w) => w.from && w.to);

  const netlist = buildCircuitNetlist({ breadboard, wires: netlistWires, terminals, internalLinks });

  // 3. Classify dynamic net drivers (fixed rails + driven GPIOs)
  const dynamicErrors = [];
  const netInfo = new Map();
  const ensureNet = (netId) => {
    if (!netInfo.has(netId)) {
      netInfo.set(netId, {
        powerTypes: new Set(),
        hasGround: false,
        unoPins: [],
        drivenOutputs: [],
        potWiperVoltage: null,
      });
    }
    return netInfo.get(netId);
  };

  for (const pin of unoPins) {
    const netId = netlist.getNetId(`uno:${pin.id}`);
    if (!netId) continue;
    const role = classifyUnoPin(pin);
    const entry = ensureNet(netId);
    entry.unoPins.push(pin);

    if (role === 'power_5v' || role === 'power_3v3' || role === 'power_vin') {
      entry.powerTypes.add(role);
    } else if (role === 'ground') {
      entry.hasGround = true;
    } else if (isGpioClass(role)) {
      const mode = pinModes[pin.id];
      if (isOutputMode(mode)) {
        const duty = mode === 'output_high'
          ? 1
          : mode === 'pwm'
            ? clamp(Number(pwmValues[pin.id] ?? 0), 0, 255) / 255
            : 0;
        entry.drivenOutputs.push({ pin, mode, duty, avgVoltage: 5.0 * duty });
      }
    }
  }

  // Helper: fixed net voltage for rails/outputs (returns null if undriven/floating)
  const getBaseNetDriver = (netId) => {
    const info = netInfo.get(netId);
    if (!info) return null;
    if (info.powerTypes.has('power_5v')) return { kind: 'power', voltage: 5.0, duty: 1.0, activeLow: false };
    if (info.powerTypes.has('power_3v3')) return { kind: 'power', voltage: 3.3, duty: 1.0, activeLow: false };
    if (info.powerTypes.has('power_vin')) return { kind: 'power', voltage: NOMINAL_VIN_VOLTAGE, duty: 1.0, activeLow: false };
    if (info.hasGround) return { kind: 'ground', voltage: 0.0, duty: 1.0, activeLow: false };
    if (info.drivenOutputs.length > 0) {
      const out = info.drivenOutputs[0];
      return {
        kind: out.mode === 'pwm' ? 'pwm' : 'gpio',
        voltage: out.avgVoltage,
        duty: out.duty,
        mode: out.mode,
      };
    }
    if (info.potWiperVoltage !== null) {
      return { kind: 'analog', voltage: info.potWiperVoltage, duty: 1.0, activeLow: false };
    }
    return null;
  };

  // 4. Recheck DYNAMIC netlist for shorts (catches pressed buttons & live pin modes!)
  for (const [netId, entry] of netInfo.entries()) {
    const powers = [...entry.powerTypes];
    if (entry.hasGround && powers.length > 0) {
      dynamicErrors.push({
        code: 'SHORT_POWER_TO_GND',
        netId,
        message: `Live short: ${powers.join(', ')} connected to GND on ${netId}.`,
      });
    }
    if (powers.length > 1) {
      dynamicErrors.push({
        code: 'SHORT_INCOMPATIBLE_POWER',
        netId,
        message: `Live short: incompatible rails (${powers.join(', ')}) on ${netId}.`,
      });
    }
    if (entry.drivenOutputs.length > 0 && (entry.hasGround || powers.length > 0)) {
      dynamicErrors.push({
        code: 'GPIO_OUTPUT_SHORT',
        netId,
        message: `Live short: output pin(s) ${entry.drivenOutputs.map((o) => o.pin.pin).join(', ')} shorted to ${entry.hasGround ? 'GND' : powers.join(', ')}.`,
      });
    }
    if (entry.drivenOutputs.length > 1) {
      const hasHigh = entry.drivenOutputs.some((o) => o.mode === 'output_high' || (o.mode === 'pwm' && o.duty > 0));
      const hasLow = entry.drivenOutputs.some((o) => o.mode === 'output_low' || o.mode === 'output' || (o.mode === 'pwm' && o.duty < 1));
      if (hasHigh && hasLow) {
        dynamicErrors.push({
          code: 'GPIO_OUTPUT_CONFLICT',
          netId,
          message: `Live conflict: opposing output pins shorted together on ${netId}.`,
        });
      }
    }
  }

  // Block simulation if either static blocking errors OR live dynamic shorts exist
  const staticBlocking = validation.errors.filter((e) => BLOCKING_ERROR_CODES.has(e.code));
  const blockedReasons = [
    ...staticBlocking.map((e) => ({ code: e.code, message: e.explanation })),
    ...dynamicErrors
      .filter((de) => !staticBlocking.some((se) => se.code === de.code && se.netIds?.includes(de.netId)))
      .map((de) => ({ code: de.code, message: de.message })),
  ];

  // Dynamic check: potentiometer wiper short risk
  const potStates = {};
  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (def?.id !== 'potentiometer_10k') continue;
    const t = clamp(Number(potPositions[inst.instanceId] ?? 0.5), 0, 1);
    const vccNet = netlist.getNetId(inst.terminalHoles.vcc);
    const wiperNet = netlist.getNetId(inst.terminalHoles.wiper);
    const gndNet = netlist.getNetId(inst.terminalHoles.gnd);

    const dA = getBaseNetDriver(vccNet);
    const dB = getBaseNetDriver(gndNet);
    const dW = getBaseNetDriver(wiperNet);

    const endRailA = dA && (dA.kind === 'power' || dA.kind === 'ground');
    const endRailB = dB && (dB.kind === 'power' || dB.kind === 'ground');
    const wiperRail = dW && (dW.kind === 'power' || dW.kind === 'ground');

    if (wiperRail && ((endRailA && vccNet !== wiperNet) || (endRailB && gndNet !== wiperNet))) {
      blockedReasons.push({
        code: 'POT_WIPER_SHORT_RISK',
        message: `Live short risk: potentiometer ${inst.instanceId} wiper is tied to a supply/GND rail while an end terminal reaches a different rail.`,
      });
    }

    let wiperVoltage = null;
    if (dA && dB) {
      wiperVoltage = Number((dB.voltage + t * (dA.voltage - dB.voltage)).toFixed(3));
      if (wiperNet) ensureNet(wiperNet).potWiperVoltage = wiperVoltage;
    }

    potStates[inst.instanceId] = {
      position: t,
      vccVoltage: dA ? dA.voltage : null,
      gndVoltage: dB ? dB.voltage : null,
      wiperVoltage,
      floating: wiperVoltage === null,
    };
  }

  if (blockedReasons.length > 0) {
    return {
      status: 'blocked',
      blocked: true,
      blockedReasons,
      validation,
      accuracy: 'Simulated',
      gpioReadings: {},
      analogReadings: {},
      ledStates: {},
      buzzerStates: {},
      buttonStates: {},
      potStates,
    };
  }

  // Build resistor adjacency graph for LED series-resistor path evaluation
  const resistorAdj = new Map();
  const addResEdge = (na, nb) => {
    if (!resistorAdj.has(na)) resistorAdj.set(na, new Set());
    if (!resistorAdj.has(nb)) resistorAdj.set(nb, new Set());
    resistorAdj.get(na).add(nb);
    resistorAdj.get(nb).add(na);
  };
  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (!def?.id.startsWith('resistor_')) continue;
    const na = netlist.getNetId(inst.terminalHoles.lead_a);
    const nb = netlist.getNetId(inst.terminalHoles.lead_b);
    if (na && nb && na !== nb) addResEdge(na, nb);
  }

  // Typical forward voltages (matches componentCatalog.js)
  const LED_VF = {
    led_red: 2.0,
    led_green: 2.2,
    led_blue: 3.2,
  };

  // Resolve effective driver reachable from a net (direct OR through ≥1 non-bypassed resistor)
  const resolveSideDriver = (startNet) => {
    const direct = getBaseNetDriver(startNet);
    if (direct) return { driver: direct, hasResistor: false, sourceNet: startNet };
    if (!startNet) return null;

    const visited = new Set([startNet]);
    const q = [startNet];
    while (q.length > 0) {
      const cur = q.shift();
      for (const nxt of resistorAdj.get(cur) || []) {
        if (visited.has(nxt)) continue;
        visited.add(nxt);
        const drv = getBaseNetDriver(nxt);
        if (drv) return { driver: drv, hasResistor: true, sourceNet: nxt };
        q.push(nxt);
      }
    }
    return null;
  };

  // Fix 1: Collect ALL distinct driven voltages reachable via non-bypassed resistors for INPUT/analog pins
  const resolveInputDriver = (startNet) => {
    const direct = getBaseNetDriver(startNet);
    if (direct) return { kind: 'direct', driver: direct, indeterminate: false };
    if (!startNet) return null;

    const visited = new Set([startNet]);
    const q = [startNet];
    const foundDrivers = [];
    const seenVoltages = new Set();

    while (q.length > 0) {
      const cur = q.shift();
      for (const nxt of resistorAdj.get(cur) || []) {
        if (visited.has(nxt)) continue;
        visited.add(nxt);
        const drv = getBaseNetDriver(nxt);
        if (drv) {
          const vKey = Number(drv.voltage).toFixed(2);
          if (!seenVoltages.has(vKey)) {
            seenVoltages.add(vKey);
            foundDrivers.push(drv);
          }
          // Stop traversing past a driven rail/output
        } else {
          q.push(nxt);
        }
      }
    }

    if (foundDrivers.length === 0) return null;
    if (foundDrivers.length > 1) return { kind: 'indeterminate', driver: null, indeterminate: true };
    return { kind: 'resistor', driver: foundDrivers[0], indeterminate: false };
  };

  // 5. Evaluate LEDs (active-high, active-low, PWM dimming, reversed, overcurrent risk, shared resistor)
  const ledStates = {};
  const resistorUsageByLitLed = new Map(); // resistorInstanceId -> Array<{ instanceId, vf }>

  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (!def?.id.startsWith('led_')) continue;

    const aNet = netlist.getNetId(inst.terminalHoles.anode);
    const kNet = netlist.getNetId(inst.terminalHoles.cathode);
    const aSide = resolveSideDriver(aNet);
    const kSide = resolveSideDriver(kNet);

    if (!aSide || !kSide) {
      ledStates[inst.instanceId] = { on: false, brightness: 0, reversed: false, overcurrentRisk: false, sharedResistor: false, status: 'off' };
      continue;
    }

    const hasSeriesResistor = aSide.hasResistor || kSide.hasResistor;
    const aDrv = aSide.driver;
    const kDrv = kSide.driver;

    // Determine forward brightness across all static & PWM combinations
    let brightness = 0;
    let reversed = false;

    if (aDrv.kind === 'pwm' && kDrv.kind === 'ground') {
      brightness = aDrv.duty;
    } else if (aDrv.kind === 'power' && kDrv.kind === 'pwm') {
      brightness = 1 - kDrv.duty;
    } else if (aDrv.kind === 'pwm' && kDrv.kind === 'power') {
      reversed = true;
    } else if (aDrv.kind === 'ground' && kDrv.kind === 'pwm') {
      reversed = true;
    } else {
      const dv = aDrv.voltage - kDrv.voltage;
      if (dv > 0.5) {
        brightness = clamp(dv / 5.0 >= 0.4 ? 1 : dv / 2.0, 0, 1);
      } else if (dv < -0.5) {
        reversed = true;
      }
    }

    brightness = Number(clamp(brightness, 0, 1).toFixed(3));

    if (reversed) {
      ledStates[inst.instanceId] = { on: false, brightness: 0, reversed: true, overcurrentRisk: false, sharedResistor: false, status: 'reversed' };
    } else if (brightness > 0 && !hasSeriesResistor) {
      ledStates[inst.instanceId] = { on: false, brightness: 0, reversed: false, overcurrentRisk: true, sharedResistor: false, status: 'overcurrent_risk' };
    } else {
      const isLit = brightness > 0;
      ledStates[inst.instanceId] = {
        on: isLit,
        brightness,
        reversed: false,
        overcurrentRisk: false,
        sharedResistor: false,
        status: isLit ? 'lit' : 'off',
      };

      // Fix 2: Track ONLY simultaneously forward-biased LEDs touching a single resistor
      if (isLit) {
        for (const rInst of instances) {
          const rDef = getComponentDef(rInst.componentTypeId);
          if (!rDef?.id.startsWith('resistor_')) continue;
          const rNa = netlist.getNetId(rInst.terminalHoles.lead_a);
          const rNb = netlist.getNetId(rInst.terminalHoles.lead_b);
          if (!rNa || !rNb || rNa === rNb) continue;
          if (rNa === aNet || rNb === aNet || rNa === kNet || rNb === kNet) {
            if (!resistorUsageByLitLed.has(rInst.instanceId)) {
              resistorUsageByLitLed.set(rInst.instanceId, []);
            }
            resistorUsageByLitLed.get(rInst.instanceId).push({
              instanceId: inst.instanceId,
              vf: LED_VF[def.id] ?? 2.0,
            });
          }
        }
      }
    }
  }

  // Apply Vf-clamping rule when ≥2 forward-biased LEDs share a single resistor simultaneously
  for (const group of resistorUsageByLitLed.values()) {
    if (group.length < 2) continue;
    const minVf = Math.min(...group.map((g) => g.vf));
    for (const entry of group) {
      const st = ledStates[entry.instanceId];
      if (!st) continue;
      st.sharedResistor = true;
      st.status = 'shared_resistor';
      // Higher-Vf LEDs (e.g. Blue 3.2V) stay off when clamped by lower-Vf LED (e.g. Red 2.0V)
      if (entry.vf > minVf + 0.1) {
        st.on = false;
        st.brightness = 0;
      }
    }
  }

  // 6. Evaluate piezo buzzers
  const buzzerStates = {};
  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (def?.id !== 'piezo_buzzer') continue;
    const pSide = resolveSideDriver(netlist.getNetId(inst.terminalHoles.pos));
    const nSide = resolveSideDriver(netlist.getNetId(inst.terminalHoles.neg));
    const active = Boolean(
      pSide &&
      nSide &&
      (
        (pSide.driver.kind === 'pwm' && pSide.driver.duty > 0 && pSide.driver.duty < 1) ||
        (nSide.driver.kind === 'pwm' && nSide.driver.duty > 0 && nSide.driver.duty < 1) ||
        Math.abs(pSide.driver.voltage - nSide.driver.voltage) > 0.5
      ),
    );
    buzzerStates[inst.instanceId] = { active, status: active ? 'active' : 'silent' };
  }

  // 7. Evaluate push-button states
  const buttonStates = {};
  for (const inst of instances) {
    const def = getComponentDef(inst.componentTypeId);
    if (def?.id !== 'push_button') continue;
    buttonStates[inst.instanceId] = { pressed: Boolean(pressedButtons[inst.instanceId]) };
  }

  // 8. Evaluate Arduino GPIO input readings & 10-bit ADC (5V ref)
  const gpioReadings = {};
  const analogReadings = {};

  for (const pin of unoPins) {
    const role = classifyUnoPin(pin);
    if (!isGpioClass(role)) continue;
    const mode = pinModes[pin.id] || 'input';
    const netId = netlist.getNetId(`uno:${pin.id}`);

    if (isOutputMode(mode)) {
      const duty = mode === 'output_high' ? 1 : mode === 'pwm' ? clamp(Number(pwmValues[pin.id] ?? 0), 0, 255) / 255 : 0;
      gpioReadings[pin.id] = { mode, state: duty >= 0.5 ? 'HIGH' : 'LOW', voltage: Number((5.0 * duty).toFixed(2)), duty, floating: false };
      continue;
    }

    // Input or INPUT_PULLUP (direct driver overrides resistor; external resistor overrides internal pull-up)
    const resolved = netId ? resolveInputDriver(netId) : null;
    if (resolved?.indeterminate) {
      gpioReadings[pin.id] = { mode, state: 'INDETERMINATE', voltage: null, floating: false, indeterminate: true };
      if (pin.categories?.includes('Analog')) {
        analogReadings[pin.id] = {
          voltage: null,
          adc: null,
          referenceVoltage: ADC_REF_VOLTAGE,
          floating: false,
          indeterminate: true,
        };
      }
    } else if (resolved?.driver) {
      const v = resolved.driver.voltage;
      gpioReadings[pin.id] = {
        mode,
        state: v >= 3.0 ? 'HIGH' : v <= 1.5 ? 'LOW' : 'INTERMEDIATE',
        voltage: Number(v.toFixed(2)),
        floating: false,
        indeterminate: false,
      };
      if (pin.categories?.includes('Analog')) {
        analogReadings[pin.id] = {
          voltage: Number(v.toFixed(2)),
          adc: clamp(Math.round((v / ADC_REF_VOLTAGE) * 1023), 0, 1023),
          referenceVoltage: ADC_REF_VOLTAGE,
          floating: false,
          indeterminate: false,
        };
      }
    } else if (mode === 'input_pullup') {
      gpioReadings[pin.id] = { mode, state: 'HIGH', voltage: 5.0, floating: false, indeterminate: false };
    } else {
      gpioReadings[pin.id] = { mode, state: 'FLOATING', voltage: null, floating: true, indeterminate: false };
      if (pin.categories?.includes('Analog')) {
        analogReadings[pin.id] = { voltage: null, adc: null, referenceVoltage: ADC_REF_VOLTAGE, floating: true, indeterminate: false };
      }
    }
  }

  return {
    status: 'ok',
    blocked: false,
    blockedReasons: [],
    validation,
    accuracy: 'Simulated',
    gpioReadings,
    analogReadings,
    ledStates,
    buzzerStates,
    buttonStates,
    potStates,
  };
}
