import { UNO_COMPONENTS } from './ArduinoUnoData';

export default function ComponentInspector({ component, onSelectComponent, onFocusComponent }) {
  if (!component) {
    return (
      <div className="rlab-panel-card">
        <div className="rlab-panel-header">
          <h4>Component Inspector</h4>
          <span className="rlab-badge">{UNO_COMPONENTS.length} parts</span>
        </div>
        <p className="rlab-muted">
          Click any component on the 3D Arduino Uno R3 board or select one below to view its designator, description, pin configuration, applications, and verified datasheet reference.
        </p>
        <div className="rlab-part-list">
          {UNO_COMPONENTS.map((part) => (
            <button
              key={part.id}
              type="button"
              className="rlab-part-item"
              onClick={() => onSelectComponent(part.id)}
            >
              <span className="rlab-part-desig">{part.designator}</span>
              <span className="rlab-part-name">{part.name}</span>
              <span className="rlab-part-cat">{part.category}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="rlab-panel-card">
      <div className="rlab-panel-header">
        <div>
          <div className="rlab-eyebrow-sm">
            {component.designator} · {component.category}
          </div>
          <h4>{component.name}</h4>
        </div>
        <div className="rlab-btn-row">
          {onFocusComponent && (
            <button
              type="button"
              className="rlab-btn-ghost"
              onClick={() => onFocusComponent(component)}
            >
              Focus
            </button>
          )}
          <button
            type="button"
            className="rlab-btn-ghost"
            onClick={() => onSelectComponent(null)}
          >
            All parts
          </button>
        </div>
      </div>

      {/* Accuracy distinction */}
      <div className="rlab-accuracy-row">
        <span className="rlab-acc-badge rlab-acc-verified">Verified specs</span>
        <span className="rlab-acc-badge rlab-acc-modelled">Modelled 3D</span>
      </div>

      <p className="rlab-body-text">{component.description}</p>

      <div className="rlab-spec-table">
        {Object.entries(component.specs).map(([key, value]) => (
          <div key={key} className="rlab-spec-row">
            <span className="rlab-spec-key">{key}</span>
            <span className="rlab-spec-val">{value}</span>
          </div>
        ))}
      </div>

      {component.pinConfig && (
        <div className="rlab-meta-section">
          <div className="rlab-meta-label">Pin Configuration</div>
          <p className="rlab-meta-text">{component.pinConfig}</p>
        </div>
      )}

      {Array.isArray(component.applications) && component.applications.length > 0 && (
        <div className="rlab-meta-section">
          <div className="rlab-meta-label">Practical Applications</div>
          <ul className="rlab-app-list">
            {component.applications.map((app) => (
              <li key={app}>{app}</li>
            ))}
          </ul>
        </div>
      )}

      {component.datasheetUrl && (
        <a
          href={component.datasheetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="rlab-datasheet-link"
        >
          Open Official Datasheet / Documentation ↗
        </a>
      )}
    </div>
  );
}
