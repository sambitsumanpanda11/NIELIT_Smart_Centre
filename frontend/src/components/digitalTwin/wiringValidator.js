/**
 * Pure, testable wiring definitions and safety validator for Phase 3.
 * Simplified simulation — does not execute real firmware or code.
 *
 * Sensor choice: DS18B20 (Maxim/Analog Devices)
 * - Interface: Digital 1-Wire (works on Arduino Uno, ESP32, AND Raspberry Pi with NO ADC required)
 * - Supply voltage: 3.0V – 5.5V (power from 3.3V on ESP32 & Raspberry Pi so pull-up stays <= 3.3V!)
 * - TO-92 pinout (flat face forward, left to right): 1=GND, 2=DQ (Data), 3=VDD
 * - Requires a 4.7 kΩ pull-up resistor between DQ and VDD.
 */

export const BOARD_PINS = {
  uno: {
    id: 'uno',
    name: 'Arduino Uno Rev3',
    logicVoltage: 5,
    pins: [
      { id: '5V', label: '5V', kind: 'power5v', voltage: 5 },
      { id: '3V3', label: '3.3V', kind: 'power3v3', voltage: 3.3 },
      { id: 'GND', label: 'GND', kind: 'gnd', voltage: 0 },
      { id: 'D13', label: 'D13 (LED)', kind: 'gpio', voltage: 5 },
      { id: 'D2', label: 'D2 (Digital)', kind: 'gpio', voltage: 5 },
      { id: 'D4', label: 'D4 (1-Wire)', kind: 'gpio', voltage: 5 },
    ],
    recommended: {
      ledGpio: 'D13',
      buttonGpio: 'D2',
      tempGpio: 'D4',
      tempPower: '5V',
    },
  },
  esp32: {
    id: 'esp32',
    name: 'ESP32 DevKit (3.3V logic)',
    logicVoltage: 3.3,
    pins: [
      { id: '5V', label: 'VIN / 5V', kind: 'power5v', voltage: 5 },
      { id: '3V3', label: '3V3', kind: 'power3v3', voltage: 3.3 },
      { id: 'GND', label: 'GND', kind: 'gnd', voltage: 0 },
      { id: 'GPIO2', label: 'GPIO2 (LED)', kind: 'gpio', voltage: 3.3 },
      { id: 'GPIO4', label: 'GPIO4 (1-Wire)', kind: 'gpio', voltage: 3.3 },
      { id: 'GPIO15', label: 'GPIO15 (Button)', kind: 'gpio', voltage: 3.3 },
    ],
    recommended: {
      ledGpio: 'GPIO2',
      buttonGpio: 'GPIO15',
      tempGpio: 'GPIO4',
      tempPower: '3V3',
    },
  },
  rpi: {
    id: 'rpi',
    name: 'Raspberry Pi 4B (3.3V logic)',
    logicVoltage: 3.3,
    pins: [
      { id: '5V', label: 'Pin 2 (5V)', kind: 'power5v', voltage: 5 },
      { id: '3V3', label: 'Pin 1 (3.3V)', kind: 'power3v3', voltage: 3.3 },
      { id: 'GND', label: 'Pin 6 (GND)', kind: 'gnd', voltage: 0 },
      { id: 'GPIO17', label: 'Pin 11 (GPIO17)', kind: 'gpio', voltage: 3.3 },
      { id: 'GPIO27', label: 'Pin 13 (GPIO27)', kind: 'gpio', voltage: 3.3 },
      { id: 'GPIO4', label: 'Pin 7 (GPIO4 / 1-Wire)', kind: 'gpio', voltage: 3.3 },
    ],
    recommended: {
      ledGpio: 'GPIO17',
      buttonGpio: 'GPIO27',
      tempGpio: 'GPIO4',
      tempPower: '3V3',
    },
  },
};

