import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWiring } from '../wiringValidator.js';

test('LED mission: correct circuit passes on Arduino Uno, ESP32, and Raspberry Pi', () => {
  const uno = validateWiring('uno', 'led', [
    { from: 'D13', to: 'R220_A' },
    { from: 'R220_B', to: 'LED_A' },
    { from: 'LED_K', to: 'GND' },
  ]);
  assert.equal(uno.isValid, true);

  const esp = validateWiring('esp32', 'led', [
    { from: 'GPIO2', to: 'R220_A' },
    { from: 'R220_B', to: 'LED_A' },
    { from: 'LED_K', to: 'GND' },
  ]);
  assert.equal(esp.isValid, true);

  const rpi = validateWiring('rpi', 'led', [
    { from: 'GPIO17', to: 'R220_A' },
    { from: 'R220_B', to: 'LED_A' },
    { from: 'LED_K', to: 'GND' },
  ]);
  assert.equal(rpi.isValid, true);
});

test('Button mission: correct circuit passes', () => {
  const res = validateWiring('rpi', 'button', [
    { from: 'GPIO27', to: 'BTN_1' },
    { from: 'BTN_2', to: 'GND' },
  ]);
  assert.equal(res.isValid, true);
});

test('DS18B20 temperature sensor: correct digital 1-Wire circuit passes on all 3 boards', () => {
  const rpi = validateWiring('rpi', 'temp', [
    { from: 'DS_GND', to: 'GND' },
    { from: 'DS_VDD', to: '3V3' },
    { from: 'DS_DQ', to: 'GPIO4' },
    { from: 'R4K7_A', to: 'DS_DQ' },
    { from: 'R4K7_B', to: 'DS_VDD' },
  ]);
  assert.equal(rpi.isValid, true);

  const uno = validateWiring('uno', 'temp', [
    { from: 'DS_GND', to: 'GND' },
    { from: 'DS_VDD', to: '5V' },
    { from: 'DS_DQ', to: 'D4' },
    { from: 'R4K7_A', to: 'DS_DQ' },
    { from: 'R4K7_B', to: 'DS_VDD' },
  ]);
  assert.equal(uno.isValid, true);
});

test('Short circuit (5V or 3V3 directly to GND) is flagged', () => {
  const res5 = validateWiring('uno', 'led', [{ from: '5V', to: 'GND' }]);
  assert.equal(res5.isValid, false);
  assert.ok(res5.errors.some((e) => e.code === 'SHORT_CIRCUIT'));

  const res3 = validateWiring('esp32', 'button', [{ from: '3V3', to: 'GND' }]);
  assert.equal(res3.isValid, false);
  assert.ok(res3.errors.some((e) => e.code === 'SHORT_CIRCUIT'));
});

test('Missing resistor is flagged for LED and DS18B20', () => {
  const led = validateWiring('uno', 'led', [
    { from: 'D13', to: 'LED_A' },
    { from: 'LED_K', to: 'GND' },
  ]);
  assert.equal(led.isValid, false);
  assert.ok(led.errors.some((e) => e.code === 'MISSING_RESISTOR'));

  const temp = validateWiring('esp32', 'temp', [
    { from: 'DS_GND', to: 'GND' },
    { from: 'DS_VDD', to: '3V3' },
    { from: 'DS_DQ', to: 'GPIO4' },
  ]);
  assert.equal(temp.isValid, false);
  assert.ok(temp.errors.some((e) => e.code === 'MISSING_RESISTOR'));
});

test('5V into a 3.3V pin is flagged on ESP32 and Raspberry Pi', () => {
  const espGpio = validateWiring('esp32', 'button', [
    { from: '5V', to: 'GPIO15' },
  ]);
  assert.equal(espGpio.isValid, false);
  assert.ok(espGpio.errors.some((e) => e.code === 'OVERVOLTAGE_5V_TO_3V3'));

  const rpiSensor5v = validateWiring('rpi', 'temp', [
    { from: 'DS_GND', to: 'GND' },
    { from: 'DS_VDD', to: '5V' },
    { from: 'DS_DQ', to: 'GPIO4' },
    { from: 'R4K7_A', to: 'DS_DQ' },
    { from: 'R4K7_B', to: 'DS_VDD' },
  ]);
  assert.equal(rpiSensor5v.isValid, false);
  assert.ok(rpiSensor5v.errors.some((e) => e.code === 'OVERVOLTAGE_5V_TO_3V3'));
});
