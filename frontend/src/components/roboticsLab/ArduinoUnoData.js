/**
 * Official Arduino Uno Rev3 Technical Metadata, Component Registry & Pinout
 * Reference: Arduino Uno Rev3 Official Datasheet (docs.arduino.cc/hardware/uno-rev3)
 *
 * Units in 3D scene: 1 Three.js unit = 10 mm (board is 6.86 x 5.34 units, 0.16 thick).
 * Origin (0, 0, 0) is the center of the PCB top plane (y = PCB_THICKNESS / 2).
 */

export const UNO_DIMENSIONS = {
  lengthMm: 68.6,
  widthMm: 53.4,
  pcbThicknessMm: 1.6,
  length: 6.86,
  width: 5.34,
  thickness: 0.16,
  weightGrams: 25,
  cornerRadius: 0.18,
  /** Approximate 4 mounting holes in board-centered coordinates (mm -> units / 10) */
  mountingHoles: [
    [-2.03, -2.41],
    [-1.9, 2.41],
    [3.18, -1.78],
    [3.18, 1.02],
  ],
};

export const ACCURACY_BADGES = [
  { key: 'Verified', label: 'Verified', description: 'Manufacturer datasheet specifications & official pinout.' },
  { key: 'Modelled', label: 'Modelled', description: 'Procedural 3D geometry built to approximate real-world proportions.' },
  { key: 'Simulated', label: 'Simulated', description: 'Software-calculated behaviour (no live hardware connected).' },
  { key: 'Approximate', label: 'Approximate', description: 'Visual/educational simplification where exact CAD data is omitted.' },
];

export const UNO_SPECS = [
  { label: 'Microcontroller', value: 'ATmega328P (8-bit AVR)' },
  { label: 'USB Interface IC', value: 'ATmega16U2' },
  { label: 'Operating Voltage', value: '5 V DC' },
  { label: 'Input Voltage (Recommended)', value: '7 – 12 V DC' },
  { label: 'Input Voltage (Limits)', value: '6 – 20 V DC' },
  { label: 'Digital I/O Pins', value: '14 (6 PWM: D3, D5, D6, D9, D10, D11)' },
  { label: 'Analog Input Pins', value: '6 (A0 – A5, 10-bit ADC)' },
  { label: 'DC Current per I/O Pin', value: '20 mA (40 mA absolute max)' },
  { label: 'DC Current for 3.3V Pin', value: '50 mA max' },
  { label: 'Flash Memory', value: '32 KB (0.5 KB used by bootloader)' },
  { label: 'SRAM', value: '2 KB' },
  { label: 'EEPROM', value: '1 KB' },
  { label: 'Clock Speed', value: '16 MHz' },
  { label: 'Dimensions', value: '68.6 mm × 53.4 mm' },
  { label: 'Weight', value: '25 g' },
];

export const UNO_CAMERA_PRESETS = {
  iso: {
    label: '3D View',
    position: [5.4, 5.1, 6.2],
    target: [0.1, 0.25, 0],
  },
  front: {
    label: 'Front / Top',
    position: [0, 8.6, 0.01],
    target: [0, 0.1, 0],
  },
  rear: {
    label: 'Rear / Bottom',
    position: [0, -8.6, 0.01],
    target: [0, 0, 0],
  },
  side: {
    label: 'Side / Ports',
    position: [-7.8, 2.2, 3.0],
    target: [-0.4, 0.4, 0],
  },
};

