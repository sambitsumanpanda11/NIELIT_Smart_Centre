import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import ArduinoUnoScene from './ArduinoUnoScene';
import ComponentInspector from './ComponentInspector';
import PinInspector from './PinInspector';

const CircuitBuilderPanel = lazy(() => import('./circuitBuilder/CircuitBuilderPanel'));
import {
  ACCURACY_BADGES,
  UNO_CAMERA_PRESETS,
  UNO_COMPONENTS,
  UNO_PINS,
  UNO_PIN_QUIZ_BANK,
  UNO_SPECS,
} from './ArduinoUnoData';
import {
  advancePinQuiz,
  createPinQuizState,
  getCurrentPinQuestion,
  getPinQuizSummary,
  submitPinQuizGuess,
} from './PinQuizEngine';

export default function ArduinoUnoExplorer() {
  const [mode, setMode] = useState('explorer'); // 'explorer' | 'quiz' | 'builder'
  const [environmentMode, setEnvironmentMode] = useState('showcase'); // 'showcase' | 'assembly' | 'clean'
  const [selectedComponentId, setSelectedComponentId] = useState('atmega328p');
  const [selectedPinId, setSelectedPinId] = useState(null);
  const [showLabels, setShowLabels] = useState(false);
  const [presetKey, setPresetKey] = useState('iso');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [focusTarget, setFocusTarget] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [quizState, setQuizState] = useState(() => createPinQuizState(UNO_PIN_QUIZ_BANK));

  const isQuizMode = mode === 'quiz';
  const currentQuestion = getCurrentPinQuestion(quizState);
  const quizSummary = useMemo(() => getPinQuizSummary(quizState), [quizState]);

  const selectedComponent = useMemo(
    () => UNO_COMPONENTS.find((c) => c.id === selectedComponentId) || null,
    [selectedComponentId],
  );

  const applyPreset = useCallback((key) => {
    setPresetKey(key);
    setPresetTrigger((n) => n + 1);
  }, []);

  const triggerFocus = useCallback((position) => {
    if (!position) return;
    setFocusTarget(position);
    setFocusTrigger((n) => n + 1);
  }, []);

  const handleSelectComponent = useCallback((id) => {
    if (isQuizMode) return;
    setSelectedPinId(null);
    setSelectedComponentId(id);
    if (!id) return;
    const comp = UNO_COMPONENTS.find((c) => c.id === id);
    if (comp?.position) triggerFocus(comp.position);
  }, [isQuizMode, triggerFocus]);

  const handleSelectPin = useCallback((pinId) => {
    if (isQuizMode) {
      if (!pinId) return;
      setQuizState((prev) => submitPinQuizGuess(prev, pinId));
      const pinObj = UNO_PINS.find((p) => p.id === pinId);
      if (pinObj?.position) triggerFocus(pinObj.position);
      return;
    }
    setSelectedComponentId(null);
    setSelectedPinId(pinId);
    const pinObj = UNO_PINS.find((p) => p.id === pinId);
    if (pinObj?.position) triggerFocus(pinObj.position);
  }, [isQuizMode, triggerFocus]);

  const handleClearPin = useCallback(() => {
    setSelectedPinId(null);
  }, []);

  const handleSwitchMode = (nextMode) => {
    setMode(nextMode);
    setSelectedPinId(null);
    if (nextMode === 'quiz') {
      setSelectedComponentId(null);
      setQuizState(createPinQuizState(UNO_PIN_QUIZ_BANK));
      applyPreset('front');
    } else {
      applyPreset('iso');
    }
  };

  // Visual quiz feedback arrays for BoardPinLayer
  const correctPinIds = useMemo(() => {
    if (!isQuizMode || !currentQuestion || quizState.lastGuessPinId === null) return [];
    return Array.isArray(currentQuestion.acceptedPinIds) && currentQuestion.acceptedPinIds.length > 0
      ? currentQuestion.acceptedPinIds
      : [currentQuestion.targetPinId];
  }, [isQuizMode, currentQuestion, quizState.lastGuessPinId]);

  const incorrectPinId = useMemo(() => {
    if (!isQuizMode || quizState.lastGuessPinId === null || quizState.lastCorrect) return null;
    return quizState.lastGuessPinId;
  }, [isQuizMode, quizState.lastGuessPinId, quizState.lastCorrect]);

  return (
    <div className="rlab-explorer">
      {/* Toolbar */}
      <div className="rlab-toolbar">
        <div className="rlab-toolbar-group">
          <span className="rlab-toolbar-label">Mode</span>
          <button
            type="button"
            className={`rlab-btn-tool ${mode === 'explorer' ? 'active' : ''}`}
            onClick={() => handleSwitchMode('explorer')}
          >
            Board & Pin Explorer
          </button>
          <button
            type="button"
            className={`rlab-btn-tool ${mode === 'quiz' ? 'active' : ''}`}
            onClick={() => handleSwitchMode('quiz')}
          >
            Pin Identification Quiz
          </button>
          <button
            type="button"
            className={`rlab-btn-tool ${mode === 'builder' ? 'active' : ''}`}
            onClick={() => setMode('builder')}
          >
            Circuit Builder
          </button>
          <span className="rlab-toolbar-label" style={{ marginLeft: 8 }}>Bench</span>
          {[
            { id: 'showcase', label: 'Lab Bench' },
            { id: 'assembly', label: 'Assembly' },
            { id: 'clean', label: 'Clean' },
          ].map((env) => (
            <button
              key={env.id}
              type="button"
              className={`rlab-btn-tool ${environmentMode === env.id ? 'active' : ''}`}
              onClick={() => setEnvironmentMode(env.id)}
            >
              {env.label}
            </button>
          ))}
        </div>

        <div className="rlab-toolbar-group">
          <span className="rlab-toolbar-label">Camera Views</span>
          {Object.entries(UNO_CAMERA_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              type="button"
              className={`rlab-btn-tool ${presetKey === key ? 'active' : ''}`}
              onClick={() => applyPreset(key)}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className="rlab-btn-tool"
            onClick={() => applyPreset('iso')}
          >
            Reset View
          </button>
          {!isQuizMode && (
            <button
              type="button"
              className={`rlab-btn-tool ${showLabels ? 'active' : ''}`}
              onClick={() => setShowLabels((prev) => !prev)}
            >
              {showLabels ? 'Hide 3D Labels' : 'Show 3D Labels'}
            </button>
          )}
        </div>
      </div>

      {/* Circuit Builder Workspace (lazy-loaded CB-3A) OR Main 3D Uno Stage */}
      {mode === 'builder' ? (
        <Suspense
          fallback={
            <div style={{ padding: 48, textAlign: 'center', color: '#94a3b8', fontSize: 13.5 }}>
              Loading Virtual Electronics Circuit Builder...
            </div>
          }
        >
          <CircuitBuilderPanel />
        </Suspense>
      ) : (
        <>
      {/* Main 3D Stage + Right Panel (Inspector OR Quiz) */}
      <div className="rlab-main-grid">
        <div className="rlab-canvas-card">
          <div className="rlab-canvas-wrap">
            <ArduinoUnoScene
              selectedComponentId={selectedComponentId}
              onSelectComponent={handleSelectComponent}
              selectedPinId={selectedPinId}
              onSelectPin={handleSelectPin}
              correctPinIds={correctPinIds}
              incorrectPinId={incorrectPinId}
              showLabels={isQuizMode ? false : showLabels}
              showPinTooltips={!isQuizMode}
              environmentMode={environmentMode}
              presetKey={presetKey}
              presetTrigger={presetTrigger}
              focusTarget={focusTarget}
              focusTrigger={focusTrigger}
            />
          </div>
          <div className="rlab-canvas-hint">
            {isQuizMode
              ? 'Pin Quiz active: Click the requested pin directly on the 3D Arduino Uno R3 board · Orbit/zoom enabled'
              : 'Drag to rotate 360° · Scroll to zoom · Click any individual pin or component to focus & inspect'}
          </div>
        </div>

        <div className="rlab-side-col">
          {isQuizMode ? (
            <div className="rlab-panel-card">
              <div className="rlab-panel-header">
                <div>
                  <div className="rlab-eyebrow-sm">Learning Mode · Interactive 3D</div>
                  <h4>Pin Identification Quiz</h4>
                </div>
                <span className="rlab-badge">
                  Score {quizSummary.score}/{quizSummary.total}
                </span>
              </div>

              {quizState.finished ? (
                <div className="rlab-quiz-summary">
                  <div className="rlab-quiz-score-lg">{quizSummary.percent}%</div>
                  <p className="rlab-body-text">
                    You identified <strong>{quizSummary.score}</strong> of <strong>{quizSummary.total}</strong> pins correctly.
                  </p>
                  <button
                    type="button"
                    className="rlab-btn-tool active"
                    onClick={() => setQuizState(createPinQuizState(UNO_PIN_QUIZ_BANK))}
                  >
                    Restart Quiz
                  </button>
                </div>
              ) : (
                <div className="rlab-quiz-body">
                  <div className="rlab-quiz-progress">
                    <span>
                      Question {quizSummary.progressCurrent} of {quizSummary.total}
                    </span>
                    <div className="rlab-progress-bar">
                      <div
                        className="rlab-progress-fill"
                        style={{ width: `${(quizSummary.progressCurrent / quizSummary.total) * 100}%` }}
                      />
                    </div>
                  </div>

                  <div className="rlab-quiz-prompt">{currentQuestion?.prompt}</div>

                  {quizState.lastGuessPinId !== null ? (
                    <div className={`rlab-quiz-feedback ${quizState.lastCorrect ? 'correct' : 'incorrect'}`}>
                      <strong>
                        {quizState.lastCorrect ? 'Correct!' : 'Incorrect'}
                      </strong>
                      <p style={{ margin: '4px 0 0' }}>{currentQuestion?.explanation}</p>
                      <div className="rlab-btn-row" style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className="rlab-btn-tool active"
                          onClick={() => setQuizState((prev) => advancePinQuiz(prev))}
                        >
                          {quizState.index + 1 >= quizSummary.total ? 'View Score' : 'Next Question →'}
                        </button>
                        <button
                          type="button"
                          className="rlab-btn-ghost"
                          onClick={() => setQuizState(createPinQuizState(UNO_PIN_QUIZ_BANK))}
                        >
                          Restart
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="rlab-muted">
                      Click the matching pin directly on the 3D Arduino Uno R3 header. Tooltips are hidden during quiz mode.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <ComponentInspector
              component={selectedComponent}
              onSelectComponent={handleSelectComponent}
              onFocusComponent={(c) => triggerFocus(c?.position)}
            />
          )}
        </div>
      </div>

      {/* Accuracy Legend */}
      <div className="rlab-accuracy-legend" role="note" aria-label="Data accuracy legend">
        {ACCURACY_BADGES.map((b) => (
          <div key={b.key} className="rlab-legend-item">
            <span className={`rlab-acc-badge rlab-acc-${b.key.toLowerCase()}`}>{b.label}</span>
            <span className="rlab-legend-desc">{b.description}</span>
          </div>
        ))}
      </div>

      {/* Interactive Pinout Table (Synchronized with 3D Board) */}
      {!isQuizMode && (
        <PinInspector
          selectedPinId={selectedPinId}
          onSelectPin={handleSelectPin}
          onClearSelection={handleClearPin}
        />
      )}

      {/* Board Specs Summary */}
      <div className="rlab-panel-card">
        <div className="rlab-panel-header">
          <div>
            <h4>Arduino Uno Rev3 — Verified Technical Specifications</h4>
            <span className="rlab-muted-sm">
              Reference:{' '}
              <a
                href="https://docs.arduino.cc/hardware/uno-rev3/"
                target="_blank"
                rel="noopener noreferrer"
                className="rlab-inline-link"
              >
                Official Arduino Uno Rev3 Documentation ↗
              </a>
            </span>
          </div>
          <span className="rlab-badge">68.6 × 53.4 mm</span>
        </div>
        <div className="rlab-specs-grid">
          {UNO_SPECS.map((item) => (
            <div key={item.label} className="rlab-spec-box">
              <span className="rlab-spec-box-label">{item.label}</span>
              <span className="rlab-spec-box-val">{item.value}</span>
            </div>
          ))}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