export const MISSION_META = {
  led: {
    id: 'led',
    title: 'Blink an LED',
    goal: 'Drive an LED safely through a 220 Ω current-limiting resistor to GND.',
    componentPins: [
      { id: 'R220_A', label: '220Ω Leg A', kind: 'resistor' },
      { id: 'R220_B', label: '220Ω Leg B', kind: 'resistor' },
      { id: 'LED_A', label: 'LED Anode (+)', kind: 'led_pos' },
      { id: 'LED_K', label: 'LED Cathode (−)', kind: 'led_neg' },
    ],
    hint: (rec) => `${rec.ledGpio} → 220Ω Leg A, 220Ω Leg B → LED Anode (+), LED Cathode (−) → GND.`,
  },
  button: {
    id: 'button',
    title: 'Read a Button',
    goal: 'Wire a momentary push-button between a GPIO pin (with internal pull-up assumed) and GND.',
    componentPins: [
      { id: 'BTN_1', label: 'Button Pin 1', kind: 'button' },
      { id: 'BTN_2', label: 'Button Pin 2', kind: 'button' },
    ],
    hint: (rec) => `${rec.buttonGpio} → Button Pin 1, Button Pin 2 → GND (internal INPUT_PULLUP / PUD_UP).`,
  },
  temp: {
    id: 'temp',
    title: 'Read a Temperature Sensor (DS18B20)',
    goal: 'Wire a digital DS18B20 1-Wire sensor (3.0–5.5 V, no ADC needed) with its 4.7 kΩ pull-up resistor.',
    datasheetNote:
      'DS18B20 (TO-92, digital 1-Wire): Pin 1 = GND, Pin 2 = DQ (Data), Pin 3 = VDD (3.0–5.5 V). Requires a 4.7 kΩ pull-up resistor between DQ and VDD. Safe on Raspberry Pi because it is digital (no analog input required).',
    componentPins: [
      { id: 'DS_GND', label: 'DS18B20 Pin 1 (GND)', kind: 'sensor_gnd' },
      { id: 'DS_DQ', label: 'DS18B20 Pin 2 (DQ Data)', kind: 'sensor_data' },
      { id: 'DS_VDD', label: 'DS18B20 Pin 3 (VDD)', kind: 'sensor_vdd' },
      { id: 'R4K7_A', label: '4.7kΩ Leg A', kind: 'pullup' },
      { id: 'R4K7_B', label: '4.7kΩ Leg B', kind: 'pullup' },
    ],
    hint: (rec) =>
      `DS_GND → GND, DS_VDD → ${rec.tempPower}, DS_DQ → ${rec.tempGpio}, and 4.7kΩ across DS_DQ ↔ DS_VDD.`,
  },
};

function makeAdj(wires) {
  const adj = new Map();
  const add = (a, b) => {
    if (!adj.has(a)) adj.set(a, new Set());
    adj.get(a).add(b);
  };
  for (const w of wires) {
    if (!w || !w.from || !w.to || w.from === w.to) continue;
    add(w.from, w.to);
    add(w.to, w.from);
  }
  return adj;
}

