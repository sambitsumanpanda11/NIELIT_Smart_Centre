import { UNO_COMPONENTS } from './ArduinoUnoData';

export default function ComponentInspector({ component, onSelectComponent }) {
  if (!component) {
    return (
      <div className="rlab-panel-card">
        <div className="rlab-panel-header">
          <h4>Component Inspector</h4>
          <span className="rlab-badge">{UNO_COMPONENTS.length} parts</span>
        </div>
        <p className="rlab-muted">
          Click any component on the 3D Arduino Uno R3 board or select one below to view its designator, description, and verified specifications.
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
        <button
          type="button"
          className="rlab-btn-ghost"
          onClick={() => onSelectComponent(null)}
        >
          All parts
        </button>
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
    </div>
  );
}
