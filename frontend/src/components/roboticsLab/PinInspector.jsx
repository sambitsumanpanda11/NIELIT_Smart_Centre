import { useMemo, useState } from 'react';
import { UNO_PINS, UNO_PIN_FILTERS } from './ArduinoUnoData';

export default function PinInspector({ selectedPinId, onSelectPin, onClearSelection }) {
  const [activeFilter, setActiveFilter] = useState('All');
  const [query, setQuery] = useState('');

  const selectedPin = useMemo(
    () => UNO_PINS.find((p) => p.id === selectedPinId) || null,
    [selectedPinId],
  );

  const filteredPins = useMemo(() => {
    const q = query.trim().toLowerCase();
    return UNO_PINS.filter((p) => {
      const matchesCat = activeFilter === 'All' || p.categories.includes(activeFilter);
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        p.pin.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.header.toLowerCase().includes(q) ||
        (p.comm || []).some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [activeFilter, query]);

  return (
    <div className="rlab-panel-card">
      <div className="rlab-panel-header">
        <div>
          <h4>Pinout Inspector</h4>
          <span className="rlab-muted-sm">
            Click any physical pin on the 3D board or a row below to inspect & focus camera
          </span>
        </div>
        <div className="rlab-btn-row">
          {selectedPin && (
            <button type="button" className="rlab-btn-ghost" onClick={onClearSelection}>
              Clear selection
            </button>
          )}
          <span className="rlab-badge">{filteredPins.length} pins</span>
        </div>
      </div>

      {/* Selected Pin Technical Information Card */}
      {selectedPin && (
        <div className="rlab-selected-pin-card" role="region" aria-label={`Selected pin ${selectedPin.pin}`}>
          <div className="rlab-selected-pin-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="rlab-pin-chip rlab-pin-chip-lg">{selectedPin.pin}</span>
              <div>
                <div className="rlab-selected-pin-title">{selectedPin.name}</div>
                <div className="rlab-muted-sm">
                  {selectedPin.number} · {selectedPin.header} (Position {selectedPin.headerIndex + 1})
                </div>
              </div>
            </div>
            <div className="rlab-accuracy-row">
              <span className="rlab-acc-badge rlab-acc-verified">{selectedPin.accuracy || 'Verified'} specs</span>
              <span className="rlab-acc-badge rlab-acc-modelled">Modelled 3D pos</span>
            </div>
          </div>

          <p className="rlab-body-text">{selectedPin.description}</p>

          <div className="rlab-pin-detail-grid">
            <div className="rlab-spec-box">
              <span className="rlab-spec-box-label">Voltage</span>
              <span className="rlab-spec-box-val">{selectedPin.voltage}</span>
            </div>
            <div className="rlab-spec-box">
              <span className="rlab-spec-box-label">I/O Capability</span>
              <span className="rlab-spec-box-val">{selectedPin.ioCapability}</span>
            </div>
            <div className="rlab-spec-box">
              <span className="rlab-spec-box-label">PWM Support</span>
              <span className="rlab-spec-box-val">
                {selectedPin.pwm
                  ? `Yes (${selectedPin.pwm.resolutionBits}-bit, ~${selectedPin.pwm.frequencyHz} Hz, ${selectedPin.pwm.timer})`
                  : 'No'}
              </span>
            </div>
            <div className="rlab-spec-box">
              <span className="rlab-spec-box-label">Communication</span>
              <span className="rlab-spec-box-val">
                {selectedPin.comm && selectedPin.comm.length > 0 ? selectedPin.comm.join(', ') : 'None'}
              </span>
            </div>
          </div>

          {selectedPin.alternateFunctions?.length > 0 && (
            <div className="rlab-meta-section">
              <div className="rlab-meta-label">Alternate Functions</div>
              <div className="rlab-muted-sm">{selectedPin.alternateFunctions.join(' · ')}</div>
            </div>
          )}

          {selectedPin.applications?.length > 0 && (
            <div className="rlab-meta-section">
              <div className="rlab-meta-label">Practical Applications</div>
              <ul className="rlab-app-list">
                {selectedPin.applications.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          {selectedPin.warnings?.length > 0 && (
            <div className="rlab-pin-warning">
              <strong>Electrical Warning:</strong> {selectedPin.warnings.join(' ')}
            </div>
          )}
        </div>
      )}

      <div className="rlab-pin-controls">
        <div className="rlab-filter-pills" role="group" aria-label="Pin category filter">
          {UNO_PIN_FILTERS.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`rlab-pill ${activeFilter === cat ? 'active' : ''}`}
              onClick={() => setActiveFilter(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
        <input
          type="text"
          className="rlab-search-input"
          placeholder="Search pin (e.g. SDA, PWM, A4, TX)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="rlab-pin-table-wrap">
        <table className="rlab-pin-table">
          <thead>
            <tr>
              <th>Pin</th>
              <th>Name</th>
              <th>Header</th>
              <th>Type</th>
              <th>Electrical</th>
              <th>Function</th>
            </tr>
          </thead>
          <tbody>
            {filteredPins.map((p) => {
              const isSelected = selectedPinId === p.id;
              return (
                <tr
                  key={p.id}
                  className={isSelected ? 'highlighted' : ''}
                  onClick={() => onSelectPin(p.id)}
                  title="Click to select and focus this pin on the 3D board"
                >
                  <td>
                    <span className="rlab-pin-chip">{p.pin}</span>
                  </td>
                  <td className="rlab-pin-name">{p.name}</td>
                  <td className="rlab-muted-cell">{p.header}</td>
                  <td>
                    <div className="rlab-cat-tags">
                      {p.categories.map((c) => (
                        <span key={c} className={`rlab-cat-tag rlab-cat-${c.toLowerCase()}`}>
                          {c}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="rlab-muted-cell">{p.electrical}</td>
                  <td className="rlab-pin-desc">{p.description}</td>
                </tr>
              );
            })}
            {filteredPins.length === 0 && (
              <tr>
                <td colSpan={6} className="rlab-empty-row">
                  No pins match your current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
