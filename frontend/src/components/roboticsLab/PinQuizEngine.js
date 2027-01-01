/**
 * Board-agnostic Pin Identification Quiz Engine
 * Works with any board's pin list and question bank without hardware-specific assumptions.
 */

function defaultShuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createPinQuizState(questionBank = [], { shuffle = defaultShuffle } = {}) {
  const questions = shuffle(questionBank);
  return {
    questions,
    index: 0,
    score: 0,
    answeredCount: 0,
    lastGuessPinId: null,
    lastCorrect: null,
    finished: questions.length === 0,
    results: [],
  };
}

export function getCurrentPinQuestion(state) {
  if (!state || state.finished || state.index >= state.questions.length) return null;
  return state.questions[state.index];
}

export function submitPinQuizGuess(state, pinId) {
  const current = getCurrentPinQuestion(state);
  if (!current || state.lastGuessPinId !== null) return state;

  const acceptedIds = Array.isArray(current.acceptedPinIds) && current.acceptedPinIds.length > 0
    ? current.acceptedPinIds
    : [current.targetPinId];
  const isCorrect = acceptedIds.includes(pinId);

  return {
    ...state,
    score: isCorrect ? state.score + 1 : state.score,
    answeredCount: state.answeredCount + 1,
    lastGuessPinId: pinId,
    lastCorrect: isCorrect,
    results: [
      ...state.results,
      {
        questionId: current.id,
        prompt: current.prompt,
        guessedPinId: pinId,
        targetPinId: current.targetPinId,
        correct: isCorrect,
      },
    ],
  };
}

export function advancePinQuiz(state) {
  if (!state || state.finished) return state;
  const nextIndex = state.index + 1;
  const finished = nextIndex >= state.questions.length;
  return {
    ...state,
    index: finished ? state.index : nextIndex,
    lastGuessPinId: null,
    lastCorrect: null,
    finished,
  };
}

export function getPinQuizSummary(state) {
  const total = state?.questions?.length || 0;
  const score = state?.score || 0;
  const percent = total > 0 ? Math.round((score / total) * 100) : 0;
  return {
    score,
    total,
    percent,
    answeredCount: state?.answeredCount || 0,
    progressCurrent: total === 0 ? 0 : Math.min(state.index + 1, total),
  };
}
