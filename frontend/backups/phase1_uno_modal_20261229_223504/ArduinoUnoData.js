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
  },
];

export const UNO_PIN_FILTERS = ['All', 'Digital', 'Analog', 'Power', 'UART', 'I2C', 'SPI'];

export const UNO_PINS = [
  // Power header (J3)
  { pin: 'NC', name: 'Not Connected', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: '—', description: 'Reserved for future shields.' },
  { pin: 'IOREF', name: 'I/O Reference', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: '5 V ref', description: 'Provides the voltage reference at which the microcontroller operates.' },
  { pin: 'RESET', name: 'Reset', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: 'Active LOW', description: 'Pull LOW to reset the ATmega328P microcontroller.' },
  { pin: '3.3V', name: '3.3V Supply', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: '3.3 V / 50 mA max', description: 'Regulated 3.3 V output generated by the onboard LP2985 regulator.' },
  { pin: '5V', name: '5V Supply', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: '5.0 V regulated', description: 'Main regulated 5 V output from the NCP1117 regulator or USB.' },
  { pin: 'GND1', name: 'Ground', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: '0 V', description: 'Common ground reference.' },
  { pin: 'GND2', name: 'Ground', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: '0 V', description: 'Common ground reference.' },
  { pin: 'VIN', name: 'Voltage In', header: 'Power (J3)', headerComponentId: 'power_header', categories: ['Power'], electrical: '7 – 12 V DC', description: 'Unregulated external input voltage (equivalent to DC barrel jack).' },

  // Analog header (J4)
  { pin: 'A0', name: 'Analog In 0 / D14', header: 'Analog (J4)', headerComponentId: 'analog_header', categories: ['Analog', 'Digital'], electrical: '0 – 5 V (10-bit ADC)', description: 'Analog input channel 0 (also usable as digital I/O D14).' },
  { pin: 'A1', name: 'Analog In 1 / D15', header: 'Analog (J4)', headerComponentId: 'analog_header', categories: ['Analog', 'Digital'], electrical: '0 – 5 V (10-bit ADC)', description: 'Analog input channel 1 (also usable as digital I/O D15).' },
  { pin: 'A2', name: 'Analog In 2 / D16', header: 'Analog (J4)', headerComponentId: 'analog_header', categories: ['Analog', 'Digital'], electrical: '0 – 5 V (10-bit ADC)', description: 'Analog input channel 2 (also usable as digital I/O D16).' },
  { pin: 'A3', name: 'Analog In 3 / D17', header: 'Analog (J4)', headerComponentId: 'analog_header', categories: ['Analog', 'Digital'], electrical: '0 – 5 V (10-bit ADC)', description: 'Analog input channel 3 (also usable as digital I/O D17).' },
  { pin: 'A4', name: 'Analog In 4 / SDA', header: 'Analog (J4)', headerComponentId: 'analog_header', categories: ['Analog', 'Digital', 'I2C'], electrical: '0 – 5 V / I2C Data', description: 'Analog input 4, shared with I2C Serial Data (SDA).' },
  { pin: 'A5', name: 'Analog In 5 / SCL', header: 'Analog (J4)', headerComponentId: 'analog_header', categories: ['Analog', 'Digital', 'I2C'], electrical: '0 – 5 V / I2C Clock', description: 'Analog input 5, shared with I2C Serial Clock (SCL).' },

  // Digital header (J1 / J2)
  { pin: 'D0', name: 'Digital 0 / RX', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital', 'UART'], electrical: '5 V TTL', description: 'Hardware UART Receive (connected to ATmega16U2 USB serial).' },
  { pin: 'D1', name: 'Digital 1 / TX', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital', 'UART'], electrical: '5 V TTL', description: 'Hardware UART Transmit (connected to ATmega16U2 USB serial).' },
  { pin: 'D2', name: 'Digital 2 / INT0', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V / Ext. Interrupt', description: 'General digital I/O with hardware external interrupt INT0.' },
  { pin: 'D3', name: 'Digital 3 (~PWM) / INT1', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V / PWM 490 Hz', description: 'PWM output & external interrupt INT1.' },
  { pin: 'D4', name: 'Digital 4', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V I/O', description: 'General-purpose digital I/O pin.' },
  { pin: 'D5', name: 'Digital 5 (~PWM)', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V / PWM 980 Hz', description: 'Timer0 PWM output & general digital I/O.' },
  { pin: 'D6', name: 'Digital 6 (~PWM)', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V / PWM 980 Hz', description: 'Timer0 PWM output & general digital I/O.' },
  { pin: 'D7', name: 'Digital 7', header: 'Digital (J2)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V I/O', description: 'General-purpose digital I/O pin.' },
  { pin: 'D8', name: 'Digital 8', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V I/O', description: 'General-purpose digital I/O pin.' },
  { pin: 'D9', name: 'Digital 9 (~PWM)', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Digital'], electrical: '5 V / PWM 490 Hz', description: 'Timer1 PWM output (commonly used for Servo control).' },
  { pin: 'D10', name: 'Digital 10 (~PWM) / SS', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Digital', 'SPI'], electrical: '5 V / PWM / SPI SS', description: 'SPI Slave Select (SS / CS) and Timer1 PWM output.' },
  { pin: 'D11', name: 'Digital 11 (~PWM) / MOSI', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Digital', 'SPI'], electrical: '5 V / PWM / SPI MOSI', description: 'SPI Master Out Slave In (MOSI) and Timer2 PWM output.' },
  { pin: 'D12', name: 'Digital 12 / MISO', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Digital', 'SPI'], electrical: '5 V / SPI MISO', description: 'SPI Master In Slave Out (MISO).' },
  { pin: 'D13', name: 'Digital 13 / SCK / LED', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Digital', 'SPI'], electrical: '5 V / SPI SCK', description: 'SPI Serial Clock (SCK) and buffered built-in LED (L).' },
  { pin: 'GND', name: 'Ground', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Power'], electrical: '0 V', description: 'Digital-side ground reference.' },
  { pin: 'AREF', name: 'Analog Reference', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['Analog'], electrical: '0 – 5 V ref', description: 'Optional external voltage reference for analogRead().' },
  { pin: 'SDA', name: 'I2C Data (mirror A4)', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['I2C'], electrical: '5 V I2C Data', description: 'Dedicated I2C SDA pin linked directly to A4.' },
  { pin: 'SCL', name: 'I2C Clock (mirror A5)', header: 'Digital (J1)', headerComponentId: 'digital_header', categories: ['I2C'], electrical: '5 V I2C Clock', description: 'Dedicated I2C SCL pin linked directly to A5.' },
];
