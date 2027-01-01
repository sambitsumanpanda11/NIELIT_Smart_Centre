/**
 * Adaptive 3-level hint engine for Phase 3 Wiring Practice.
 * - Reads board names and logic voltages from iotBoardsData.js (single source of truth).
 * - Never places or mutates wires; only describes and highlights the next step.
 * - Always prioritizes explaining an existing wiring/safety error before suggesting the next step.
 */

import { IOT_BOARDS } from './iotBoardsData.js';
import { BOARD_PINS, validateWiring } from './wiringValidator.js';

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

function isConnected(adj, start, goal, blocked = new Set()) {
  if (start === goal) return true;
  if (blocked.has(start) || blocked.has(goal)) return false;
  const visited = new Set([start]);
  const q = [start];
  while (q.length > 0) {
    const cur = q.shift();
    const nbrs = adj.get(cur);
    if (!nbrs) continue;
    for (const n of nbrs) {
      if (n === goal) return true;
      if (!visited.has(n) && !blocked.has(n)) {
        visited.add(n);
        q.push(n);
      }
    }
  }
  return false;
}

function pinVoltageText(boardKey, pinId) {
  const board = BOARD_PINS[boardKey];
  const boardMeta = IOT_BOARDS[boardKey];
  if (!board || !boardMeta) return '';
  const pin = board.pins.find((p) => p.id === pinId);
  if (pin) {
    if (pin.kind === 'gnd') return '0V (GND)';
    if (pin.kind === 'power5v') return '5V rail';
    if (pin.kind === 'power3v3') return '3.3V rail';
    return `${boardMeta.logicVoltage} logic`;
  }
  if (pinId.startsWith('R220_')) return '220 Ω resistor terminal';
  if (pinId === 'LED_A') return 'LED positive anode (+)';
  if (pinId === 'LED_K') return 'LED negative cathode (−)';
  if (pinId.startsWith('BTN_')) return 'push-button terminal';
  if (pinId === 'DS_GND') return 'DS18B20 Pin 1 (GND)';
  if (pinId === 'DS_DQ') return 'DS18B20 Pin 2 (1-Wire data)';
  if (pinId === 'DS_VDD') return 'DS18B20 Pin 3 (3.0–5.5V supply)';
  if (pinId.startsWith('R4K7_')) return '4.7 kΩ pull-up terminal';
  return pinId;
}

function getRequiredSteps(boardKey, missionKey, adj, wires) {
  const board = BOARD_PINS[boardKey];
  const boardMeta = IOT_BOARDS[boardKey];
  const rec = board.recommended;
  const vText = boardMeta.logicVoltage;

  if (missionKey === 'led') {
    const g = rec.ledGpio;
    const directA = isConnected(adj, g, 'R220_A') || isConnected(adj, 'R220_A', 'LED_A');
    const swapped =
      isConnected(adj, g, 'R220_B') || isConnected(adj, 'R220_B', 'LED_A');
    const useAFirst = directA || !swapped;
    const firstLeg = useAFirst ? 'R220_A' : 'R220_B';
    const secondLeg = useAFirst ? 'R220_B' : 'R220_A';

    return [
      {
        done: isConnected(adj, g, firstLeg),
        component: '220 Ω Resistor',
        componentPins: ['R220_A', 'R220_B'],
        from: g,
        to: firstLeg,
        stepText: `Connect ${g} (${vText} logic on ${boardMeta.name}) to one leg of the 220 Ω resistor to limit current.`,
      },
      {
        done: isConnected(adj, secondLeg, 'LED_A'),
        component: 'LED (Anode +)',
        componentPins: ['LED_A', 'LED_K'],
        from: secondLeg,
        to: 'LED_A',
        stepText: `Connect the free leg of the 220 Ω resistor to the LED Anode (+).`,
      },
      {
        done: isConnected(adj, 'LED_K', 'GND'),
        component: 'LED (Cathode −)',
        componentPins: ['LED_K'],
        from: 'LED_K',
        to: 'GND',
        stepText: `Complete the LED circuit by connecting LED Cathode (−) to GND (0V).`,
      },
    ];
  }

  if (missionKey === 'button') {
    const g = rec.buttonGpio;
    const btn1Gpio = isConnected(adj, g, 'BTN_1');
    const btn2Gpio = isConnected(adj, g, 'BTN_2');
    const gpioPin = btn2Gpio ? 'BTN_2' : 'BTN_1';
    const gndPin = gpioPin === 'BTN_1' ? 'BTN_2' : 'BTN_1';

    return [
      {
        done: btn1Gpio || btn2Gpio,
        component: 'Push-Button',
        componentPins: ['BTN_1', 'BTN_2'],
        from: g,
        to: gpioPin,
        stepText: `Connect ${g} (${vText} logic on ${boardMeta.name}) to one side of the push-button (internal pull-up assumed).`,
      },
      {
        done: isConnected(adj, gndPin, 'GND'),
        component: 'Push-Button',
        componentPins: ['BTN_1', 'BTN_2'],
        from: gndPin,
        to: 'GND',
        stepText: `Connect the other side of the push-button to GND (0V) so pressing it pulls ${g} LOW.`,
      },
    ];
  }

  // DS18B20 temperature sensor (digital 1-Wire)
  const g = rec.tempGpio;
  const pwr = rec.tempPower;
  const pwrLabel = pwr === '5V' ? '5V' : '3.3V';
  const pullupOk =
    (isConnected(adj, 'R4K7_A', 'DS_DQ', new Set(['R4K7_B'])) &&
      isConnected(adj, 'R4K7_B', 'DS_VDD', new Set(['R4K7_A']))) ||
    (isConnected(adj, 'R4K7_B', 'DS_DQ', new Set(['R4K7_A'])) &&
      isConnected(adj, 'R4K7_A', 'DS_VDD', new Set(['R4K7_B'])));

  const rToDq = isConnected(adj, 'R4K7_B', 'DS_DQ', new Set(['R4K7_A'])) ? 'R4K7_B' : 'R4K7_A';
  const rToVdd = rToDq === 'R4K7_A' ? 'R4K7_B' : 'R4K7_A';

  return [
    {
      done: isConnected(adj, 'DS_GND', 'GND'),
      component: 'DS18B20 Sensor',
      componentPins: ['DS_GND', 'DS_DQ', 'DS_VDD'],
      from: 'DS_GND',
      to: 'GND',
      stepText: 'Connect DS18B20 Pin 1 (GND) to GND (0V).',
    },
    {
      done: isConnected(adj, 'DS_VDD', pwr),
      component: 'DS18B20 Sensor',
      componentPins: ['DS_VDD'],
      from: 'DS_VDD',
      to: pwr,
      stepText: `Power DS18B20 Pin 3 (VDD, 3.0–5.5 V) from ${pwr} (${pwrLabel}) on ${boardMeta.name}.`,
    },
    {
      done: isConnected(adj, 'DS_DQ', g),
      component: 'DS18B20 Sensor',
      componentPins: ['DS_DQ'],
      from: 'DS_DQ',
      to: g,
      stepText: `Connect DS18B20 Pin 2 (DQ 1-Wire data) to ${g} (${vText} logic).`,
    },
    {
      done: pullupOk || isConnected(adj, rToDq, 'DS_DQ', new Set([rToVdd])),
      component: '4.7 kΩ Pull-up Resistor',
      componentPins: ['R4K7_A', 'R4K7_B'],
      from: rToDq,
      to: 'DS_DQ',
      stepText: 'Start the 4.7 kΩ pull-up resistor by connecting one leg to DS18B20 Pin 2 (DQ).',
    },
    {
      done: pullupOk || isConnected(adj, rToVdd, 'DS_VDD', new Set([rToDq])),
      component: '4.7 kΩ Pull-up Resistor',
      componentPins: ['R4K7_A', 'R4K7_B'],
      from: rToVdd,
      to: 'DS_VDD',
      stepText: 'Finish the 4.7 kΩ pull-up by connecting its other leg to DS18B20 Pin 3 (VDD).',
    },
  ];
}