function isConnected(adj, start, goal, blockedNodes = new Set()) {
  if (start === goal) return true;
  if (blockedNodes.has(start) || blockedNodes.has(goal)) return false;
  const visited = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.shift();
    const neighbors = adj.get(cur);
    if (!neighbors) continue;
    for (const nxt of neighbors) {
      if (nxt === goal) return true;
      if (!visited.has(nxt) && !blockedNodes.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  return false;
}

function hasDirectEdge(wires, a, b) {
  return wires.some(
    (w) => (w.from === a && w.to === b) || (w.from === b && w.to === a)
  );
}

/**
 * Validates a list of user wires `{ from, to }` for a given board & mission.
 * Returns `{ isValid, errors: Array<{ code, severity, message }> }`.
 */
export function validateWiring(boardKey, missionKey, wires = []) {
  const board = BOARD_PINS[boardKey];
  const mission = MISSION_META[missionKey];
  if (!board || !mission) {
    return {
      isValid: false,
      errors: [{ code: 'INVALID_CONFIG', severity: 'error', message: 'Unknown board or mission.' }],
    };
  }

  const errors = [];
  const adj = makeAdj(wires);
  const rec = board.recommended;

  // 1. Short circuit check: direct wire path between any power rail and GND
  for (const pwr of ['5V', '3V3']) {
    if (isConnected(adj, pwr, 'GND')) {
      errors.push({
        code: 'SHORT_CIRCUIT',
        severity: 'danger',
        message: `Short circuit detected: ${pwr} is connected directly to GND. Remove that wire immediately.`,
      });
    }
  }

  // 2. 5V into a 3.3V pin check (ESP32 and Raspberry Pi)
  if (board.logicVoltage < 5) {
    if (isConnected(adj, '5V', '3V3')) {
      errors.push({
        code: 'OVERVOLTAGE_5V_TO_3V3',
        severity: 'danger',
        message: `Damage risk: 5V is connected directly to the 3.3V rail on ${board.name}.`,
      });
    }
    for (const pin of board.pins) {
      if (pin.kind === 'gpio' && pin.voltage < 5 && isConnected(adj, '5V', pin.id)) {
        errors.push({
          code: 'OVERVOLTAGE_5V_TO_3V3',
          severity: 'danger',
          message: `Damage risk: 5V is connected to ${pin.id}, which is a 3.3V-only pin on ${board.name} (not 5V tolerant).`,
        });
      }
    }
  }

  // 3. Mission-specific checks
  if (missionKey === 'led') {
    const gpio = rec.ledGpio;
    // Check if LED anode is connected directly to GPIO or power without the 220Ω resistor
    const directGpioToLed = isConnected(adj, gpio, 'LED_A', new Set(['R220_A', 'R220_B']));
    const direct5vToLed = isConnected(adj, '5V', 'LED_A', new Set(['R220_A', 'R220_B']));
    const direct3v3ToLed = isConnected(adj, '3V3', 'LED_A', new Set(['R220_A', 'R220_B']));

    if (directGpioToLed || direct5vToLed || direct3v3ToLed) {
      errors.push({
        code: 'MISSING_RESISTOR',
        severity: 'danger',
        message: 'Missing 220 Ω current-limiting resistor! Put the 220 Ω resistor in series between the output pin and LED Anode (+) to avoid burning out the LED.',
      });
    }

    const throughResistor =
      (isConnected(adj, gpio, 'R220_A') && isConnected(adj, 'R220_B', 'LED_A')) ||
      (isConnected(adj, gpio, 'R220_B') && isConnected(adj, 'R220_A', 'LED_A'));

    if (!throughResistor && !directGpioToLed) {
      errors.push({
        code: 'LED_ANODE_UNWIRED',
        severity: 'warning',
        message: `Connect ${gpio} through the 220 Ω resistor to LED Anode (+).`,
      });
    }

    if (!isConnected(adj, 'LED_K', 'GND')) {
      errors.push({
        code: 'LED_CATHODE_UNWIRED',
        severity: 'warning',
        message: 'Connect LED Cathode (−) to GND to complete the circuit.',
      });
    }
  } else if (missionKey === 'button') {
    const gpio = rec.buttonGpio;
    const pathA = isConnected(adj, gpio, 'BTN_1') && isConnected(adj, 'BTN_2', 'GND');
    const pathB = isConnected(adj, gpio, 'BTN_2') && isConnected(adj, 'BTN_1', 'GND');

    if (!pathA && !pathB) {
      errors.push({
        code: 'BUTTON_INCOMPLETE',
        severity: 'warning',
        message: `Connect ${gpio} to one side of the button and GND to the other side (uses internal pull-up resistor).`,
      });
    }
  } else if (missionKey === 'temp') {
    const gpio = rec.tempGpio;
    const vddTarget = rec.tempPower;

    if (!isConnected(adj, 'DS_GND', 'GND')) {
      errors.push({
        code: 'SENSOR_GND_MISSING',
        severity: 'warning',
        message: 'Connect DS18B20 Pin 1 (GND) to GND.',
      });
    }

    if (board.logicVoltage < 5 && isConnected(adj, 'DS_VDD', '5V')) {
      errors.push({
        code: 'OVERVOLTAGE_5V_TO_3V3',
        severity: 'danger',
        message: `On ${board.name}, power DS18B20 Pin 3 (VDD) from 3.3V (not 5V) so the 4.7 kΩ pull-up keeps DQ at a safe 3.3V logic level.`,
      });
    } else if (!isConnected(adj, 'DS_VDD', vddTarget)) {
      errors.push({
        code: 'SENSOR_VDD_MISSING',
        severity: 'warning',
        message: `Connect DS18B20 Pin 3 (VDD) to ${vddTarget}.`,
      });
    }

    if (!isConnected(adj, 'DS_DQ', gpio)) {
      errors.push({
        code: 'SENSOR_DATA_MISSING',
        severity: 'warning',
        message: `Connect DS18B20 Pin 2 (DQ Data) to ${gpio}.`,
      });
    }

    // Check 4.7kΩ pull-up across DS_DQ and DS_VDD
    const pullupOk =
      (hasDirectEdge(wires, 'R4K7_A', 'DS_DQ') && hasDirectEdge(wires, 'R4K7_B', 'DS_VDD')) ||
      (hasDirectEdge(wires, 'R4K7_B', 'DS_DQ') && hasDirectEdge(wires, 'R4K7_A', 'DS_VDD')) ||
      (isConnected(adj, 'R4K7_A', 'DS_DQ', new Set(['R4K7_B'])) && isConnected(adj, 'R4K7_B', 'DS_VDD', new Set(['R4K7_A']))) ||
      (isConnected(adj, 'R4K7_B', 'DS_DQ', new Set(['R4K7_A'])) && isConnected(adj, 'R4K7_A', 'DS_VDD', new Set(['R4K7_B'])));

    if (!pullupOk) {
      errors.push({
        code: 'MISSING_RESISTOR',
        severity: 'danger',
        message: 'Missing 4.7 kΩ pull-up resistor between DS18B20 Pin 2 (DQ) and Pin 3 (VDD). The 1-Wire bus requires this pull-up to read reliable temperatures.',
      });
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
