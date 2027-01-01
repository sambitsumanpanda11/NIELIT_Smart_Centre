import test from 'node:test';
import assert from 'node:assert/strict';
import { IOT_BOARDS } from '../iotBoardsData.js';
import {
  buildQuizQuestions,
  createQuizState,
  applyQuizGuess,
  applyQuizHint,
  applyQuizSkip,
  getQuizSummary,
} from '../findPartQuizEngine.js';

const BOARDS = ['uno', 'esp32', 'rpi'];

test('Every question on Arduino Uno, ESP32, and Raspberry Pi can be answered first-try without hint for full score', () => {
  for (const boardKey of BOARDS) {
    const expectedCount = IOT_BOARDS[boardKey].parts.length;
    const qs = buildQuizQuestions(boardKey);
    assert.equal(qs.length, expectedCount, `Question count mismatch on ${boardKey}`);
    const ids = new Set(qs.map((q) => q.partId));
    assert.equal(ids.size, expectedCount, `Duplicate partId on ${boardKey}`);

    let state = createQuizState(boardKey);
    for (const q of qs) {
      assert.ok(q.prompt.includes(q.partName), `Missing part name in prompt on ${boardKey}`);
      assert.ok(q.hint.length > 10, `Missing hint text for ${q.partId}`);
      state = applyQuizGuess(state, q.partId);
    }

    assert.equal(state.finished, true);
    const summary = getQuizSummary(state);
    assert.equal(summary.score, expectedCount);
    assert.equal(summary.firstTry, expectedCount);
    assert.equal(summary.assisted, 0);
    assert.equal(summary.skipped, 0);
    assert.equal(summary.percent, 100);
  }
});

test('Scoring awards 0 points for retry, hint, or skip across all boards', () => {
  for (const boardKey of BOARDS) {
    let state = createQuizState(boardKey);
    const qs = state.questions;

    // Q0: wrong guess first, then correct -> 0 pts (assisted)
    state = applyQuizGuess(state, qs[1].partId);
    assert.equal(state.attemptsOnCurrent, 1);
    assert.equal(state.feedback.tone, 'error');
    state = applyQuizGuess(state, qs[0].partId);
    assert.equal(state.score, 0);
    assert.equal(state.results[0].status, 'assisted');

    // Q1: hint used, then correct -> 0 pts (assisted)
    state = applyQuizHint(state);
    assert.equal(state.hintUsedOnCurrent, true);
    assert.equal(state.feedback.tone, 'info');
    state = applyQuizGuess(state, qs[1].partId);
    assert.equal(state.score, 0);
    assert.equal(state.results[1].status, 'assisted');

    // Q2: skipped -> 0 pts (skipped)
    state = applyQuizSkip(state);
    assert.equal(state.score, 0);
    assert.equal(state.results[2].status, 'skipped');

    // Remaining questions: first try, no hint -> +1 each
    for (let i = 3; i < qs.length; i += 1) {
      state = applyQuizGuess(state, qs[i].partId);
    }

    assert.equal(state.finished, true);
    const summary = getQuizSummary(state);
    assert.equal(summary.score, qs.length - 3);
    assert.equal(summary.assisted, 2);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.firstTry, qs.length - 3);
  }
});

test('Restart resets score, index, attempts, and results', () => {
  let state = createQuizState('uno');
  state = applyQuizGuess(state, state.questions[0].partId);
  assert.equal(state.score, 1);
  assert.equal(state.index, 1);

  const reset = createQuizState('uno');
  assert.equal(reset.score, 0);
  assert.equal(reset.index, 0);
  assert.equal(reset.results.length, 0);
  assert.equal(reset.finished, false);
});
