/**
 * Pure, testable "Find the Part" quiz engine for Phase 4.
 * Uses IOT_BOARDS from iotBoardsData.js as the single source of truth.
 *
 * Scoring rule:
 * - Only a FIRST-TRY correct click WITHOUT using a hint earns +1 point.
 * - Correct clicks after a wrong guess or after a hint advance the quiz with 0 points.
 * - Skip advances the quiz with 0 points.
 */

import { IOT_BOARDS } from './iotBoardsData.js';

export function buildQuizQuestions(boardKey) {
  const board = IOT_BOARDS[boardKey];
  if (!board) return [];
  return board.parts.map((part) => ({
    partId: part.id,
    partName: part.name,
    category: part.category,
    voltage: part.voltage,
    prompt: `Find: ${part.name}`,
    hint: `Category: ${part.category} · Voltage: ${part.voltage}. Look for: ${part.description}`,
  }));
}

export function createQuizState(boardKey) {
  const questions = buildQuizQuestions(boardKey);
  return {
    boardKey,
    questions,
    index: 0,
    score: 0,
    attemptsOnCurrent: 0,
    hintUsedOnCurrent: false,
    results: [], // { partId, partName, status: 'first_try' | 'assisted' | 'skipped', points: 0 | 1, attempts, usedHint }
    feedback: null, // { tone: 'success' | 'info' | 'error', text: string }
    finished: questions.length === 0,
  };
}

export function applyQuizHint(state) {
  if (state.finished) return state;
  const q = state.questions[state.index];
  return {
    ...state,
    hintUsedOnCurrent: true,
    feedback: {
      tone: 'info',
      text: `Hint: ${q.hint} (Using a hint means this question earns 0 points.)`,
    },
  };
}

export function applyQuizGuess(state, clickedPartId) {
  if (state.finished) return state;
  const q = state.questions[state.index];
  const board = IOT_BOARDS[state.boardKey];
  const clickedPart = board?.parts.find((p) => p.id === clickedPartId);
  const clickedName = clickedPart ? clickedPart.name : clickedPartId;

  if (clickedPartId === q.partId) {
    const firstTryNoHint = state.attemptsOnCurrent === 0 && !state.hintUsedOnCurrent;
    const points = firstTryNoHint ? 1 : 0;
    const status = firstTryNoHint ? 'first_try' : 'assisted';
    const nextResults = [
      ...state.results,
      {
        partId: q.partId,
        partName: q.partName,
        status,
        points,
        attempts: state.attemptsOnCurrent + 1,
        usedHint: state.hintUsedOnCurrent,
      },
    ];
    const nextIndex = state.index + 1;
    const finished = nextIndex >= state.questions.length;

    return {
      ...state,
      index: nextIndex,
      score: state.score + points,
      attemptsOnCurrent: 0,
      hintUsedOnCurrent: false,
      results: nextResults,
      finished,
      feedback: {
        tone: 'success',
        text: firstTryNoHint
          ? `Correct! You found "${q.partName}" on the first try with no hint (+1 point).`
          : `Correct! You found "${q.partName}" (after ${state.hintUsedOnCurrent ? 'a hint' : 'a retry'} — 0 points).`,
      },
    };
  }

  return {
    ...state,
    attemptsOnCurrent: state.attemptsOnCurrent + 1,
    feedback: {
      tone: 'error',
      text: `Not quite — you clicked "${clickedName}". Keep looking for "${q.partName}", or click Hint.`,
    },
  };
}

export function applyQuizSkip(state) {
  if (state.finished) return state;
  const q = state.questions[state.index];
  const nextResults = [
    ...state.results,
    {
      partId: q.partId,
      partName: q.partName,
      status: 'skipped',
      points: 0,
      attempts: state.attemptsOnCurrent,
      usedHint: state.hintUsedOnCurrent,
    },
  ];
  const nextIndex = state.index + 1;
  const finished = nextIndex >= state.questions.length;
  return {
    ...state,
    index: nextIndex,
    attemptsOnCurrent: 0,
    hintUsedOnCurrent: false,
    results: nextResults,
    finished,
    feedback: {
      tone: 'info',
      text: `Skipped "${q.partName}" (0 points).`,
    },
  };
}

export function getQuizSummary(state) {
  const total = state.questions.length;
  const firstTry = state.results.filter((r) => r.status === 'first_try').length;
  const assisted = state.results.filter((r) => r.status === 'assisted').length;
  const skipped = state.results.filter((r) => r.status === 'skipped').length;
  return {
    total,
    score: state.score,
    firstTry,
    assisted,
    skipped,
    percent: total > 0 ? Math.round((state.score / total) * 100) : 0,
  };
}