export const UNO_COMPONENTS = [
  {
    id: 'atmega328p',
    designator: 'U1',
    name: 'ATmega328P Microcontroller',
    category: 'Processor',
    position: [0.85, 0.22, 0.62],
    description:
      'The main 8-bit AVR microcontroller seated in a removable 28-pin DIP socket. It executes compiled sketches and directly drives all digital and analog pins.',
    specs: {
      Package: '28-pin PDIP (socketed)',
      Architecture: '8-bit AVR RISC',
      'Clock Speed': '16 MHz (external crystal)',
      Flash: '32 KB (0.5 KB bootloader)',
      SRAM: '2 KB',
      EEPROM: '1 KB',
      'Operating Voltage': '5 V DC',
    },
    pinConfig: '28-pin PDIP (14 digital I/O, 6 analog ADC, VCC, AVCC, AREF, 2× GND, XTAL1/2, RESET).',
    applications: ['Running user Arduino sketches', 'PWM LED/motor control', 'Reading analog sensors & serial protocols'],
    datasheetUrl: 'https://www.microchip.com/en-us/product/ATmega328P',
  },
  {
    id: 'atmega16u2',
    designator: 'U3',
    name: 'ATmega16U2 USB Interface IC',
    category: 'Interface',
    position: [-1.42, 0.14, -0.58],
    description:
      'Dedicated AVR microcontroller programmed as a USB-to-serial converter so the board enumerates over USB without an external FTDI chip.',
    specs: {
      Package: '32-pin QFN / TQFP',
      Function: 'USB-to-UART bridge (DFU capable)',
      Clock: '16 MHz ceramic resonator / crystal',
      Interface: 'USB Full-Speed (12 Mbps) ↔ Serial D0/D1',
    },
    pinConfig: '32-pin QFN/TQFP linked to USB D+/D−, ATmega328P UART (RX/TX), DTR auto-reset, and ICSP2.',
    applications: ['Sketch uploading over USB', 'Serial Monitor communication', 'Custom USB HID firmware via DFU'],
    datasheetUrl: 'https://www.microchip.com/en-us/product/ATmega16U2',
  },
  {
    id: 'usb_b',
    designator: 'J_USB',
    name: 'USB Type-B Connector',
    category: 'Power & Data',
    position: [-3.08, 0.62, -1.06],
    description:
      'Full-size USB Type-B port used to upload sketches, open Serial Monitor communication, and supply regulated 5 V power (up to ~500 mA via polyfuse).',
    specs: {
      Standard: 'USB 2.0 Type-B receptacle',
      Supply: '5 V DC (protected by 500 mA resettable polyfuse)',
      Signals: 'D+, D−, VBUS (5 V), GND',
    },
    pinConfig: '4-pin USB Type-B: Pin 1 VBUS (5 V), Pin 2 D−, Pin 3 D+, Pin 4 GND + shield tabs.',
    applications: ['Tethered programming & debugging', 'Powering low-current lab circuits from a PC'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'barrel_jack',
    designator: 'J_PWR',
    name: 'DC Barrel Power Jack',
    category: 'Power & Data',
    position: [-2.88, 0.62, 1.56],
    description:
      '2.1 mm center-positive barrel jack for external DC power supplies (wall adapter or battery pack). Feeds the onboard 5 V linear regulator.',
    specs: {
      Size: '2.1 mm ID / 5.5 mm OD, center-positive',
      'Recommended Input': '7 – 12 V DC',
      'Absolute Limits': '6 – 20 V DC',
      Protection: 'Series reverse-polarity diode (M7)',
    },
    pinConfig: 'Center pin: +VIN (7–12 V recommended); outer sleeve: GND.',
    applications: ['Standalone bench power via wall adapter', 'Mobile robot battery pack supply'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'voltage_reg',
    designator: 'U2',
    name: '5V Voltage Regulator (NCP1117)',
    category: 'Power',
    position: [-1.42, 0.16, 1.54],
    description:
      'Low-dropout (LDO) linear regulator stepping down external VIN / DC jack voltage to a stable 5 V rail for the microcontroller and peripherals.',
    specs: {
      Part: 'NCP1117ST50T3G (or equivalent)',
      Package: 'SOT-223 with heatsink tab',
      Output: '5.0 V DC',
      Note: 'LP2985-33DBVR provides the secondary 3.3 V rail (50 mA max)',
    },
    pinConfig: 'SOT-223: Pin 1 GND/ADJ, Pin 2 VOUT (5 V) + tab, Pin 3 VIN.',
    applications: ['Regulating 9 V/12 V external power down to stable 5 V logic'],
    datasheetUrl: 'https://www.onsemi.com/products/power-management/voltage-regulators-controllers/linear-regulators/ncp1117',
  },
  {
    id: 'crystal',
    designator: 'Y1',
    name: '16 MHz Crystal Oscillator',
    category: 'Clock',
    position: [-0.95, 0.24, 0.08],
    description:
      'Quartz crystal resonator providing a precise 16.000 MHz timing reference for the ATmega328P CPU clock, PWM timers, and UART baud generation.',
    specs: {
      Frequency: '16.000 MHz',
      Package: 'HC-49S metallic can (low-profile)',
      Stability: '±30 – 50 ppm typical',
    },
    pinConfig: '2-pin HC-49S connected to ATmega328P XTAL1 (PB6) and XTAL2 (PB7) with 22 pF load caps.',
    applications: ['Accurate delay()/millis() timing', 'Reliable UART baud-rate generation', 'PWM frequency control'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'reset_btn',
    designator: 'SW1',
    name: 'Reset Push Button',
    category: 'Control',
    position: [-2.68, 0.22, -2.06],
    description:
      'Momentary tactile switch wired to the ATmega328P RESET line. Pressing it pulls RESET low, restarting the currently loaded sketch from setup().',
    specs: {
      Type: 'SPST momentary tactile switch',
      Action: 'Active-LOW hardware reset',
      Pullup: '10 kΩ resistor to 5 V',
    },
    pinConfig: 'Momentary SPST bridging ATmega328P RESET pin to GND when pressed.',
    applications: ['Restarting a sketch without unplugging power', 'Resetting hung serial/sensor sessions'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'digital_header',
    designator: 'J1 / J2',
    name: 'Digital I/O Headers (D0–D13 + I2C)',
    category: 'Headers',
    position: [0.68, 0.44, -2.32],
    description:
      'Top-edge 1×10 and 1×8 female headers carrying digital pins D0–D13, GND, AREF, and dedicated SDA/SCL I2C pins. Six pins marked with ~ support PWM output.',
    specs: {
      Pitch: '2.54 mm (0.1 in)',
      Count: '18 sockets (1×10 + 1×8)',
      'PWM Pins': 'D3, D5, D6, D9, D10, D11 (~490 Hz / 980 Hz)',
      'Special Buses': 'UART (D0/D1), SPI (D10–D13), I2C (SDA/SCL)',
    },
    pinConfig: '18-pin female header split 1×10 (SCL, SDA, AREF, GND, D13–D8) and 1×8 (D7–D0).',
    applications: ['LEDs, relays, buzzers & buttons', 'PWM servo/dimmer control', 'SPI displays & I2C sensors'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'analog_header',
    designator: 'J4',
    name: 'Analog Input Header (A0–A5)',
    category: 'Headers',
    position: [2.22, 0.44, 2.32],
    description:
      'Bottom-right 1×6 female header connected to the ATmega328P 10-bit ADC (0–1023 over 0–5 V). Can also be used as digital I/O (D14–D19); A4/A5 mirror SDA/SCL.',
    specs: {
      Pitch: '2.54 mm (0.1 in)',
      Resolution: '10-bit ADC (1024 levels, ~4.88 mV/step @ 5 V)',
      'I2C Alias': 'A4 = SDA, A5 = SCL',
    },
    pinConfig: '6-pin female header: A0–A5 (also usable as D14–D19); A4/A5 mirror dedicated SDA/SCL pins.',
    applications: ['Potentiometers & LDR voltage dividers', 'Analog gas/temperature sensors', 'I2C bus wiring'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'power_header',
    designator: 'J3',
    name: 'Power Header (IOREF – VIN)',
    category: 'Headers',
    position: [0.22, 0.44, 2.32],
    description:
      'Bottom-center 1×8 female header providing reference and supply rails (IOREF, RESET, 3.3V, 5V, 2× GND, VIN) for breadboards and shields.',
    specs: {
      Pitch: '2.54 mm (0.1 in)',
      Pins: 'NC, IOREF, RESET, 3.3V, 5V, GND, GND, VIN',
      '3.3V Limit': '50 mA max',
    },
    pinConfig: '8-pin female header: NC, IOREF, RESET, 3.3V, 5V, GND, GND, VIN.',
    applications: ['Powering breadboard rails & sensors', 'Connecting common ground across external modules'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'icsp_328',
    designator: 'ICSP1',
    name: 'ICSP Header (ATmega328P)',
    category: 'Programming',
    position: [2.98, 0.36, 0.1],
    description:
      '2×3 male header for In-Circuit Serial Programming of the main ATmega328P using an external ISP programmer. Exposes SPI lines (MISO, SCK, MOSI) plus 5 V, GND, and RESET.',
    specs: {
      Layout: '2×3 male header, 2.54 mm pitch',
      Pins: '1: MISO · 2: 5V · 3: SCK · 4: MOSI · 5: RESET · 6: GND',
      Purpose: 'Burn bootloader or bypass USB serial',
    },
    pinConfig: '2×3 male header: 1 MISO, 2 5V, 3 SCK, 4 MOSI, 5 RESET, 6 GND.',
    applications: ['Bootloader recovery with USBasp/Arduino-as-ISP', 'Stacking shields that require SPI on D10–D13'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'icsp_16u2',
    designator: 'ICSP2',
    name: 'ICSP Header (ATmega16U2)',
    category: 'Programming',
    position: [-1.18, 0.36, -1.64],
    description:
      '2×3 male header dedicated to flashing firmware on the ATmega16U2 USB-to-serial interface microcontroller.',
    specs: {
      Layout: '2×3 male header, 2.54 mm pitch',
      Pins: 'MISO, 5V, SCK, MOSI, RESET, GND',
      Purpose: 'Re-flash USB interface firmware',
    },
    pinConfig: '2×3 male header mapped to ATmega16U2 SPI lines, 5 V, RESET, and GND.',
    applications: ['Restoring corrupted USB-to-serial firmware', 'Custom USB device emulation'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'led_l',
    designator: 'LED L',
    name: 'Built-in LED (Pin D13)',
    category: 'Indicators',
    position: [-0.35, 0.12, -1.52],
    description:
      'Amber surface-mount LED driven through an LMV358 op-amp buffer by digital pin D13. Lights when D13 is HIGH without loading external circuits.',
    specs: {
      Color: 'Amber / Yellow',
      Driver: 'Buffered via LMV358 op-amp (D13)',
      Package: '0805 SMD LED',
    },
    pinConfig: 'Driven from D13 through LMV358 op-amp follower stage so D13 stays unburdened.',
    applications: ['First-time Blink sketch verification', 'Quick status/heartbeat debugging'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'leds_status',
    designator: 'ON / TX / RX',
    name: 'Power, TX & RX Status LEDs',
    category: 'Indicators',
    position: [1.35, 0.12, -1.32],
    description:
      'Three status indicators: ON (green) confirms 5 V rail power; TX and RX (amber) blink whenever serial data is transmitted or received via USB.',
    specs: {
      ON: 'Green LED — 5 V power present',
      TX: 'Amber LED — UART transmit activity',
      RX: 'Amber LED — UART receive activity',
    },
    pinConfig: 'ON tied to 5 V rail; TX/RX driven by ATmega16U2 status lines.',
    applications: ['Confirming board power before wiring tests', 'Diagnosing sketch upload & serial traffic'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
  {
    id: 'opamp',
    designator: 'U5',
    name: 'LMV358 Dual Op-Amp & Comparator',
    category: 'Power',
    position: [-0.45, 0.14, 0.72],
    description:
      'Dual rail-to-rail op-amp used for automatic USB vs. VIN power-source selection and buffering the onboard D13 indicator LED.',
    specs: {
      Part: 'LMV358 (SOIC-8)',
      Functions: 'Power rail comparator + D13 LED buffer',
    },
    pinConfig: 'SOIC-8 dual op-amp: Stage A compares VIN/2 vs 3.3 V; Stage B buffers D13 LED.',
    applications: ['Seamless USB ↔ DC jack auto-switchover', 'Zero-load D13 LED indication'],
    datasheetUrl: 'https://www.ti.com/product/LMV358',
  },
  {
    id: 'passives_caps',
    designator: 'C1–C7 / F1',
    name: 'Filter Capacitors & USB Polyfuse',
    category: 'Power',
    position: [-2.12, 0.28, 0.42],
    description:
      'Electrolytic bulk decoupling capacitors smooth supply ripple on VIN and 5 V rails. Adjacent 500 mA resettable polyfuse (F1) protects the host USB port from shorts.',
    specs: {
      'Bulk Caps': '2× 47 µF / 25 V aluminum electrolytic',
      Polyfuse: '500 mA hold / 1 A trip resettable PTC',
      Passives: '0805 SMD decoupling capacitors & pull-up resistors',
    },
    pinConfig: 'Two bulk capacitors on VIN and 5 V rails; PTC polyfuse in series with USB VBUS.',
    applications: ['Filtering power supply ripple', 'Protecting host PC USB port from accidental shorts'],
    datasheetUrl: 'https://docs.arduino.cc/hardware/uno-rev3/',
  },
];

export const UNO_PIN_FILTERS = ['All', 'Digital', 'Analog', 'Power', 'UART', 'I2C', 'SPI', 'PWM'];

/**
 * Single source of truth for Arduino Uno Rev3 2.54 mm (0.254 unit) header pin coordinates.
 * Top socket surface sits at y = 0.72. D7/D8 non-standard gap (+0.14) matches real Uno Rev3.
 */
export const UNO_HEADER_PITCH = 0.254;
export const UNO_HEADER_Y = 0.72;

export const UNO_DIGITAL_SOCKET_POSITIONS = Array.from({ length: 18 }, (_, i) => [
  Number((-1.42 + i * UNO_HEADER_PITCH + (i >= 10 ? 0.14 : 0)).toFixed(4)),
  UNO_HEADER_Y,
  -2.32,
]);

export const UNO_POWER_SOCKET_POSITIONS = Array.from({ length: 8 }, (_, i) => [
  Number((-0.66 + i * UNO_HEADER_PITCH).toFixed(4)),
  UNO_HEADER_Y,
  2.32,
]);

export const UNO_ANALOG_SOCKET_POSITIONS = Array.from({ length: 6 }, (_, i) => [
  Number((1.58 + i * UNO_HEADER_PITCH).toFixed(4)),
  UNO_HEADER_Y,
  2.32,
]);

const pPos = (arr, idx) => arr[idx];

export const UNO_PINS = [
  // Power header (J3) — indices 0..7 left-to-right
  {
    id: 'pwr_nc', pin: 'NC', number: 'J3-1', name: 'Not Connected', header: 'Power (J3)', headerIndex: 0, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 0), categories: ['Power'], voltage: '—', ioCapability: 'Reserved (unconnected)', pwm: null, comm: [],
    electrical: 'Unconnected', alternateFunctions: [], applications: ['Mechanical alignment for Uno shields'], warnings: ['Do not expect power or signal on this pin.'],
    description: 'Reserved unconnected pin introduced on Uno Rev3 for future compatibility.', accuracy: 'Verified',
  },
  {
    id: 'pwr_ioref', pin: 'IOREF', number: 'J3-2', name: 'I/O Reference', header: 'Power (J3)', headerIndex: 1, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 1), categories: ['Power'], voltage: '5.0 V reference', ioCapability: 'Output (reference only)', pwm: null, comm: [],
    electrical: '5 V logic ref', alternateFunctions: ['Shield logic-level detection'], applications: ['Shields selecting 5 V vs 3.3 V logic translators'], warnings: ['Do not draw load current from IOREF.'],
    description: 'Provides the voltage reference at which the ATmega328P operates (5 V on Uno R3).', accuracy: 'Verified',
  },
  {
    id: 'pwr_reset', pin: 'RESET', number: 'J3-3', name: 'Reset', header: 'Power (J3)', headerIndex: 2, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 2), categories: ['Power'], voltage: '5 V (Active LOW)', ioCapability: 'Input (10 kΩ pull-up)', pwm: null, comm: [],
    electrical: 'Active LOW', alternateFunctions: ['Hardware reset line'], applications: ['External reset push-button on a shield'], warnings: ['Pulling LOW restarts the running sketch immediately.'],
    description: 'Bring this line LOW to reset the ATmega328P microcontroller.', accuracy: 'Verified',
  },
  {
    id: 'pwr_3v3', pin: '3.3V', number: 'J3-4', name: '3.3V Supply', header: 'Power (J3)', headerIndex: 3, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 3), categories: ['Power'], voltage: '3.3 V regulated', ioCapability: 'Power output', pwm: null, comm: [],
    electrical: '3.3 V / 50 mA max', alternateFunctions: ['Secondary low-voltage rail'], applications: ['Low-current 3.3 V sensors (BMP280, DS18B20)'], warnings: ['Maximum current draw is 50 mA; do NOT power ESP32/Wi-Fi modules from this pin.'],
    description: 'Regulated 3.3 V supply generated by the onboard LP2985 regulator.', accuracy: 'Verified',
  },
  {
    id: 'pwr_5v', pin: '5V', number: 'J3-5', name: '5V Supply', header: 'Power (J3)', headerIndex: 4, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 4), categories: ['Power'], voltage: '5.0 V regulated', ioCapability: 'Power output / rail', pwm: null, comm: [],
    electrical: '5.0 V regulated', alternateFunctions: ['Main logic supply rail'], applications: ['Breadboard positive rail', 'Ultrasonic HC-SR04 & 5 V sensors', '16×2 LCD'], warnings: ['Never short 5V to GND. Supplying voltage here bypasses the onboard regulator.'],
    description: 'Main regulated 5 V output from the NCP1117 regulator or USB VBUS.', accuracy: 'Verified',
  },
  {
    id: 'pwr_gnd1', pin: 'GND1', number: 'J3-6', name: 'Ground', header: 'Power (J3)', headerIndex: 5, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 5), categories: ['Power'], voltage: '0 V', ioCapability: 'Ground reference', pwm: null, comm: [],
    electrical: '0 V', alternateFunctions: ['Common return path'], applications: ['Breadboard negative rail', 'Common ground with external supplies'], warnings: ['Always share GND between external power supplies and the Arduino.'],
    description: 'Primary power-header ground reference (0 V).', accuracy: 'Verified',
  },
  {
    id: 'pwr_gnd2', pin: 'GND2', number: 'J3-7', name: 'Ground', header: 'Power (J3)', headerIndex: 6, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 6), categories: ['Power'], voltage: '0 V', ioCapability: 'Ground reference', pwm: null, comm: [],
    electrical: '0 V', alternateFunctions: ['Common return path'], applications: ['Secondary sensor/actuator ground return'], warnings: ['Never short 5V, 3.3V, or VIN directly to GND.'],
    description: 'Second ground reference on the power header (internally tied to GND1).', accuracy: 'Verified',
  },
  {
    id: 'pwr_vin', pin: 'VIN', number: 'J3-8', name: 'Voltage In', header: 'Power (J3)', headerIndex: 7, headerComponentId: 'power_header',
    position: pPos(UNO_POWER_SOCKET_POSITIONS, 7), categories: ['Power'], voltage: '7–12 V DC (6–20 V limit)', ioCapability: 'Power input / pass-through', pwm: null, comm: [],
    electrical: '7 – 12 V DC rec.', alternateFunctions: ['External unregulated supply'], applications: ['Battery pack power on mobile robots', 'DC power input without barrel plug'], warnings: ['Do not feed >12 V continuously (regulator overheating) and never exceed 20 V.'],
    description: 'Unregulated input voltage to the Arduino board when using an external power source.', accuracy: 'Verified',
  },

  // Analog header (J4) — indices 0..5 left-to-right
  {
    id: 'a0', pin: 'A0', number: 'A0 / D14', name: 'Analog In 0', header: 'Analog (J4)', headerIndex: 0, headerComponentId: 'analog_header',
    position: pPos(UNO_ANALOG_SOCKET_POSITIONS, 0), categories: ['Analog', 'Digital'], voltage: '0 – 5 V', ioCapability: '10-bit ADC Input / Digital I/O', pwm: null, comm: [],
    electrical: '10-bit ADC (0–1023)', alternateFunctions: ['Digital I/O D14', 'PCINT8'], applications: ['Potentiometers', 'LDR light sensor divider', 'Analog temperature sensors'], warnings: ['Input voltage must stay between 0 V and 5 V.'],
    description: 'Analog input channel 0 with 10-bit resolution (0–1023). Also usable as digital pin D14.', accuracy: 'Verified',
  },
  {
    id: 'a1', pin: 'A1', number: 'A1 / D15', name: 'Analog In 1', header: 'Analog (J4)', headerIndex: 1, headerComponentId: 'analog_header',
    position: pPos(UNO_ANALOG_SOCKET_POSITIONS, 1), categories: ['Analog', 'Digital'], voltage: '0 – 5 V', ioCapability: '10-bit ADC Input / Digital I/O', pwm: null, comm: [],
    electrical: '10-bit ADC (0–1023)', alternateFunctions: ['Digital I/O D15', 'PCINT9'], applications: ['Joystick Y-axis', 'Soil moisture sensor'], warnings: ['Do not apply negative voltages or >5 V.'],
    description: 'Analog input channel 1 with 10-bit resolution. Also usable as digital pin D15.', accuracy: 'Verified',
  },
  {
    id: 'a2', pin: 'A2', number: 'A2 / D16', name: 'Analog In 2', header: 'Analog (J4)', headerIndex: 2, headerComponentId: 'analog_header',
    position: pPos(UNO_ANALOG_SOCKET_POSITIONS, 2), categories: ['Analog', 'Digital'], voltage: '0 – 5 V', ioCapability: '10-bit ADC Input / Digital I/O', pwm: null, comm: [],
    electrical: '10-bit ADC (0–1023)', alternateFunctions: ['Digital I/O D16', 'PCINT10'], applications: ['Gas/smoke sensors (MQ series)', 'Battery voltage divider'], warnings: ['Input voltage must stay within 0–5 V.'],
    description: 'Analog input channel 2 with 10-bit resolution. Also usable as digital pin D16.', accuracy: 'Verified',
  },
  {
    id: 'a3', pin: 'A3', number: 'A3 / D17', name: 'Analog In 3', header: 'Analog (J4)', headerIndex: 3, headerComponentId: 'analog_header',
    position: pPos(UNO_ANALOG_SOCKET_POSITIONS, 3), categories: ['Analog', 'Digital'], voltage: '0 – 5 V', ioCapability: '10-bit ADC Input / Digital I/O', pwm: null, comm: [],
    electrical: '10-bit ADC (0–1023)', alternateFunctions: ['Digital I/O D17', 'PCINT11'], applications: ['Flex/force sensors', 'Extra digital button/LED line'], warnings: ['Max 20 mA recommended (40 mA absolute max) when used as digital output.'],
    description: 'Analog input channel 3 with 10-bit resolution. Also usable as digital pin D17.', accuracy: 'Verified',
  },
  {
    id: 'a4', pin: 'A4', number: 'A4 / D18', name: 'Analog In 4 / SDA', header: 'Analog (J4)', headerIndex: 4, headerComponentId: 'analog_header',
    position: pPos(UNO_ANALOG_SOCKET_POSITIONS, 4), categories: ['Analog', 'Digital', 'I2C'], voltage: '0 – 5 V', ioCapability: '10-bit ADC / Digital I/O / I2C Data', pwm: null, comm: ['I2C'],
    electrical: '10-bit ADC / I2C SDA', alternateFunctions: ['I2C SDA (mirrored to top SDA)', 'Digital I/O D18'], applications: ['I2C OLED/LCD displays', 'RTC (DS3231)', 'IMU (MPU6050)'], warnings: ['Shares the exact same electrical line as the dedicated SDA pin on J1.'],
    description: 'Analog input 4, shared with I2C Serial Data (SDA).', accuracy: 'Verified',
  },
  {
    id: 'a5', pin: 'A5', number: 'A5 / D19', name: 'Analog In 5 / SCL', header: 'Analog (J4)', headerIndex: 5, headerComponentId: 'analog_header',
    position: pPos(UNO_ANALOG_SOCKET_POSITIONS, 5), categories: ['Analog', 'Digital', 'I2C'], voltage: '0 – 5 V', ioCapability: '10-bit ADC / Digital I/O / I2C Clock', pwm: null, comm: ['I2C'],
    electrical: '10-bit ADC / I2C SCL', alternateFunctions: ['I2C SCL (mirrored to top SCL)', 'Digital I/O D19'], applications: ['I2C bus clock for sensors and displays'], warnings: ['Shares the exact same electrical line as the dedicated SCL pin on J1.'],
    description: 'Analog input 5, shared with I2C Serial Clock (SCL).', accuracy: 'Verified',
  },

  // Digital header J1 (indices 0..9 left-to-right: SCL, SDA, AREF, GND, D13..D8)
  {
    id: 'j1_scl', pin: 'SCL', number: 'J1-1', name: 'I2C Clock (SCL)', header: 'Digital (J1)', headerIndex: 0, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 0), categories: ['I2C'], voltage: '5 V I2C', ioCapability: 'Open-drain I2C Clock', pwm: null, comm: ['I2C'],
    electrical: 'I2C SCL (mirror A5)', alternateFunctions: ['Internally connected to A5'], applications: ['I2C displays and multi-sensor buses'], warnings: ['Use level shifters when connecting 3.3 V-only I2C modules.'],
    description: 'Dedicated I2C Serial Clock pin linked directly to A5.', accuracy: 'Verified',
  },
  {
    id: 'j1_sda', pin: 'SDA', number: 'J1-2', name: 'I2C Data (SDA)', header: 'Digital (J1)', headerIndex: 1, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 1), categories: ['I2C'], voltage: '5 V I2C', ioCapability: 'Bidirectional I2C Data', pwm: null, comm: ['I2C'],
    electrical: 'I2C SDA (mirror A4)', alternateFunctions: ['Internally connected to A4'], applications: ['I2C displays, RTC, and IMU sensors'], warnings: ['Use level shifters when connecting 3.3 V-only I2C modules.'],
    description: 'Dedicated I2C Serial Data pin linked directly to A4.', accuracy: 'Verified',
  },
  {
    id: 'j1_aref', pin: 'AREF', number: 'J1-3', name: 'Analog Reference', header: 'Digital (J1)', headerIndex: 2, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 2), categories: ['Analog'], voltage: '0 – 5 V ref', ioCapability: 'Reference voltage input', pwm: null, comm: [],
    electrical: 'External ADC ref', alternateFunctions: ['analogReference(EXTERNAL)'], applications: ['Higher-precision ADC measurements with 2.5 V / 4.096 V ref'], warnings: ['Never apply <0 V or >5 V, and do not switch to INTERNAL while an external source is connected.'],
    description: 'Optional external reference voltage for the analog-to-digital converter.', accuracy: 'Verified',
  },
  {
    id: 'j1_gnd', pin: 'GND', number: 'J1-4', name: 'Digital Ground', header: 'Digital (J1)', headerIndex: 3, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 3), categories: ['Power'], voltage: '0 V', ioCapability: 'Ground reference', pwm: null, comm: [],
    electrical: '0 V', alternateFunctions: ['Common return path'], applications: ['LED cathodes', 'Digital sensor ground'], warnings: ['Never short 5V or output HIGH pins directly to GND.'],
    description: 'Ground reference pin located on the digital header side.', accuracy: 'Verified',
  },
  {
    id: 'd13', pin: 'D13', number: 'D13', name: 'Digital 13 / SCK / LED', header: 'Digital (J1)', headerIndex: 4, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 4), categories: ['Digital', 'SPI'], voltage: '5 V TTL', ioCapability: 'Digital I/O (20 mA rec.)', pwm: null, comm: ['SPI'],
    electrical: '5 V / SPI SCK / LED L', alternateFunctions: ['SPI Serial Clock (SCK)', 'Built-in LED (L) via buffer', 'PCINT5'], applications: ['Blink test', 'SPI displays & SD card modules'], warnings: ['Onboard LED driver makes D13 weakly suited for high-impedance inputs.'],
    description: 'SPI Serial Clock (SCK) and digital I/O linked to the buffered built-in LED (L).', accuracy: 'Verified',
  },
  {
    id: 'd12', pin: 'D12', number: 'D12', name: 'Digital 12 / MISO', header: 'Digital (J1)', headerIndex: 5, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 5), categories: ['Digital', 'SPI'], voltage: '5 V TTL', ioCapability: 'Digital I/O (20 mA rec.)', pwm: null, comm: ['SPI'],
    electrical: '5 V / SPI MISO', alternateFunctions: ['SPI Master In Slave Out (MISO)', 'PCINT4'], applications: ['SPI SD cards', 'RFID (RC522)', 'General digital I/O'], warnings: ['Max 20 mA recommended (40 mA abs max).'],
    description: 'SPI Master In Slave Out (MISO) and general-purpose digital I/O.', accuracy: 'Verified',
  },
  {
    id: 'd11', pin: 'D11', number: 'D11', name: 'Digital 11 (~PWM) / MOSI', header: 'Digital (J1)', headerIndex: 6, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 6), categories: ['Digital', 'SPI', 'PWM'], voltage: '5 V TTL', ioCapability: 'Digital I/O + 8-bit PWM', pwm: { resolutionBits: 8, frequencyHz: 490, timer: 'Timer2' }, comm: ['SPI'],
    electrical: '5 V / PWM 490 Hz / MOSI', alternateFunctions: ['SPI Master Out Slave In (MOSI)', '8-bit PWM (~)', 'PCINT3'], applications: ['LED dimming', 'DC motor speed via driver', 'SPI communication'], warnings: ['Always use a current-limiting resistor (220–330 Ω) with LEDs.'],
    description: '8-bit PWM output (~490 Hz, Timer2) and SPI Master Out Slave In (MOSI).', accuracy: 'Verified',
  },
  {
    id: 'd10', pin: 'D10', number: 'D10', name: 'Digital 10 (~PWM) / SS', header: 'Digital (J1)', headerIndex: 7, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 7), categories: ['Digital', 'SPI', 'PWM'], voltage: '5 V TTL', ioCapability: 'Digital I/O + 8-bit PWM', pwm: { resolutionBits: 8, frequencyHz: 490, timer: 'Timer1' }, comm: ['SPI'],
    electrical: '5 V / PWM 490 Hz / SS', alternateFunctions: ['SPI Slave Select (SS/CS)', '8-bit PWM (~)', 'PCINT2'], applications: ['SPI chip select', 'PWM control', 'Ethernet/SD shields'], warnings: ['Using the Servo library disables PWM on D9 and D10.'],
    description: 'SPI Slave Select (SS) and 8-bit PWM output (~490 Hz, Timer1).', accuracy: 'Verified',
  },
  {
    id: 'd9', pin: 'D9', number: 'D9', name: 'Digital 9 (~PWM)', header: 'Digital (J1)', headerIndex: 8, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 8), categories: ['Digital', 'PWM'], voltage: '5 V TTL', ioCapability: 'Digital I/O + 8-bit PWM', pwm: { resolutionBits: 8, frequencyHz: 490, timer: 'Timer1' }, comm: [],
    electrical: '5 V / PWM 490 Hz', alternateFunctions: ['8-bit PWM (~)', 'PCINT1'], applications: ['Hobby servo signal (SG90)', 'RGB LED dimming', 'Piezo buzzer'], warnings: ['Do not draw servo motor power directly from a digital pin.'],
    description: 'Timer1 8-bit PWM output (~490 Hz), commonly used for servo control and dimming.', accuracy: 'Verified',
  },
  {
    id: 'd8', pin: 'D8', number: 'D8', name: 'Digital 8', header: 'Digital (J1)', headerIndex: 9, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 9), categories: ['Digital'], voltage: '5 V TTL', ioCapability: 'Digital I/O (20 mA rec.)', pwm: null, comm: [],
    electrical: '5 V I/O', alternateFunctions: ['Timer1 Input Capture (ICP1)', 'PCINT0'], applications: ['Push-buttons', 'Status LEDs', 'IR obstacle sensors'], warnings: ['Max 20 mA recommended (40 mA abs max).'],
    description: 'General-purpose digital I/O pin next to the Uno R3 D7/D8 header gap.', accuracy: 'Verified',
  },

  // Digital header J2 (indices 10..17 left-to-right: D7..D0)
  {
    id: 'd7', pin: 'D7', number: 'D7', name: 'Digital 7', header: 'Digital (J2)', headerIndex: 10, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 10), categories: ['Digital'], voltage: '5 V TTL', ioCapability: 'Digital I/O (20 mA rec.)', pwm: null, comm: [],
    electrical: '5 V I/O', alternateFunctions: ['Analog Comparator AIN1', 'PCINT23'], applications: ['LCD data lines', 'Relay control modules', 'Switches'], warnings: ['Max 20 mA recommended (40 mA abs max).'],
    description: 'General-purpose digital I/O pin across the D7/D8 offset gap.', accuracy: 'Verified',
  },
  {
    id: 'd6', pin: 'D6', number: 'D6', name: 'Digital 6 (~PWM)', header: 'Digital (J2)', headerIndex: 11, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 11), categories: ['Digital', 'PWM'], voltage: '5 V TTL', ioCapability: 'Digital I/O + 8-bit PWM', pwm: { resolutionBits: 8, frequencyHz: 980, timer: 'Timer0' }, comm: [],
    electrical: '5 V / PWM 980 Hz', alternateFunctions: ['8-bit PWM (~)', 'AIN0', 'PCINT22'], applications: ['L298N ENA/ENB speed PWM', 'LED brightness'], warnings: ['Max 20 mA recommended; use a resistor for LEDs.'],
    description: 'Timer0 8-bit PWM output (~980 Hz) and general digital I/O.', accuracy: 'Verified',
  },
  {
    id: 'd5', pin: 'D5', number: 'D5', name: 'Digital 5 (~PWM)', header: 'Digital (J2)', headerIndex: 12, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 12), categories: ['Digital', 'PWM'], voltage: '5 V TTL', ioCapability: 'Digital I/O + 8-bit PWM', pwm: { resolutionBits: 8, frequencyHz: 980, timer: 'Timer0' }, comm: [],
    electrical: '5 V / PWM 980 Hz', alternateFunctions: ['8-bit PWM (~)', 'Timer1 clock T1', 'PCINT21'], applications: ['Motor speed PWM', 'Buzzer/tone output', 'RGB LEDs'], warnings: ['Max 20 mA recommended (40 mA abs max).'],
    description: 'Timer0 8-bit PWM output (~980 Hz) and general digital I/O.', accuracy: 'Verified',
  },
  {
    id: 'd4', pin: 'D4', number: 'D4', name: 'Digital 4', header: 'Digital (J2)', headerIndex: 13, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 13), categories: ['Digital'], voltage: '5 V TTL', ioCapability: 'Digital I/O (20 mA rec.)', pwm: null, comm: [],
    electrical: '5 V I/O', alternateFunctions: ['Timer0 external clock T0', 'PCINT20'], applications: ['Ultrasonic trigger/echo', '16×2 LCD data pin'], warnings: ['Max 20 mA recommended (40 mA abs max).'],
    description: 'General-purpose digital I/O pin.', accuracy: 'Verified',
  },
  {
    id: 'd3', pin: 'D3', number: 'D3', name: 'Digital 3 (~PWM) / INT1', header: 'Digital (J2)', headerIndex: 14, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 14), categories: ['Digital', 'PWM'], voltage: '5 V TTL', ioCapability: 'Digital I/O + 8-bit PWM + INT1', pwm: { resolutionBits: 8, frequencyHz: 490, timer: 'Timer2' }, comm: [],
    electrical: '5 V / PWM 490 Hz / INT1', alternateFunctions: ['External Interrupt INT1', '8-bit PWM (~)', 'PCINT19'], applications: ['Rotary encoders', 'PWM LED/motor control', 'Button interrupts'], warnings: ['Max 20 mA recommended (40 mA abs max).'],
    description: '8-bit PWM output (~490 Hz, Timer2) and hardware external interrupt INT1.', accuracy: 'Verified',
  },
  {
    id: 'd2', pin: 'D2', number: 'D2', name: 'Digital 2 / INT0', header: 'Digital (J2)', headerIndex: 15, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 15), categories: ['Digital'], voltage: '5 V TTL', ioCapability: 'Digital I/O + INT0', pwm: null, comm: [],
    electrical: '5 V / Ext. Interrupt INT0', alternateFunctions: ['External Interrupt INT0', 'PCINT18'], applications: ['Wheel speed encoders', 'Interrupt-driven buttons', 'DHT/1-Wire sensors'], warnings: ['Max 20 mA recommended (40 mA abs max).'],
    description: 'General digital I/O with hardware external interrupt INT0.', accuracy: 'Verified',
  },
  {
    id: 'd1', pin: 'D1', number: 'D1', name: 'Digital 1 / TX', header: 'Digital (J2)', headerIndex: 16, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 16), categories: ['Digital', 'UART'], voltage: '5 V TTL', ioCapability: 'Digital I/O / UART TX', pwm: null, comm: ['UART'],
    electrical: '5 V TTL UART TX', alternateFunctions: ['Hardware Serial TX', 'PCINT17'], applications: ['Serial Monitor debugging', 'Bluetooth/GPS TX link'], warnings: ['Connected to USB-serial chip; external loads on D1 can break sketch uploads.'],
    description: 'Hardware UART Transmit (TX) connected to the ATmega16U2 USB-to-serial bridge.', accuracy: 'Verified',
  },
  {
    id: 'd0', pin: 'D0', number: 'D0', name: 'Digital 0 / RX', header: 'Digital (J2)', headerIndex: 17, headerComponentId: 'digital_header',
    position: pPos(UNO_DIGITAL_SOCKET_POSITIONS, 17), categories: ['Digital', 'UART'], voltage: '5 V TTL', ioCapability: 'Digital I/O / UART RX', pwm: null, comm: ['UART'],
    electrical: '5 V TTL UART RX', alternateFunctions: ['Hardware Serial RX', 'PCINT16'], applications: ['Receiving serial commands from PC or modules'], warnings: ['Connected to USB-serial chip; avoid wiring outputs here during sketch upload.'],
    description: 'Hardware UART Receive (RX) connected to the ATmega16U2 USB-to-serial bridge.', accuracy: 'Verified',
  },
];

