import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { IOT_BOARDS } from './iotBoardsData';
import { ArduinoUnoRealistic, Esp32Realistic, RaspberryPi4Realistic } from './RealisticBoardModels';
import WiringPracticePanel from './WiringPracticePanel';
import {
  createQuizState,
  applyQuizGuess,
  applyQuizHint,
  applyQuizSkip,
  getQuizSummary,
} from './findPartQuizEngine';

const VIEW_PRESETS = {
  iso: { label: '3D View', pos: [7.2, 6.2, 7.6], target: [0, 0, 0] },
  top: { label: 'Top', pos: [0, 10.2, 0.15], target: [0, 0, 0] },
  bottom: { label: 'Bottom', pos: [0, -10.2, 0.15], target: [0, 0, 0] },
  front: { label: 'Front', pos: [0, 1.4, 9.8], target: [0, 0, 0] },
};

function BoardCameraRig({ controlsRef, presetKey, trigger }) {
  const goalPos = useRef(null);
  const goalLook = useRef(null);
  const lastTrigger = useRef(0);

  useFrame(({ camera }, delta) => {
    if (trigger && trigger !== lastTrigger.current) {
      lastTrigger.current = trigger;
      const p = VIEW_PRESETS[presetKey] || VIEW_PRESETS.iso;
      goalPos.current = new THREE.Vector3(...p.pos);
      goalLook.current = new THREE.Vector3(...p.target);
    }
    if (!goalPos.current || !goalLook.current) return;
    const step = Math.min(1, delta * 7);
    camera.position.lerp(goalPos.current, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(goalLook.current, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(goalPos.current) < 0.04) {
      goalPos.current = null;
      goalLook.current = null;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minAzimuthAngle={-Infinity}
      maxAzimuthAngle={Infinity}
      minPolarAngle={0.05}
      maxPolarAngle={Math.PI - 0.05}
      minDistance={3.2}
      maxDistance={18}
      onStart={() => {
        goalPos.current = null;
        goalLook.current = null;
      }}
    />
  );
}

export default function BoardWorkbench3D({ benchLabel = 'Bench 1', onClose }) {
  const controlsRef = useRef();
  const pointerDownPos = useRef(null);
  const quizFlashTimerRef = useRef(null);
  const [mode, setMode] = useState('viewer'); // 'viewer' | 'wiring' | 'quiz'
  const [boardKey, setBoardKey] = useState('uno');
  const [presetKey, setPresetKey] = useState('iso');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [showLabels, setShowLabels] = useState(true);
  const [selectedPartId, setSelectedPartId] = useState(null);
  const [quizState, setQuizState] = useState(() => createQuizState('uno'));

  const board = IOT_BOARDS[boardKey] || IOT_BOARDS.uno;
  const isQuizMode = mode === 'quiz';
  const effectiveShowLabels = isQuizMode ? false : showLabels;
  const quizSummary = useMemo(() => getQuizSummary(quizState), [quizState]);
  const currentQuestion = !quizState.finished ? quizState.questions[quizState.index] : null;
  const selectedPart = useMemo(
    () => board.parts.find((p) => p.id === selectedPartId) || null,
    [board, selectedPartId]
  );

  const clearQuizFlashTimer = () => {
    if (quizFlashTimerRef.current) {
      clearTimeout(quizFlashTimerRef.current);
      quizFlashTimerRef.current = null;
    }
  };

  useEffect(() => () => clearQuizFlashTimer(), []);

  const switchBoard = (key) => {
    clearQuizFlashTimer();
    setBoardKey(key);
    setSelectedPartId(null);
    setPresetKey('iso');
    setPresetTrigger((n) => n + 1);
    setQuizState(createQuizState(key));
  };

  const applyPreset = (key) => {
    setPresetKey(key);
    setPresetTrigger((n) => n + 1);
  };

  // Drag-safe click handler: rotating (drag > 6px) never registers a part guess or selection.
  const handlePartClick = (partId) => {
    if (pointerDownPos.current) {
      const dist = pointerDownPos.current.dist;
      if (dist > 6) return;
    }
    if (isQuizMode) {
      setQuizState((prev) => applyQuizGuess(prev, partId));
      setSelectedPartId(partId);
      clearQuizFlashTimer();
      quizFlashTimerRef.current = setTimeout(() => {
        setSelectedPartId(null);
        quizFlashTimerRef.current = null;
      }, 500);
    } else {
      setSelectedPartId(partId);
    }
  };

  // Keyboard shortcuts during quiz: H = Hint, S = Skip, R = Restart, 1-4 = camera views
  useEffect(() => {
    if (!isQuizMode) return undefined;
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'h') setQuizState((prev) => applyQuizHint(prev));
      else if (k === 's') setQuizState((prev) => applyQuizSkip(prev));
      else if (k === 'r') setQuizState(createQuizState(boardKey));
      else if (k === '1') applyPreset('iso');
      else if (k === '2') applyPreset('top');
      else if (k === '3') applyPreset('bottom');
      else if (k === '4') applyPreset('front');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isQuizMode, boardKey]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        style={{
          width: 'min(1160px, 100%)',
          maxHeight: '92vh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: 14,
          border: '1px solid #cbd5e1',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {/* Top bar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>
              3D Board Workbench — {benchLabel}
            </h3>
            <div style={{ fontSize: 12.5, color: '#475569' }}>
              Rotate, zoom, switch views, and click any component on the PCB for an explanation.
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => setMode('viewer')}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: mode === 'viewer' ? '1px solid #0284c7' : '1px solid #cbd5e1',
                background: mode === 'viewer' ? '#e0f2fe' : '#f8fafc',
                color: mode === 'viewer' ? '#0369a1' : '#334155',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              3D Board Viewer
            </button>
            <button
              type="button"
              onClick={() => setMode('wiring')}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: mode === 'wiring' ? '1px solid #16a34a' : '1px solid #cbd5e1',
                background: mode === 'wiring' ? '#dcfce7' : '#f8fafc',
                color: mode === 'wiring' ? '#166534' : '#334155',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              Wiring Practice
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('quiz');
                setSelectedPartId(null);
                setQuizState(createQuizState(boardKey));
              }}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: mode === 'quiz' ? '1px solid #7c3aed' : '1px solid #cbd5e1',
                background: mode === 'quiz' ? '#ede9fe' : '#f8fafc',
                color: mode === 'quiz' ? '#5b21b6' : '#334155',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              Find the Part Quiz
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close board workbench"
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#0f172a',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Back to Lab View ×
            </button>
          </div>
        </div>

        {mode === 'wiring' ? (
          <WiringPracticePanel boardKey={boardKey} onBoardChange={switchBoard} />
        ) : (
          <>

            {/* Board tabs + Camera presets */}
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, padding: '8px 10px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {Object.values(IOT_BOARDS).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => switchBoard(b.id)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: boardKey === b.id ? '1px solid #0284c7' : '1px solid #cbd5e1',
                      background: boardKey === b.id ? '#e0f2fe' : '#ffffff',
                      color: boardKey === b.id ? '#0369a1' : '#334155',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {b.name}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {Object.entries(VIEW_PRESETS).map(([key, p]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 6,
                      border: presetKey === key ? '1px solid #2563eb' : '1px solid #cbd5e1',
                      background: presetKey === key ? '#eff6ff' : '#ffffff',
                      color: presetKey === key ? '#1d4ed8' : '#334155',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {p.label}
                  </button>
                ))}
                {!isQuizMode && (
                  <button
                    type="button"
                    onClick={() => setShowLabels((v) => !v)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 6,
                      border: showLabels ? '1px solid #16a34a' : '1px solid #cbd5e1',
                      background: showLabels ? '#dcfce7' : '#ffffff',
                      color: showLabels ? '#166534' : '#334155',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Labels: {showLabels ? 'On' : 'Off'}
                  </button>
                )}
                {isQuizMode && (
                  <span style={{ fontSize: 11.5, color: '#5b21b6', fontWeight: 700, padding: '5px 8px' }}>
                    Labels hidden during quiz
                  </span>
                )}
              </div>
            </div>

            {/* Voltage Warning Banner */}
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                background: board.logicVoltage === '3.3V' ? '#fef3c7' : '#eff6ff',
                border: board.logicVoltage === '3.3V' ? '1px solid #f59e0b' : '1px solid #93c5fd',
                color: board.logicVoltage === '3.3V' ? '#92400e' : '#1e3a8a',
                fontSize: 12.5,
              }}
            >
              <strong>Logic Voltage: {board.logicVoltage}</strong> · Power: {board.powerInput} — {board.warning}
            </div>

            {/* Main Viewer + Part Inspector / Quiz Panel */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 310px', gap: 14 }}>
              <div
                onPointerDown={(e) => {
                  pointerDownPos.current = { x: e.clientX, y: e.clientY, dist: 0 };
                }}
                onPointerMove={(e) => {
                  if (!pointerDownPos.current) return;
                  const dx = e.clientX - pointerDownPos.current.x;
                  const dy = e.clientY - pointerDownPos.current.y;
                  pointerDownPos.current.dist = Math.max(pointerDownPos.current.dist, Math.hypot(dx, dy));
                }}
                style={{
                  height: 410,
                  borderRadius: 10,
                  overflow: 'hidden',
                  border: '1px solid #cbd5e1',
                  background: '#e2e8f0',
                  touchAction: 'none',
                }}
              >
                <Canvas
                  shadows
                  gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
                  camera={{ position: VIEW_PRESETS.iso.pos, fov: 40 }}
                  onPointerMissed={() => { if (!isQuizMode) setSelectedPartId(null); }}
                >
                  <color attach="background" args={['#dde3ec']} />
                  <Suspense fallback={null}>
                    <Environment files="/textures/small_empty_room_1_1k.hdr" environmentIntensity={0.68} />
                  </Suspense>
                  {/* Soft 3-point studio lighting */}
                  <hemisphereLight args={['#f8fafc', '#94a3b8', 0.65]} />
                  <directionalLight
                    position={[7, 11, 6]}
                    color="#fff6e8"
                    intensity={1.25}
                    castShadow
                    shadow-mapSize={[1024, 1024]}
                    shadow-bias={-0.0004}
                  />
                  <directionalLight position={[-7, 5, -6]} color="#cfe4ff" intensity={0.55} />
                  <directionalLight position={[-4, -9, 4]} color="#e2e8f0" intensity={0.45} />

                  {boardKey === 'uno' && (
                    <ArduinoUnoRealistic selectedPartId={selectedPartId} onSelect={handlePartClick} showLabels={effectiveShowLabels} />
                  )}
                  {boardKey === 'esp32' && (
                    <Esp32Realistic selectedPartId={selectedPartId} onSelect={handlePartClick} showLabels={effectiveShowLabels} />
                  )}
                  {boardKey === 'rpi' && (
                    <RaspberryPi4Realistic selectedPartId={selectedPartId} onSelect={handlePartClick} showLabels={effectiveShowLabels} />
                  )}

                  <BoardCameraRig controlsRef={controlsRef} presetKey={presetKey} trigger={presetTrigger} />
                </Canvas>
              </div>

              {/* Right panel: Quiz UI OR Part explanation panel (parts list hidden during quiz) */}
              {isQuizMode ? (
                <div
                  role="region"
                  aria-label="Find the part quiz"
                  style={{
                    borderRadius: 10,
                    border: '1px solid #c4b5fd',
                    background: '#f5f3ff',
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    maxHeight: 410,
                    overflowY: 'auto',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13.5, color: '#4c1d95' }}>Find the Part Quiz</strong>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#5b21b6' }}>
                      Score: {quizSummary.score} / {quizSummary.total}
                    </span>
                  </div>

                  {!quizState.finished && currentQuestion ? (
                    <>
                      <div style={{ fontSize: 12, color: '#6d28d9' }}>
                        Question {quizState.index + 1} of {quizState.questions.length}
                      </div>
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 8,
                          background: '#ffffff',
                          border: '1px solid #ddd6fe',
                          fontSize: 14,
                          fontWeight: 700,
                          color: '#0f172a',
                        }}
                      >
                        {currentQuestion.prompt}
                      </div>
                      <div style={{ fontSize: 11.5, color: '#475569' }}>
                        Click or tap the part on the 3D board. Drag to rotate without guessing.
                        <br />
                        Keys: <strong>H</strong> Hint · <strong>S</strong> Skip · <strong>R</strong> Restart · <strong>1–4</strong> Views
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => setQuizState((prev) => applyQuizHint(prev))}
                          style={{ flex: 1, padding: '6px 10px', borderRadius: 6, border: '1px solid #f59e0b', background: '#fef3c7', color: '#92400e', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                        >
                          Hint (H)
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuizState((prev) => applyQuizSkip(prev))}
                          style={{ flex: 1, padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: '#334155', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
                        >
                          Skip (S)
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuizState(createQuizState(boardKey))}
                          style={{ flex: 1, padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
                        >
                          Restart (R)
                        </button>
                      </div>
                    </>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ padding: 12, borderRadius: 8, background: '#dcfce7', border: '1px solid #16a34a', color: '#166534', fontSize: 13 }}>
                        <strong>Quiz Complete!</strong>
                        <br />
                        Score (first try, no hint): <strong>{quizSummary.score} / {quizSummary.total} ({quizSummary.percent}%)</strong>
                      </div>
                      <div style={{ fontSize: 12, color: '#334155' }}>
                        First try (no hint): <strong>{quizSummary.firstTry}</strong> · With hint/retry: <strong>{quizSummary.assisted}</strong> · Skipped: <strong>{quizSummary.skipped}</strong>
                      </div>
                      <div style={{ maxHeight: 150, overflowY: 'auto', border: '1px solid #ddd6fe', borderRadius: 6, background: '#ffffff', padding: 6, fontSize: 11.5 }}>
                        {quizState.results.map((r, i) => (
                          <div key={r.partId} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 4px', borderTop: i > 0 ? '1px solid #f1f5f9' : 'none' }}>
                            <span>{r.partName}</span>
                            <strong style={{ color: r.status === 'first_try' ? '#166534' : r.status === 'skipped' ? '#64748b' : '#92400e' }}>
                              {r.status === 'first_try' ? '+1 First try' : r.status === 'skipped' ? 'Skipped' : 'Hint/retry (0)'}
                            </strong>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setQuizState(createQuizState(boardKey))}
                        style={{ padding: '7px 12px', borderRadius: 7, border: 'none', background: '#6d28d9', color: '#ffffff', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Restart Quiz
                      </button>
                    </div>
                  )}

                  {quizState.feedback && (
                    <div
                      role="status"
                      aria-live="polite"
                      style={{
                        padding: 9,
                        borderRadius: 7,
                        fontSize: 12,
                        border:
                          quizState.feedback.tone === 'success'
                            ? '1px solid #16a34a'
                            : quizState.feedback.tone === 'error'
                              ? '1px solid #ef4444'
                              : '1px solid #f59e0b',
                        background:
                          quizState.feedback.tone === 'success'
                            ? '#dcfce7'
                            : quizState.feedback.tone === 'error'
                              ? '#fef2f2'
                              : '#fef3c7',
                        color:
                          quizState.feedback.tone === 'success'
                            ? '#166534'
                            : quizState.feedback.tone === 'error'
                              ? '#991b1b'
                              : '#92400e',
                      }}
                    >
                      {quizState.feedback.text}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    maxHeight: 410,
                    overflowY: 'auto',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>
                    {selectedPart ? selectedPart.name : board.name}
                  </div>
                  {selectedPart ? (
                    <>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: '#e0f2fe', color: '#0369a1' }}>
                          {selectedPart.category}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: '#dcfce7', color: '#166534' }}>
                          {selectedPart.voltage}
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: 12.5, color: '#334155', lineHeight: 1.5 }}>
                        {selectedPart.description}
                      </p>
                    </>
                  ) : (
                    <p style={{ margin: 0, fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
                      <strong>Chip:</strong> {board.chip}
                      <br />
                      Click any component in the 3D board view or select from the list below to inspect its role and voltage rating.
                    </p>
                  )}

                  <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '4px 0' }} />
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                    Parts ({board.parts.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {board.parts.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        onClick={() => setSelectedPartId(part.id)}
                        style={{
                          textAlign: 'left',
                          padding: '5px 8px',
                          borderRadius: 6,
                          border: selectedPartId === part.id ? '1px solid #0284c7' : '1px solid transparent',
                          background: selectedPartId === part.id ? '#e0f2fe' : '#ffffff',
                          color: '#0f172a',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        {part.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Pinout & Voltage Reference Table (hidden during quiz so answers aren't given away) */}
            {!isQuizMode && (
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                <div style={{ padding: '8px 12px', background: '#f8fafc', fontWeight: 700, fontSize: 12.5, color: '#0f172a', borderBottom: '1px solid #e2e8f0' }}>
                  Pinout & Voltage Reference — {board.name}
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#334155' }}>
                      <th style={{ padding: '6px 12px' }}>Pins</th>
                      <th style={{ padding: '6px 12px' }}>Function</th>
                      <th style={{ padding: '6px 12px' }}>Voltage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.pinouts.map((row, idx) => (
                      <tr key={idx} style={{ borderTop: '1px solid #e2e8f0', color: '#1e293b' }}>
                        <td style={{ padding: '6px 12px', fontWeight: 600 }}>{row.pin}</td>
                        <td style={{ padding: '6px 12px' }}>{row.role}</td>
                        <td style={{ padding: '6px 12px' }}>{row.voltage}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