/**
 * Returns a hint for the current board, mission, and wires WITHOUT modifying `wires`.
 * `level` is clamped to 1, 2, or 3.
 */
export function getNextHint(boardKey, missionKey, wires = [], level = 1) {
  const safeLevel = Math.max(1, Math.min(3, Number(level) || 1));
  const validation = validateWiring(boardKey, missionKey, wires);

  if (validation.isValid) {
    return {
      kind: 'complete',
      level: safeLevel,
      message: 'Circuit is complete and passes safety checks! Click Run Simulation to test it.',
      highlightComponent: null,
      highlightPins: [],
      highlightText: null,
      guideWire: null,
    };
  }

  // Always explain safety/wrong-wire errors FIRST before suggesting the next missing wire.
  const dangerErr = validation.errors.find((e) => e.severity === 'danger');
  if (
    dangerErr &&
    (dangerErr.code === 'SHORT_CIRCUIT' ||
      dangerErr.code === 'OVERVOLTAGE_5V_TO_3V3' ||
      (dangerErr.code === 'MISSING_RESISTOR' && missionKey === 'led'))
  ) {
    return {
      kind: 'fix_error',
      level: safeLevel,
      errorCode: dangerErr.code,
      message: `Fix this error first: ${dangerErr.message}`,
      highlightComponent: null,
      highlightPins: [],
      highlightText: 'No new wire is suggested until the unsafe wire is removed (use Undo or Delete wire).',
      guideWire: null,
    };
  }

  const adj = makeAdj(wires);
  const steps = getRequiredSteps(boardKey, missionKey, adj, wires);
  const nextStep = steps.find((s) => !s.done);

  if (!nextStep) {
    const firstErr = validation.errors[0];
    return {
      kind: 'fix_error',
      level: safeLevel,
      errorCode: firstErr?.code || 'INCOMPLETE',
      message: firstErr ? firstErr.message : 'Check your connections and try again.',
      highlightComponent: null,
      highlightPins: [],
      highlightText: null,
      guideWire: null,
    };
  }

  const fromV = pinVoltageText(boardKey, nextStep.from);
  const toV = pinVoltageText(boardKey, nextStep.to);

  return {
    kind: 'step',
    level: safeLevel,
    message: nextStep.stepText,
    highlightComponent: safeLevel >= 2 ? nextStep.component : null,
    highlightPins:
      safeLevel === 2
        ? nextStep.componentPins
        : safeLevel === 3
          ? [nextStep.from, nextStep.to]
          : [],
    highlightText:
      safeLevel === 2
        ? `Highlighted component (dashed amber ring): ${nextStep.component} (${nextStep.componentPins.join(', ')}).`
        : safeLevel === 3
          ? `Highlighted pins & faded dashed guide wire: connect ${nextStep.from} (${fromV}) to ${nextStep.to} (${toV}). Place this wire yourself.`
          : null,
    guideWire: safeLevel === 3 ? { from: nextStep.from, to: nextStep.to } : null,
  };
}