export const UNO_PIN_QUIZ_BANK = [
  { id: 'q_pwm_d9', prompt: 'Identify PWM pin D9.', targetPinId: 'd9', explanation: 'D9 is a Timer1 8-bit PWM (~490 Hz) pin on header J1, widely used for servo control.' },
  { id: 'q_uart_rx', prompt: 'Select the hardware UART Receive (RX) pin.', targetPinId: 'd0', explanation: 'D0 is UART RX, connected to the ATmega16U2 USB-to-serial bridge.' },
  { id: 'q_uart_tx', prompt: 'Select the hardware UART Transmit (TX) pin.', targetPinId: 'd1', explanation: 'D1 is UART TX for serial data transmission.' },
  { id: 'q_i2c_sda', prompt: 'Click an I2C Data (SDA) pin.', targetPinId: 'a4', acceptedPinIds: ['a4', 'j1_sda'], explanation: 'A4 and the dedicated SDA pin on J1 are wired to the same I2C Serial Data line.' },
  { id: 'q_i2c_scl', prompt: 'Click an I2C Clock (SCL) pin.', targetPinId: 'a5', acceptedPinIds: ['a5', 'j1_scl'], explanation: 'A5 and the dedicated SCL pin on J1 are wired to the same I2C Serial Clock line.' },
  { id: 'q_spi_sck', prompt: 'Identify the SPI Serial Clock (SCK) pin.', targetPinId: 'd13', explanation: 'D13 serves as SPI SCK and also drives the buffered onboard L LED.' },
  { id: 'q_spi_mosi', prompt: 'Identify the SPI MOSI pin (Master Out Slave In).', targetPinId: 'd11', explanation: 'D11 is SPI MOSI and also supports 8-bit PWM (~490 Hz).' },
  { id: 'q_spi_miso', prompt: 'Identify the SPI MISO pin (Master In Slave Out).', targetPinId: 'd12', explanation: 'D12 is SPI MISO on header J1.' },
  { id: 'q_spi_ss', prompt: 'Identify the SPI Slave Select (SS) pin.', targetPinId: 'd10', explanation: 'D10 is SPI SS (Chip Select) and supports Timer1 PWM.' },
  { id: 'q_pwr_3v3', prompt: 'Select the regulated 3.3V power output pin (50 mA max).', targetPinId: 'pwr_3v3', explanation: '3.3V on header J3 delivers regulated 3.3 V up to 50 mA max.' },
  { id: 'q_pwr_vin', prompt: 'Select the external unregulated voltage input pin (VIN).', targetPinId: 'pwr_vin', explanation: 'VIN (7–12 V DC recommended) feeds the onboard 5 V regulator.' },
  { id: 'q_analog_a0', prompt: 'Identify Analog Input pin A0 (10-bit ADC).', targetPinId: 'a0', explanation: 'A0 is the leftmost pin on the 6-pin Analog header (J4), offering 0–1023 ADC resolution.' },
  { id: 'q_pwm_d6', prompt: 'Select Timer0 PWM pin D6 (~980 Hz).', targetPinId: 'd6', explanation: 'D6 is a ~980 Hz 8-bit PWM pin on header J2.' },
  { id: 'q_int0', prompt: 'Identify Digital pin D2 (External Interrupt INT0).', targetPinId: 'd2', explanation: 'D2 provides hardware external interrupt INT0 for encoders and fast events.' },
];
