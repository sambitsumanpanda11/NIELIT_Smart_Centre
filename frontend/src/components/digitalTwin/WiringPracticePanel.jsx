import React, { useEffect, useMemo, useState } from 'react';
import { BOARD_PINS, MISSION_META, validateWiring } from './wiringValidator';
import { getNextHint } from './wiringHintEngine';

const WIRE_COLORS = ['#0284c7', '#e11d48', '#16a34a', '#d97706', '#7c3aed', '#0f766e'];

export default function WiringPracticePanel({ boardKey, onBoardChange }) {
  const [missionKey, setMissionKey] = useState('led');
  const [wires, setWires] = useState([]);
  const [selectedPin, setSelectedPin] = useState(null);
  const [selectedWireIdx, setSelectedWireIdx] = useState(null);
  const [running, setRunning] = useState(false);
  const [blinkOn, setBlinkOn] = useState(false);
  const [buttonPressed, setButtonPressed] = useState(false);
  const [simTempC, setSimTempC] = useState(26.5);
  const [hintLevel, setHintLevel] = useState(0); // 0 = hidden, 1..3 = hint level
  const [hintsUsed, setHintsUsed] = useState(0);

  const board = BOARD_PINS[boardKey] || BOARD_PINS.uno;
  const mission = MISSION_META[missionKey] || MISSION_META.led;

  const result = useMemo(
    () => validateWiring(board.id, mission.id, wires),
    [board.id, mission.id, wires]
  );

  const activeHint = useMemo(
    () => (hintLevel > 0 ? getNextHint(board.id, mission.id, wires, hintLevel) : null),
    [board.id, mission.id, wires, hintLevel]
  );

  const highlightedPinSet = useMemo(
    () => new Set(activeHint?.highlightPins || []),
    [activeHint]
  );

  // Stop simulation immediately if wiring becomes invalid
  useEffect(() => {
    if (!result.isValid && running) {
      setRunning(false);
    }
  }, [result.isValid, running]);

  // Simple blink timer for LED mission
  useEffect(() => {
    if (!running || missionKey !== 'led') {
      setBlinkOn(false);
      return undefined;
    }
    setBlinkOn(true);
    const id = setInterval(() => setBlinkOn((v) => !v), 550);
    return () => clearInterval(id);
  }, [running, missionKey]);

  const pinLookup = useMemo(() => {
    const map = {};
    board.pins.forEach((p, idx) => {
      map[p.id] = { ...p, x: 165, y: 52 + idx * 46 };
    });
    mission.componentPins.forEach((p, idx) => {
      map[p.id] = { ...p, x: 515, y: 62 + idx * 54 };
    });
    return map;
  }, [board, mission]);

  const handlePinClick = (pinId) => {
    if (!selectedPin) {
      setSelectedPin(pinId);
      return;
    }
    if (selectedPin === pinId) {
      setSelectedPin(null);
      return;
    }
    const dup = wires.some(
      (w) => (w.from === selectedPin && w.to === pinId) || (w.from === pinId && w.to === selectedPin)
    );
    if (!dup) {
      setWires((prev) => [
        ...prev,
        {
          from: selectedPin,
          to: pinId,
          color: WIRE_COLORS[prev.length % WIRE_COLORS.length],
        },
      ]);
      setHintLevel(0);
    }
    setSelectedPin(null);
  };

  const handleHintClick = () => {
    setHintLevel((prev) => (prev >= 3 ? 3 : prev + 1));
    setHintsUsed((n) => n + 1);
  };

  const handleUndo = () => {
    setWires((prev) => prev.slice(0, -1));
    setSelectedWireIdx(null);
    setHintLevel(0);
  };

  const handleDeleteWire = () => {
    if (selectedWireIdx === null) return;
    setWires((prev) => prev.filter((_, idx) => idx !== selectedWireIdx));
    setSelectedWireIdx(null);
    setHintLevel(0);
  };

  const handleReset = () => {
    setWires([]);
    setSelectedPin(null);
    setSelectedWireIdx(null);
    setRunning(false);
    setHintLevel(0);
    setHintsUsed(0);
  };

  const switchMission = (nextKey) => {
    setMissionKey(nextKey);
    handleReset();
  };

  const switchBoard = (nextKey) => {
    onBoardChange(nextKey);
    handleReset();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Explicit simplified simulation notice */}
      <div
        style={{
          padding: '8px 12px',
          borderRadius: 8,
          background: '#fef3c7',
          border: '1px solid #f59e0b',
          color: '#92400e',
          fontSize: 12.5,
          fontWeight: 600,
        }}
      >
        Simplified simulation — checks wiring rules and safety only; it does not run real firmware or code.
      </div>

      {/* Board + Mission selectors */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, padding: '8px 10px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {Object.values(BOARD_PINS).map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => switchBoard(b.id)}
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                border: boardKey === b.id ? '1px solid #0284c7' : '1px solid #cbd5e1',
                background: boardKey === b.id ? '#e0f2fe' : '#ffffff',
                color: boardKey === b.id ? '#0369a1' : '#334155',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {b.name}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {Object.values(MISSION_META).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => switchMission(m.id)}
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                border: missionKey === m.id ? '1px solid #16a34a' : '1px solid #cbd5e1',
                background: missionKey === m.id ? '#dcfce7' : '#ffffff',
                color: missionKey === m.id ? '#166534' : '#334155',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {m.title}
            </button>
          ))}
        </div>
      </div>

      {/* Goal & datasheet note */}
      <div style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.5 }}>
        <strong>Goal:</strong> {mission.goal}{' '}
        <span style={{ color: '#64748b' }}>({mission.hint(board.recommended)})</span>
        {mission.datasheetNote && (
          <div style={{ marginTop: 4, padding: '6px 10px', borderRadius: 6, background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: 12 }}>
            <strong>Datasheet note:</strong> {mission.datasheetNote}
          </div>
        )}
      </div>

      {/* Action toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          disabled={!result.isValid}
          style={{
            padding: '6px 14px',
            borderRadius: 7,
            border: 'none',
            background: result.isValid ? (running ? '#dc2626' : '#16a34a') : '#cbd5e1',
            color: result.isValid ? '#ffffff' : '#64748b',
            fontSize: 12.5,
            fontWeight: 700,
            cursor: result.isValid ? 'pointer' : 'not-allowed',
          }}
        >
          {running ? 'Stop Simulation' : 'Run Simulation'}
        </button>
        <button
          type="button"
          onClick={handleUndo}
          disabled={wires.length === 0}
          style={{
            padding: '6px 12px',
            borderRadius: 7,
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: wires.length === 0 ? '#94a3b8' : '#0f172a',
            fontSize: 12,
            fontWeight: 600,
            cursor: wires.length === 0 ? 'not-allowed' : 'pointer',
          }}
        >
          Undo
        </button>
        <button
          type="button"
          onClick={handleDeleteWire}
          disabled={selectedWireIdx === null}
          style={{
            padding: '6px 12px',
            borderRadius: 7,
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: selectedWireIdx === null ? '#94a3b8' : '#dc2626',
            fontSize: 12,
            fontWeight: 600,
            cursor: selectedWireIdx === null ? 'not-allowed' : 'pointer',
          }}
        >
          Delete wire
        </button>
        <button
          type="button"
          onClick={handleHintClick}
          disabled={result.isValid}
          style={{
            padding: '6px 12px',
            borderRadius: 7,
            border: '1px solid #f59e0b',
            background: result.isValid ? '#f1f5f9' : '#fef3c7',
            color: result.isValid ? '#94a3b8' : '#92400e',
            fontSize: 12,
            fontWeight: 700,
            cursor: result.isValid ? 'not-allowed' : 'pointer',
          }}
        >
          {hintLevel === 0 ? 'Hint (1/3)' : hintLevel < 3 ? `Hint (${hintLevel + 1}/3)` : 'Hint (3/3)'}
        </button>
        <span style={{ fontSize: 12, color: '#475569', fontWeight: 600 }}>
          Hints used: {hintsUsed}
        </span>
        <button
          type="button"
          onClick={handleReset}
          style={{
            padding: '6px 12px',
            borderRadius: 7,
            border: '1px solid #cbd5e1',
            background: '#f8fafc',
            color: '#334155',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Reset
        </button>
        {selectedPin && (
          <span style={{ fontSize: 12, color: '#0284c7', fontWeight: 600 }}>
            Selected pin: {selectedPin} — click a second pin to connect
          </span>
        )}
      </div>

      {/* Interactive SVG Wiring Diagram */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 310px', gap: 14 }}>
        <div style={{ borderRadius: 10, border: '1px solid #cbd5e1', background: '#f8fafc', overflow: 'hidden' }}>
          <svg viewBox="0 0 680 340" style={{ width: '100%', height: 'auto', display: 'block' }}>
            {/* Board header box */}
            <rect x="20" y="20" width="145" height="300" rx="10" fill="#0f172a" />
            <text x="92" y="38" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700">
              {board.id.toUpperCase()} ({board.logicVoltage}V)
            </text>

            {/* Components box */}
            <rect x="515" y="20" width="145" height="300" rx="10" fill="#e2e8f0" stroke="#94a3b8" />
            <text x="587" y="38" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700">
              COMPONENTS
            </text>

            {/* Wires */}
            {wires.map((w, idx) => {
              const a = pinLookup[w.from];
              const b = pinLookup[w.to];
              if (!a || !b) return null;
              const isSel = selectedWireIdx === idx;
              const midX = (a.x + b.x) / 2;
              const curveOffset = (idx % 2 === 0 ? -1 : 1) * (18 + (idx % 4) * 10);
              const d = `M ${a.x} ${a.y} Q ${midX + curveOffset} ${(a.y + b.y) / 2 + curveOffset * 0.35} ${b.x} ${b.y}`;
              return (
                <path
                  key={`${w.from}-${w.to}-${idx}`}
                  d={d}
                  fill="none"
                  stroke={isSel ? '#ef4444' : w.color}
                  strokeWidth={isSel ? 5 : 3.5}
                  strokeLinecap="round"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedWireIdx(idx === selectedWireIdx ? null : idx)}
                />
              );
            })}

            {/* Faded dashed guide wire (Level 3 hint — never auto-places) */}
            {activeHint?.guideWire && (() => {
              const ga = pinLookup[activeHint.guideWire.from];
              const gb = pinLookup[activeHint.guideWire.to];
              if (!ga || !gb) return null;
              const midX = (ga.x + gb.x) / 2;
              const gd = `M ${ga.x} ${ga.y} Q ${midX} ${(ga.y + gb.y) / 2 - 22} ${gb.x} ${gb.y}`;
              return (
                <g style={{ pointerEvents: 'none' }}>
                  <path
                    d={gd}
                    fill="none"
                    stroke="#d97706"
                    strokeWidth="4"
                    strokeDasharray="7 6"
                    opacity="0.5"
                    strokeLinecap="round"
                  />
                  <text
                    x={midX}
                    y={(ga.y + gb.y) / 2 - 28}
                    textAnchor="middle"
                    fill="#92400e"
                    fontSize="10"
                    fontWeight="700"
                  >
                    Guide wire (connect yourself)
                  </text>
                </g>
              );
            })()}

            {/* Board pins */}
            {board.pins.map((p) => {
              const pos = pinLookup[p.id];
              const isSel = selectedPin === p.id;
              const isHintPin = highlightedPinSet.has(p.id);
              return (
                <g key={p.id} style={{ cursor: 'pointer' }} onClick={() => handlePinClick(p.id)}>
                  {isHintPin && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={13}
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="2.5"
                      strokeDasharray="4 3"
                    />
                  )}
                  <text x={pos.x - 14} y={pos.y + 4} textAnchor="end" fill="#f8fafc" fontSize="11" fontWeight="600">
                    {p.label}
                  </text>
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={isSel ? 9 : 7}
                    fill={isSel ? '#38bdf8' : p.kind === 'power5v' ? '#ef4444' : p.kind === 'power3v3' ? '#f59e0b' : p.kind === 'gnd' ? '#64748b' : '#22c55e'}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </g>
              );
            })}

            {/* Component pins */}
            {mission.componentPins.map((p) => {
              const pos = pinLookup[p.id];
              const isSel = selectedPin === p.id;
              const isHintPin = highlightedPinSet.has(p.id);
              return (
                <g key={p.id} style={{ cursor: 'pointer' }} onClick={() => handlePinClick(p.id)}>
                  {isHintPin && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={13}
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="2.5"
                      strokeDasharray="4 3"
                    />
                  )}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={isSel ? 9 : 7}
                    fill={isSel ? '#38bdf8' : '#0284c7'}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text x={pos.x + 12} y={pos.y + 4} textAnchor="start" fill="#0f172a" fontSize="10.5" fontWeight="600">
                    {p.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Status, errors & live simplified output */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {activeHint && (
            <div style={{ padding: 12, borderRadius: 8, background: '#fffbeb', border: '1px solid #f59e0b', color: '#78350f', fontSize: 12.5 }}>
              <strong>Hint (Level {activeHint.level}/3):</strong> {activeHint.message}
              {activeHint.highlightText && (
                <div style={{ marginTop: 6, fontSize: 12, color: '#92400e' }}>
                  {activeHint.highlightText}
                </div>
              )}
            </div>
          )}

          {result.isValid ? (
            <div style={{ padding: 12, borderRadius: 8, background: '#dcfce7', border: '1px solid #16a34a', color: '#166534', fontSize: 12.5 }}>
              <strong>Wiring valid!</strong> Click <strong>Run Simulation</strong> to preview the simplified output.
              <div style={{ marginTop: 4, fontSize: 12 }}>
                Total hints used for this mission: <strong>{hintsUsed}</strong>
              </div>
            </div>
          ) : (
            <div style={{ padding: 12, borderRadius: 8, background: '#fef2f2', border: '1px solid #ef4444', color: '#991b1b', fontSize: 12.5 }}>
              <strong>Run disabled — fix these issues ({result.errors.length}):</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {result.errors.map((err, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Simulated Output */}
          {running && result.isValid && (
            <div style={{ padding: 12, borderRadius: 8, background: '#ffffff', border: '1px solid #cbd5e1', fontSize: 12.5, color: '#0f172a' }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Simulated Output</div>
              {missionKey === 'led' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: blinkOn ? '#f59e0b' : '#cbd5e1',
                      boxShadow: blinkOn ? '0 0 14px #f59e0b' : 'none',
                    }}
                  />
                  <span>LED is {blinkOn ? 'ON (HIGH)' : 'OFF (LOW)'}</span>
                </div>
              )}
              {missionKey === 'button' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    onMouseDown={() => setButtonPressed(true)}
                    onMouseUp={() => setButtonPressed(false)}
                    onMouseLeave={() => setButtonPressed(false)}
                    onClick={() => setButtonPressed((v) => !v)}
                    style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #0284c7', background: buttonPressed ? '#0284c7' : '#e0f2fe', color: buttonPressed ? '#fff' : '#0369a1', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {buttonPressed ? 'Button PRESSED' : 'Click to Press Button'}
                  </button>
                  <span>GPIO reading (pull-up): <strong>{buttonPressed ? 'LOW (0)' : 'HIGH (1)'}</strong></span>
                </div>
              )}
              {missionKey === 'temp' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div>Simulated DS18B20 readout: <strong>{simTempC.toFixed(1)} °C</strong></div>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    step="0.5"
                    value={simTempC}
                    onChange={(e) => setSimTempC(Number(e.target.value))}
                  />
                </div>
              )}
            </div>
          )}

          {/* Placed wires list */}
          <div style={{ padding: 10, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', maxHeight: 150, overflowY: 'auto' }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 6 }}>
              Wires ({wires.length})
            </div>
            {wires.length === 0 ? (
              <div style={{ fontSize: 12, color: '#64748b' }}>No wires placed yet. Click two pins to connect them.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {wires.map((w, idx) => (
                  <div
                    key={idx}
                    onClick={() => setSelectedWireIdx(idx)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '4px 8px',
                      borderRadius: 6,
                      fontSize: 11.5,
                      cursor: 'pointer',
                      border: selectedWireIdx === idx ? '1px solid #ef4444' : '1px solid #e2e8f0',
                      background: selectedWireIdx === idx ? '#fef2f2' : '#ffffff',
                    }}
                  >
                    <span>
                      <strong style={{ color: w.color }}>●</strong> {w.from} ↔ {w.to}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setWires((prev) => prev.filter((_, i) => i !== idx));
                        setSelectedWireIdx(null);
                      }}
                      style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontWeight: 700 }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
