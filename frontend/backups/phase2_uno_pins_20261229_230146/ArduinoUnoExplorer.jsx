import { useCallback, useMemo, useState } from 'react';
import ArduinoUnoScene from './ArduinoUnoScene';
import ComponentInspector from './ComponentInspector';
import PinInspector from './PinInspector';
import {
  ACCURACY_BADGES,
  UNO_CAMERA_PRESETS,
  UNO_COMPONENTS,
  UNO_SPECS,
} from './ArduinoUnoData';

export default function ArduinoUnoExplorer() {
  const [selectedComponentId, setSelectedComponentId] = useState('atmega328p');
  const [showLabels, setShowLabels] = useState(false);
  const [presetKey, setPresetKey] = useState('iso');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [focusTarget, setFocusTarget] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  const selectedComponent = useMemo(
    () => UNO_COMPONENTS.find((c) => c.id === selectedComponentId) || null,
    [selectedComponentId],
  );

  const applyPreset = useCallback((key) => {
    setPresetKey(key);
    setPresetTrigger((n) => n + 1);
  }, []);

  const focusComponent = useCallback((comp) => {
    if (!comp?.position) return;
    setFocusTarget(comp.position);
    setFocusTrigger((n) => n + 1);
  }, []);

  const handleSelectComponent = useCallback((id) => {
    setSelectedComponentId(id);
    if (!id) return;
    const comp = UNO_COMPONENTS.find((c) => c.id === id);
    if (comp?.position) {
      setFocusTarget(comp.position);
      setFocusTrigger((n) => n + 1);
    }
  }, []);

  return (
    <div className="rlab-explorer">
      {/* Toolbar */}
      <div className="rlab-toolbar">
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
        </div>

        <div className="rlab-toolbar-group">
          <button
            type="button"
            className={`rlab-btn-tool ${showLabels ? 'active' : ''}`}
            onClick={() => setShowLabels((prev) => !prev)}
          >
            {showLabels ? 'Hide 3D Labels' : 'Show 3D Labels'}
          </button>
        </div>
      </div>

      {/* Main 3D Stage + Inspector */}
      <div className="rlab-main-grid">
        <div className="rlab-canvas-card">
          <div className="rlab-canvas-wrap">
            <ArduinoUnoScene
              selectedComponentId={selectedComponentId}
              onSelectComponent={handleSelectComponent}
              showLabels={showLabels}
              presetKey={presetKey}
              presetTrigger={presetTrigger}
              focusTarget={focusTarget}
              focusTrigger={focusTrigger}
            />
          </div>
          <div className="rlab-canvas-hint">
            Drag to rotate 360° · Scroll to zoom · Right-drag to pan · Click any PCB part or inspector item to focus
          </div>
        </div>

        <div className="rlab-side-col">
          <ComponentInspector
            component={selectedComponent}
            onSelectComponent={handleSelectComponent}
            onFocusComponent={focusComponent}
          />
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

      {/* Interactive Pinout Table */}
      <PinInspector
        selectedComponentId={selectedComponentId}
        onSelectHeader={handleSelectComponent}
      />
    </div>
  );
}
