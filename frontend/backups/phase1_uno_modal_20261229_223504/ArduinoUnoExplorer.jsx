import { useMemo, useState } from 'react';
import ArduinoUnoScene from './ArduinoUnoScene';
import ComponentInspector from './ComponentInspector';
import PinInspector from './PinInspector';
import {
  UNO_CAMERA_PRESETS,
  UNO_COMPONENTS,
  UNO_SPECS,
} from './ArduinoUnoData';

export default function ArduinoUnoExplorer() {
  const [selectedComponentId, setSelectedComponentId] = useState('atmega328p');
  const [showLabels, setShowLabels] = useState(false);
  const [presetKey, setPresetKey] = useState('iso');
  const [presetTrigger, setPresetTrigger] = useState(0);

  const selectedComponent = useMemo(
    () => UNO_COMPONENTS.find((c) => c.id === selectedComponentId) || null,
    [selectedComponentId],
  );

  const applyPreset = (key) => {
    setPresetKey(key);
    setPresetTrigger((n) => n + 1);
  };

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
              onSelectComponent={setSelectedComponentId}
              showLabels={showLabels}
              presetKey={presetKey}
              presetTrigger={presetTrigger}
            />
          </div>
          <div className="rlab-canvas-hint">
            Drag to rotate 360° · Scroll to zoom · Right-drag to pan · Click any PCB part to inspect
          </div>
        </div>

        <div className="rlab-side-col">
          <ComponentInspector
            component={selectedComponent}
            onSelectComponent={setSelectedComponentId}
          />
        </div>
      </div>

      {/* Board Specs Summary */}
      <div className="rlab-panel-card">
        <div className="rlab-panel-header">
          <div>
            <h4>Arduino Uno Rev3 — Verified Technical Specifications</h4>
            <span className="rlab-muted-sm">
              Reference: Official Arduino Uno Rev3 Datasheet (docs.arduino.cc/hardware/uno-rev3)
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
        onSelectHeader={(headerId) => setSelectedComponentId(headerId)}
      />
    </div>
  );
}
