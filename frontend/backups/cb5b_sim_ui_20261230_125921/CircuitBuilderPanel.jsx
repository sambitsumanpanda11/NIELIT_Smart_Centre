import { useCallback, useEffect, useMemo, useState } from 'react';
import { BREADBOARD_400 } from './breadboardModel';
import { COMPONENT_LIST, getComponentDef } from './componentCatalog';
import {
  clearAllComponents,
  createPlacementState,
  deleteComponent,
  moveComponent,
  placeComponent,
  previewPlacement,
  rotateComponent,
  selectComponent,
} from './placementEngine';
import {
  WIRE_COLORS,
  addWire,
  cancelPendingWire,
  clearAllWires,
  createWireState,
  deleteWire,
  selectWire,
  startPendingWire,
} from './wireEngine';
import { UNO_PINS } from '../ArduinoUnoData';
import { validateCircuit } from './electricalValidator';
import CircuitBuilderScene from './CircuitBuilderScene';
import './CircuitBuilder.css';

const PLACEABLE_COMPONENTS = COMPONENT_LIST.filter((c) => c.category !== 'Wiring');

export default function CircuitBuilderPanel() {
  const [tool, setTool] = useState('select'); // 'select' | 'place' | 'wire' | 'move'
  const [catalogId, setCatalogId] = useState('led_red');
  const [placeRotation, setPlaceRotation] = useState(0);
  const [wireColor, setWireColor] = useState(WIRE_COLORS[0].hex);
  const [hoveredHoleId, setHoveredHoleId] = useState(null);
  const [showUnoLabels, setShowUnoLabels] = useState(false);
  const [status, setStatus] = useState({ tone: 'neutral', text: 'Select a tool: place components on the breadboard or wire Arduino Uno pins to breadboard holes.' });

  const [placementState, setPlacementState] = useState(() => createPlacementState());
  const [wireState, setWireState] = useState(() => createWireState());
  const [validationResult, setValidationResult] = useState(null);
  const [validatedSnapshot, setValidatedSnapshot] = useState(null);

  const circuitSnapshot = useMemo(
    () => `${placementState.instances.length}:${wireState.wires.length}:${placementState.instances.map((i) => `${i.instanceId}@${i.anchorHoleId}:${i.rotationDeg}`).join(',')}|${wireState.wires.map((w) => `${w.from.id}-${w.to.id}`).join(',')}`,
    [placementState.instances, wireState.wires],
  );
  const isValidationStale = validationResult !== null && validatedSnapshot !== circuitSnapshot;

  const handleValidateCircuit = useCallback(() => {
    const result = validateCircuit({
      breadboard: BREADBOARD_400,
      placementState,
      wireState,
      unoPins: UNO_PINS,
    });
    setValidationResult(result);
    setValidatedSnapshot(circuitSnapshot);
    setStatus({
      tone: result.errors.length > 0 ? 'error' : 'info',
      text: result.isValid
        ? `Validation passed: ${result.warnings.length} warning(s), ${result.info.length} info note(s).`
        : `Validation found ${result.errors.length} error(s) and ${result.warnings.length} warning(s).`,
    });
  }, [placementState, wireState, circuitSnapshot]);

  const wireContext = useMemo(
    () => ({
      unoPins: UNO_PINS,
      breadboard: BREADBOARD_400,
      placementState,
    }),
    [placementState],
  );

  // Keyboard shortcuts: R = Rotate 90°, Esc = Cancel pending wire / switch to select
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        setWireState((prev) => cancelPendingWire(prev));
        setTool('select');
        setStatus({ tone: 'neutral', text: 'Cancelled active operation.' });
      } else if (k === 'r') {
        if (tool === 'place') {
          setPlaceRotation((deg) => (deg + 90) % 360);
        } else if (placementState.selectedInstanceId) {
          const res = rotateComponent(placementState, BREADBOARD_400, placementState.selectedInstanceId, 90);
          if (res.error) {
            setStatus({ tone: 'error', text: res.error });
          } else {
            setPlacementState(res.state);
            setStatus({ tone: 'info', text: `Rotated ${res.instance.instanceId} to ${res.instance.rotationDeg}°.` });
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tool, placementState]);

  const placementPreview = useMemo(() => {
    if (tool !== 'place' || !hoveredHoleId) return null;
    const p = previewPlacement(placementState, BREADBOARD_400, catalogId, hoveredHoleId, placeRotation);
    return p.terminalHoles
      ? { componentTypeId: catalogId, rotationDeg: placeRotation, terminalHoles: p.terminalHoles, valid: p.valid }
      : null;
  }, [tool, hoveredHoleId, placementState, catalogId, placeRotation]);

  const wirePreview = useMemo(() => {
    if (tool !== 'wire' || !wireState.pendingEndpoint || !hoveredHoleId) return null;
    return {
      from: wireState.pendingEndpoint,
      to: { type: 'breadboard_hole', id: hoveredHoleId },
      color: wireColor,
    };
  }, [tool, wireState.pendingEndpoint, hoveredHoleId, wireColor]);

  const handleEndpointForWire = useCallback(
    (endpoint, label) => {
      if (!wireState.pendingEndpoint) {
        const res = startPendingWire(wireState, endpoint, wireContext);
        if (res.error) {
          setStatus({ tone: 'error', text: res.error });
          return;
        }
        setWireState(res.state);
        setStatus({ tone: 'info', text: `Wire start: ${label}. Click destination Arduino pin or breadboard hole (Esc to cancel).` });
      } else {
        const res = addWire(wireState, wireState.pendingEndpoint, endpoint, wireColor, wireContext);
        if (res.error) {
          setStatus({ tone: 'error', text: res.error });
          return;
        }
        setWireState(res.state);
        setStatus({ tone: 'info', text: `Connected ${res.wire.id} (${label}).` });
      }
    },
    [wireState, wireContext, wireColor],
  );

  const handleSelectUnoPin = useCallback(
    (pinId) => {
      if (!pinId) return;
      const pinObj = UNO_PINS.find((p) => p.id === pinId);
      const label = pinObj ? `Uno ${pinObj.pin}` : pinId;
      if (tool === 'wire') {
        handleEndpointForWire({ type: 'uno_pin', id: pinId }, label);
      } else {
        setTool('wire');
        const res = startPendingWire(wireState, { type: 'uno_pin', id: pinId }, wireContext);
        if (!res.error) {
          setWireState(res.state);
          setStatus({ tone: 'info', text: `Wire start: ${label}. Click a breadboard hole to connect (Esc to cancel).` });
        }
      }
    },
    [tool, wireState, wireContext, handleEndpointForWire],
  );

  const handleSelectHole = useCallback(
    (hole) => {
      if (!hole) return;
      if (tool === 'place') {
        const res = placeComponent(placementState, BREADBOARD_400, catalogId, hole.id, placeRotation);
        if (res.error) {
          setStatus({ tone: 'error', text: res.error });
          return;
        }
        setPlacementState(res.state);
        setStatus({ tone: 'info', text: `Placed ${getComponentDef(catalogId)?.name || catalogId} at ${hole.id}.` });
        return;
      }

      if (tool === 'move' && placementState.selectedInstanceId) {
        const res = moveComponent(placementState, BREADBOARD_400, placementState.selectedInstanceId, hole.id);
        if (res.error) {
          setStatus({ tone: 'error', text: res.error });
          return;
        }
        setPlacementState(res.state);
        setTool('select');
        setStatus({ tone: 'info', text: `Moved ${res.instance.instanceId} to ${hole.id}.` });
        return;
      }

      if (tool === 'wire') {
        handleEndpointForWire({ type: 'breadboard_hole', id: hole.id }, `Hole ${hole.id}`);
      } else {
        setStatus({ tone: 'neutral', text: `Selected hole ${hole.id} (${hole.internalNetId}). Switch to Place or Wire tool to act.` });
      }
    },
    [tool, placementState, catalogId, placeRotation, handleEndpointForWire],
  );

  const selectedInstance = useMemo(
    () => placementState.instances.find((i) => i.instanceId === placementState.selectedInstanceId) || null,
    [placementState],
  );
  const selectedWire = useMemo(
    () => wireState.wires.find((w) => w.id === wireState.selectedWireId) || null,
    [wireState],
  );

  return (
    <div className="cb-root">
      {/* Toolbar */}
      <div className="cb-toolbar">
        <div className="cb-toolbar-group">
          {[
            { id: 'select', label: 'Select' },
            { id: 'place', label: 'Place Part' },
            { id: 'wire', label: 'Add Wire' },
            { id: 'move', label: 'Move Selected' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              className={`rlab-btn-tool ${tool === t.id ? 'active' : ''}`}
              onClick={() => {
                setTool(t.id);
                if (t.id !== 'wire') setWireState((prev) => cancelPendingWire(prev));
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="cb-toolbar-group">
          <button
            type="button"
            className="rlab-btn-tool"
            onClick={() => {
              if (tool === 'place') {
                setPlaceRotation((d) => (d + 90) % 360);
              } else if (selectedInstance) {
                const res = rotateComponent(placementState, BREADBOARD_400, selectedInstance.instanceId, 90);
                if (res.error) setStatus({ tone: 'error', text: res.error });
                else {
                  setPlacementState(res.state);
                  setStatus({ tone: 'info', text: `Rotated ${res.instance.instanceId} to ${res.instance.rotationDeg}°.` });
                }
              }
            }}
          >
            Rotate 90° (R)
          </button>
          {wireState.pendingEndpoint && (
            <button
              type="button"
              className="rlab-btn-tool"
              onClick={() => {
                setWireState((prev) => cancelPendingWire(prev));
                setStatus({ tone: 'neutral', text: 'Wire cancelled.' });
              }}
            >
              Cancel Wire
            </button>
          )}
          <button
            type="button"
            className={`rlab-btn-tool ${showUnoLabels ? 'active' : ''}`}
            onClick={() => setShowUnoLabels((v) => !v)}
          >
            {showUnoLabels ? 'Hide Uno Labels' : 'Show Uno Labels'}
          </button>
          <button
            type="button"
            className="rlab-btn-tool active"
            onClick={handleValidateCircuit}
          >
            Validate Circuit
          </button>
          <button
            type="button"
            className="rlab-btn-tool"
            onClick={() => {
              if (placementState.instances.length === 0 && wireState.wires.length === 0) return;
              if (window.confirm('Clear all placed components and jumper wires?')) {
                setPlacementState((prev) => clearAllComponents(prev));
                setWireState((prev) => clearAllWires(prev));
                setValidationResult(null);
                setValidatedSnapshot(null);
                setStatus({ tone: 'neutral', text: 'Cleared all components and wires.' });
              }
            }}
          >
            Clear All
          </button>
        </div>
      </div>

      {/* Live status feedback */}
      <div className={`cb-status-bar ${status.tone}`}>
        <span>{status.text}</span>
        <span>
          Parts: <strong>{placementState.instances.length}</strong> · Wires: <strong>{wireState.wires.length}</strong>
        </span>
      </div>

      {/* 3-column workspace */}
      <div className="cb-layout">
        {/* Left: Component Catalog + Wire Colors */}
        <div className="cb-side-panel">
          <h4 className="cb-side-title">Component Library</h4>
          {PLACEABLE_COMPONENTS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`cb-part-btn ${tool === 'place' && catalogId === c.id ? 'active' : ''}`}
              onClick={() => {
                setCatalogId(c.id);
                setTool('place');
                setStatus({ tone: 'info', text: `Click any terminal hole (a–j) on the breadboard to place ${c.name}. Press R to rotate.` });
              }}
            >
              <span>{c.name}</span>
            </button>
          ))}

          <h4 className="cb-side-title" style={{ marginTop: 8 }}>Wire Color</h4>
          <div className="cb-color-row">
            {WIRE_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={`Select ${c.label} wire`}
                className={`cb-color-swatch ${wireColor === c.hex ? 'active' : ''}`}
                style={{ background: c.hex }}
                onClick={() => {
                  setWireColor(c.hex);
                  setTool('wire');
                }}
              />
            ))}
          </div>
        </div>

        {/* Center: 3D Scene */}
        <div className="cb-canvas-wrap">
          <CircuitBuilderScene
            breadboard={BREADBOARD_400}
            placementState={placementState}
            wireState={wireState}
            placementPreview={placementPreview}
            wirePreview={wirePreview}
            selectedUnoPinId={wireState.pendingEndpoint?.type === 'uno_pin' ? wireState.pendingEndpoint.id : null}
            selectedHoleId={wireState.pendingEndpoint?.type === 'breadboard_hole' ? wireState.pendingEndpoint.id : hoveredHoleId}
            onSelectUnoPin={handleSelectUnoPin}
            onSelectHole={handleSelectHole}
            onHoverHole={(h) => setHoveredHoleId(h ? h.id : null)}
            onSelectComponentInstance={(id) => {
              setPlacementState((prev) => selectComponent(prev, id));
              setWireState((prev) => selectWire(prev, null));
              setStatus({ tone: 'neutral', text: `Selected component ${id}.` });
            }}
            onSelectWire={(id) => {
              setWireState((prev) => selectWire(prev, id));
              setPlacementState((prev) => selectComponent(prev, null));
              setStatus({ tone: 'neutral', text: `Selected wire ${id}.` });
            }}
            onBackgroundClick={() => {
              setPlacementState((prev) => selectComponent(prev, null));
              setWireState((prev) => selectWire(prev, null));
            }}
            showUnoLabels={showUnoLabels}
          />
        </div>

        {/* Right: Selection & Lists */}
        <div className="cb-side-panel">
          <h4 className="cb-side-title">Inspector</h4>
          {selectedInstance && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
              <strong>{getComponentDef(selectedInstance.componentTypeId)?.name}</strong>
              <span className="rlab-muted-sm">ID: {selectedInstance.instanceId} · Rot: {selectedInstance.rotationDeg}°</span>
              <span className="rlab-muted-sm">
                Holes: {Object.entries(selectedInstance.terminalHoles).map(([k, v]) => `${k}=${v}`).join(', ')}
              </span>
              <div className="rlab-btn-row">
                <button type="button" className="rlab-btn-ghost" onClick={() => setTool('move')}>Move</button>
                <button
                  type="button"
                  className="rlab-btn-ghost"
                  onClick={() => {
                    setPlacementState((prev) => deleteComponent(prev, selectedInstance.instanceId));
                    setStatus({ tone: 'neutral', text: `Deleted ${selectedInstance.instanceId}.` });
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          )}

          {selectedWire && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
              <strong>Jumper Wire ({selectedWire.id})</strong>
              <span className="rlab-muted-sm">{selectedWire.from.id} → {selectedWire.to.id}</span>
              <button
                type="button"
                className="rlab-btn-ghost"
                onClick={() => {
                  setWireState((prev) => deleteWire(prev, selectedWire.id));
                  setStatus({ tone: 'neutral', text: `Deleted ${selectedWire.id}.` });
                }}
              >
                Delete Wire
              </button>
            </div>
          )}

          {!selectedInstance && !selectedWire && (
            <span className="rlab-muted-sm">Click any placed component or wire to inspect, move, rotate, or delete it.</span>
          )}

          <h4 className="cb-side-title" style={{ marginTop: 8 }}>Placed Parts ({placementState.instances.length})</h4>
          <div className="cb-list">
            {placementState.instances.map((inst) => (
              <div
                key={inst.instanceId}
                className={`cb-list-item ${inst.instanceId === placementState.selectedInstanceId ? 'active' : ''}`}
                onClick={() => {
                  setPlacementState((prev) => selectComponent(prev, inst.instanceId));
                  setWireState((prev) => selectWire(prev, null));
                }}
              >
                <span>{inst.instanceId} · {getComponentDef(inst.componentTypeId)?.name?.split(' ')[0]}</span>
                <span>{inst.anchorHoleId}</span>
              </div>
            ))}
          </div>

          <h4 className="cb-side-title" style={{ marginTop: 8 }}>Wires ({wireState.wires.length})</h4>
          <div className="cb-list">
            {wireState.wires.map((w) => (
              <div
                key={w.id}
                className={`cb-list-item ${w.id === wireState.selectedWireId ? 'active' : ''}`}
                onClick={() => {
                  setWireState((prev) => selectWire(prev, w.id));
                  setPlacementState((prev) => selectComponent(prev, null));
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center' }}>
                  <span className="cb-wire-dot" style={{ background: w.color }} />
                  {w.from.id} → {w.to.id}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Electrical Validation Panel (CB-4) */}
      {validationResult && (
        <div className={`cb-val-panel ${validationResult.isValid ? 'ok' : 'err'}`}>
          <div className="cb-val-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong>
                {validationResult.isValid ? 'Circuit Validation: No Errors' : 'Circuit Validation: Issues Found'}
              </strong>
              <span className="cb-val-badge err">{validationResult.errors.length} Errors</span>
              <span className="cb-val-badge warn">{validationResult.warnings.length} Warnings</span>
              <span className="cb-val-badge info">{validationResult.info.length} Info</span>
              {isValidationStale && (
                <span className="cb-val-stale">Circuit changed — re-run Validate Circuit</span>
              )}
            </div>
            <span className="rlab-muted-sm">
              Checked {validationResult.checkedComponents} part(s) · {validationResult.checkedNets} net(s)
            </span>
          </div>
          {(validationResult.errors.length > 0 || validationResult.warnings.length > 0 || validationResult.info.length > 0) && (
            <div className="cb-val-list">
              {[...validationResult.errors, ...validationResult.warnings, ...validationResult.info].map((issue) => {
                const targetComponentId = issue.componentIds?.[0] || null;
                const targetWireId = !targetComponentId
                  ? (wireState.wires.find((w) =>
                      issue.terminalIds?.some((t) => t === w.id || t.startsWith(`${w.id}:`)),
                    )?.id || null)
                  : null;
                const isActionable = Boolean(targetComponentId || targetWireId);

                const body = (
                  <>
                    <div className="cb-val-item-head">
                      <span>{issue.title}</span>
                      <code>{issue.code}</code>
                    </div>
                    <div className="cb-val-item-desc">{issue.explanation}</div>
                    {issue.suggestion && (
                      <div className="cb-val-item-fix">Fix: {issue.suggestion}</div>
                    )}
                  </>
                );

                return isActionable ? (
                  <button
                    key={issue.id}
                    type="button"
                    className={`cb-val-item ${issue.severity}`}
                    onClick={() => {
                      if (targetComponentId) {
                        setPlacementState((prev) => selectComponent(prev, targetComponentId));
                        setWireState((prev) => selectWire(prev, null));
                      } else if (targetWireId) {
                        setWireState((prev) => selectWire(prev, targetWireId));
                        setPlacementState((prev) => selectComponent(prev, null));
                      }
                    }}
                  >
                    {body}
                  </button>
                ) : (
                  <div
                    key={issue.id}
                    className={`cb-val-item static ${issue.severity}`}
                  >
                    {body}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="cb-note">
        CB-4 connectivity & basic electrical rule validation only — transient/waveform circuit simulation (CB-5) is not yet enabled.
      </div>
    </div>
  );
}
