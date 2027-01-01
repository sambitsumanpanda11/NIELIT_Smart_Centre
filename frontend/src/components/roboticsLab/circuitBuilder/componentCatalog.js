/**
 * Pure JavaScript Electronic Component Catalog (Zero React / Three.js dependencies)
 * Dimensions use Three.js scene scale: 1 unit = 10 mm, standard breadboard pitch = 0.254 (2.54 mm).
 */

export const CIRCUIT_COMPONENT_CATEGORIES = [
  'Indicators',
  'Passives',
  'Inputs',
  'Outputs',
  'Wiring',
];

export const COMPONENT_CATALOG = {
  led_red: {
    id: 'led_red',
    name: 'LED (Red, 5mm)',
    category: 'Indicators',
    color: '#ef4444',
    defaultRotationDeg: 0,
    dimensionsMm: { width: 5.0, depth: 5.0, height: 8.6 },
    accuracy: 'Verified',
    specs: {
      'Forward Voltage (Vf)': '1.8 – 2.2 V (typical 2.0 V)',
      'Forward Current (If)': '20 mA max recommended',
      Polarity: 'Long leg = Anode (+), flat side = Cathode (−)',
    },
    terminals: [
      { id: 'anode', label: 'Anode (+)', role: 'input', colOffset: 0, rowOffset: 0 },
      { id: 'cathode', label: 'Cathode (−)', role: 'output', colOffset: 1, rowOffset: 0 },
    ],
  },
  led_green: {
    id: 'led_green',
    name: 'LED (Green, 5mm)',
    category: 'Indicators',
    color: '#22c55e',
    defaultRotationDeg: 0,
    dimensionsMm: { width: 5.0, depth: 5.0, height: 8.6 },
    accuracy: 'Verified',
    specs: {
      'Forward Voltage (Vf)': '2.0 – 3.0 V (typical 2.2 V)',
      'Forward Current (If)': '20 mA max recommended',
      Polarity: 'Long leg = Anode (+), flat side = Cathode (−)',
    },
    terminals: [
      { id: 'anode', label: 'Anode (+)', role: 'input', colOffset: 0, rowOffset: 0 },
      { id: 'cathode', label: 'Cathode (−)', role: 'output', colOffset: 1, rowOffset: 0 },
    ],
  },
  led_blue: {
    id: 'led_blue',
    name: 'LED (Blue, 5mm)',
    category: 'Indicators',
    color: '#3b82f6',
    defaultRotationDeg: 0,
    dimensionsMm: { width: 5.0, depth: 5.0, height: 8.6 },
    accuracy: 'Verified',
    specs: {
      'Forward Voltage (Vf)': '3.0 – 3.4 V (typical 3.2 V)',
      'Forward Current (If)': '20 mA max recommended',
      Polarity: 'Long leg = Anode (+), flat side = Cathode (−)',
    },
    terminals: [
      { id: 'anode', label: 'Anode (+)', role: 'input', colOffset: 0, rowOffset: 0 },
      { id: 'cathode', label: 'Cathode (−)', role: 'output', colOffset: 1, rowOffset: 0 },
    ],
  },
  resistor_220: {
    id: 'resistor_220',
    name: 'Resistor 220 Ω (1/4 W)',
    category: 'Passives',
    resistanceOhms: 220,
    bands: ['#ef4444', '#ef4444', '#78350f', '#eab308'],
    defaultRotationDeg: 0,
    dimensionsMm: { width: 6.3, depth: 2.3, height: 2.3 },
    accuracy: 'Verified',
    specs: {
      Resistance: '220 Ω ±5% (Red–Red–Brown–Gold)',
      Power: '0.25 W (1/4 W) carbon/metal film',
      'Common Use': 'Current-limiting resistor for 5 V LEDs',
    },
    terminals: [
      { id: 'lead_a', label: 'Lead A', role: 'passive', colOffset: 0, rowOffset: 0 },
      { id: 'lead_b', label: 'Lead B', role: 'passive', colOffset: 3, rowOffset: 0 },
    ],
  },
  resistor_1k: {
    id: 'resistor_1k',
    name: 'Resistor 1 kΩ (1/4 W)',
    category: 'Passives',
    resistanceOhms: 1000,
    bands: ['#78350f', '#0f172a', '#ef4444', '#eab308'],
    defaultRotationDeg: 0,
    dimensionsMm: { width: 6.3, depth: 2.3, height: 2.3 },
    accuracy: 'Verified',
    specs: {
      Resistance: '1 kΩ ±5% (Brown–Black–Red–Gold)',
      Power: '0.25 W (1/4 W)',
      'Common Use': 'Transistor base drive / signal protection',
    },
    terminals: [
      { id: 'lead_a', label: 'Lead A', role: 'passive', colOffset: 0, rowOffset: 0 },
      { id: 'lead_b', label: 'Lead B', role: 'passive', colOffset: 3, rowOffset: 0 },
    ],
  },
  resistor_4k7: {
    id: 'resistor_4k7',
    name: 'Resistor 4.7 kΩ (1/4 W)',
    category: 'Passives',
    resistanceOhms: 4700,
    bands: ['#eab308', '#7c3aed', '#ef4444', '#eab308'],
    defaultRotationDeg: 0,
    dimensionsMm: { width: 6.3, depth: 2.3, height: 2.3 },
    accuracy: 'Verified',
    specs: {
      Resistance: '4.7 kΩ ±5% (Yellow–Violet–Red–Gold)',
      Power: '0.25 W (1/4 W)',
      'Common Use': 'I2C / DS18B20 1-Wire pull-up resistor',
    },
    terminals: [
      { id: 'lead_a', label: 'Lead A', role: 'passive', colOffset: 0, rowOffset: 0 },
      { id: 'lead_b', label: 'Lead B', role: 'passive', colOffset: 3, rowOffset: 0 },
    ],
  },
  resistor_10k: {
    id: 'resistor_10k',
    name: 'Resistor 10 kΩ (1/4 W)',
    category: 'Passives',
    resistanceOhms: 10000,
    bands: ['#78350f', '#0f172a', '#f97316', '#eab308'],
    defaultRotationDeg: 0,
    dimensionsMm: { width: 6.3, depth: 2.3, height: 2.3 },
    accuracy: 'Verified',
    specs: {
      Resistance: '10 kΩ ±5% (Brown–Black–Orange–Gold)',
      Power: '0.25 W (1/4 W)',
      'Common Use': 'Push-button pull-down / pull-up resistor',
    },
    terminals: [
      { id: 'lead_a', label: 'Lead A', role: 'passive', colOffset: 0, rowOffset: 0 },
      { id: 'lead_b', label: 'Lead B', role: 'passive', colOffset: 3, rowOffset: 0 },
    ],
  },
  push_button: {
    id: 'push_button',
    name: 'Tactile Push Button (6×6 mm)',
    category: 'Inputs',
    defaultRotationDeg: 0,
    dimensionsMm: { width: 6.0, depth: 6.0, height: 5.0 },
    accuracy: 'Verified',
    specs: {
      Type: 'SPST momentary normally-open (NO)',
      'Lead Spacing': 'Spans central DIP channel (6.5 mm)',
    },
    terminals: [
      { id: 'pin_1a', label: 'Side 1A', role: 'switch_a', colOffset: 0, rowOffset: 0 },
      { id: 'pin_1b', label: 'Side 1B', role: 'switch_a', colOffset: 0, rowOffset: 2 },
      { id: 'pin_2a', label: 'Side 2A', role: 'switch_b', colOffset: 2, rowOffset: 0 },
      { id: 'pin_2b', label: 'Side 2B', role: 'switch_b', colOffset: 2, rowOffset: 2 },
    ],
    internalLinks: [
      ['pin_1a', 'pin_1b'],
      ['pin_2a', 'pin_2b'],
    ],
  },
  potentiometer_10k: {
    id: 'potentiometer_10k',
    name: 'Potentiometer (10 kΩ Linear)',
    category: 'Inputs',
    defaultRotationDeg: 0,
    dimensionsMm: { width: 9.5, depth: 9.5, height: 15.0 },
    accuracy: 'Verified',
    specs: {
      Resistance: '10 kΩ linear taper (B10K)',
      Pins: 'VCC / Wiper (Signal) / GND',
    },
    terminals: [
      { id: 'vcc', label: 'End A (VCC)', role: 'power', colOffset: 0, rowOffset: 0 },
      { id: 'wiper', label: 'Wiper (OUT)', role: 'analog', colOffset: 1, rowOffset: 0 },
      { id: 'gnd', label: 'End B (GND)', role: 'ground', colOffset: 2, rowOffset: 0 },
    ],
  },
  piezo_buzzer: {
    id: 'piezo_buzzer',
    name: 'Piezo Buzzer (Passive)',
    category: 'Outputs',
    defaultRotationDeg: 0,
    dimensionsMm: { width: 12.0, depth: 12.0, height: 9.5 },
    accuracy: 'Verified',
    specs: {
      Diameter: '12 mm cylindrical housing',
      Drive: 'Square-wave / PWM tone() signal',
    },
    terminals: [
      { id: 'pos', label: 'Positive (+)', role: 'input', colOffset: 0, rowOffset: 0 },
      { id: 'neg', label: 'Negative (−)', role: 'ground', colOffset: 2, rowOffset: 0 },
    ],
  },
  jumper_endpoint: {
    id: 'jumper_endpoint',
    name: 'Jumper Wire Endpoint (Male)',
    category: 'Wiring',
    defaultRotationDeg: 0,
    dimensionsMm: { width: 2.54, depth: 2.54, height: 10.0 },
    accuracy: 'Modelled',
    specs: {
      Pitch: '2.54 mm (0.1 in) Dupont male pin',
      Gauge: '22–26 AWG solid/flexible jumper wire',
    },
    terminals: [
      { id: 'tip', label: 'Pin Tip', role: 'conductor', colOffset: 0, rowOffset: 0 },
    ],
  },
};

export const COMPONENT_LIST = Object.values(COMPONENT_CATALOG);

export function getComponentDef(id) {
  return COMPONENT_CATALOG[id] || null;
}
