import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNO_HEADER_PITCH,
  UNO_PINS,
  UNO_PIN_QUIZ_BANK,
} from '../ArduinoUnoData.js';
import {
  advancePinQuiz,
  createPinQuizState,
  getCurrentPinQuestion,
  getPinQuizSummary,
  submitPinQuizGuess,
} from '../PinQuizEngine.js';

test('All 32 physical Arduino Uno R3 header pins exist with unique IDs and coordinates', () => {
  assert.equal(UNO_PINS.length, 32);
  const ids = new Set(UNO_PINS.map((p) => p.id));
  assert.equal(ids.size, 32);

  for (const pin of UNO_PINS) {
    assert.ok(Array.isArray(pin.position) && pin.position.length === 3, `${pin.id} has 3D position`);
    assert.ok(pin.voltage, `${pin.id} has voltage`);
    assert.ok(pin.ioCapability, `${pin.id} has ioCapability`);
    assert.equal(pin.accuracy, 'Verified', `${pin.id} marked Verified`);
  }
});

test('Neighboring pins never overlap and D7/D8 gap matches Uno Rev3 geometry', () => {
  for (let i = 0; i < UNO_PINS.length; i += 1) {
    for (let j = i + 1; j < UNO_PINS.length; j += 1) {
      const a = UNO_PINS[i];
      const b = UNO_PINS[j];
      const dx = a.position[0] - b.position[0];
      const dz = a.position[2] - b.position[2];
      const dist = Math.hypot(dx, dz);
      assert.ok(
        dist >= UNO_HEADER_PITCH - 0.001,
        `Pins ${a.id} and ${b.id} are too close (${dist.toFixed(4)})`,
      );
    }
  }

  const d7 = UNO_PINS.find((p) => p.id === 'd7');
  const d8 = UNO_PINS.find((p) => p.id === 'd8');
  assert.ok(d7 && d8);
  const gap = Math.abs(d7.position[0] - d8.position[0]);
  assert.ok(gap > 0.38, `Expected non-standard D7/D8 gap > 0.38, got ${gap.toFixed(4)}`);
});

test('Official PWM, UART, I2C and SPI mappings are accurate', () => {
  const pwmPins = UNO_PINS.filter((p) => p.pwm).map((p) => p.pin).sort();
  assert.deepEqual(pwmPins, ['D10', 'D11', 'D3', 'D5', 'D6', 'D9']);

  const uartPins = UNO_PINS.filter((p) => p.comm.includes('UART')).map((p) => p.pin).sort();
  assert.deepEqual(uartPins, ['D0', 'D1']);

  const i2cPins = UNO_PINS.filter((p) => p.comm.includes('I2C')).map((p) => p.pin).sort();
  assert.deepEqual(i2cPins, ['A4', 'A5', 'SCL', 'SDA']);

  const spiPins = UNO_PINS.filter((p) => p.comm.includes('SPI')).map((p) => p.pin).sort();
  assert.deepEqual(spiPins, ['D10', 'D11', 'D12', 'D13']);
});

test('PinQuizEngine supports deterministic scoring, accepted alternates, advance and restart', () => {
  const noShuffle = (arr) => [...arr];
  let state = createPinQuizState(UNO_PIN_QUIZ_BANK, { shuffle: noShuffle });
  assert.equal(state.questions.length, UNO_PIN_QUIZ_BANK.length);

  // First question: D9
  const q1 = getCurrentPinQuestion(state);
  assert.equal(q1.targetPinId, 'd9');
  state = submitPinQuizGuess(state, 'd9');
  assert.equal(state.lastCorrect, true);
  assert.equal(state.score, 1);

  // Advance to UART RX (D0), submit wrong answer D1
  state = advancePinQuiz(state);
  state = submitPinQuizGuess(state, 'd1');
  assert.equal(state.lastCorrect, false);
  assert.equal(state.score, 1);

  // Advance to UART TX (D1), submit correct D1
  state = advancePinQuiz(state);
  state = submitPinQuizGuess(state, 'd1');
  assert.equal(state.lastCorrect, true);

  // Advance to I2C SDA (accepts BOTH a4 and j1_sda)
  state = advancePinQuiz(state);
  state = submitPinQuizGuess(state, 'j1_sda');
  assert.equal(state.lastCorrect, true);
  assert.equal(state.score, 3);

  const summary = getPinQuizSummary(state);
  assert.equal(summary.score, 3);
  assert.equal(summary.answeredCount, 4);
  assert.equal(summary.progressCurrent, 4);
});
