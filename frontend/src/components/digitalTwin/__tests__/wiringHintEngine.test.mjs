import test from 'node:test';
import assert from 'node:assert/strict';
import { IOT_BOARDS } from '../iotBoardsData.js';
import { BOARD_PINS, validateWiring } from '../wiringValidator.js';
import { getNextHint } from '../wiringHintEngine.js';

const BOARDS = ['uno', 'esp32', 'rpi'];
const MISSIONS = ['led', 'button', 'temp'];

test('Hints guide every mission on every board through levels 1 -> 2 -> 3 to completion without mutating wires', () => {
  for (const boardKey of BOARDS) {
    for (const missionKey of MISSIONS) {
      const wires = [];
      let safetySteps = 0;

      while (!validateWiring(boardKey, missionKey, wires).isValid) {
        safetySteps += 1;
        assert.ok(safetySteps <= 8, `Too many hint steps for ${boardKey}/${missionKey}`);

        const beforeLen = wires.length;
        const h1 = getNextHint(boardKey, missionKey, wires, 1);
        const h2 = getNextHint(boardKey, missionKey, wires, 2);
        const h3 = getNextHint(boardKey, missionKey, wires, 3);

        // Hints must never place wires themselves
        assert.equal(wires.length, beforeLen);

        assert.equal(h1.kind, 'step');
        assert.equal(h1.guideWire, null);
        assert.equal(h1.highlightPins.length, 0);

        assert.equal(h2.kind, 'step');
        assert.ok(h2.highlightComponent, `Missing component highlight for ${boardKey}/${missionKey}`);
        assert.ok(h2.highlightText, `Missing text description for level 2 on ${boardKey}/${missionKey}`);
        assert.equal(h2.guideWire, null);

        assert.equal(h3.kind, 'step');
        assert.ok(h3.guideWire, `Missing guide wire for level 3 on ${boardKey}/${missionKey}`);
        assert.equal(h3.highlightPins.length, 2);
        assert.ok(h3.highlightText, `Missing text description for level 3 on ${boardKey}/${missionKey}`);

        // Student places the exact suggested wire
        wires.push({ from: h3.guideWire.from, to: h3.guideWire.to });
      }

      const done = getNextHint(boardKey, missionKey, wires, 1);
      assert.equal(done.kind, 'complete', `Expected complete for ${boardKey}/${missionKey}`);
    }
  }
});

test('Hint explains wrong/unsafe wires FIRST before suggesting next missing step', () => {
  const shortRes = getNextHint('uno', 'led', [{ from: '5V', to: 'GND' }], 3);
  assert.equal(shortRes.kind, 'fix_error');
  assert.equal(shortRes.errorCode, 'SHORT_CIRCUIT');
  assert.equal(shortRes.guideWire, null);

  const ovRes = getNextHint('esp32', 'button', [{ from: '5V', to: 'GPIO15' }], 3);
  assert.equal(ovRes.kind, 'fix_error');
  assert.equal(ovRes.errorCode, 'OVERVOLTAGE_5V_TO_3V3');
  assert.equal(ovRes.guideWire, null);

  const noRes = getNextHint('rpi', 'led', [{ from: 'GPIO17', to: 'LED_A' }], 3);
  assert.equal(noRes.kind, 'fix_error');
  assert.equal(noRes.errorCode, 'MISSING_RESISTOR');
  assert.equal(noRes.guideWire, null);
});

test('Hint messages pull board name and logic voltage from iotBoardsData.js', () => {
  for (const boardKey of BOARDS) {
    const h = getNextHint(boardKey, 'led', [], 1);
    assert.ok(h.message.includes(IOT_BOARDS[boardKey].logicVoltage));
    assert.ok(h.message.includes(IOT_BOARDS[boardKey].name));
    assert.equal(
      h.message.includes(BOARD_PINS[boardKey].recommended.ledGpio),
      true
    );
  }
});
