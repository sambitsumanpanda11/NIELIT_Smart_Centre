import { useMemo, useState } from 'react';
import { UNO_PINS, UNO_PIN_FILTERS } from './ArduinoUnoData';

export default function PinInspector({ selectedComponentId, onSelectHeader }) {
  const [activeFilter, setActiveFilter] = useState('All');
  const [query, setQuery] = useState('');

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
        p.header.toLowerCase().includes(q)
      );
    });
  }, [activeFilter, query]);

  return (
    <div className="rlab-panel-card">
      <div className="rlab-panel-header">
        <div>
          <h4>Pinout Inspector</h4>
          <span className="rlab-muted-sm">Filter by bus or function · click a row to highlight its header in 3D</span>
        </div>
        <span className="rlab-badge">{filteredPins.length} pins</span>
      </div>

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
              const isHeaderSelected = selectedComponentId === p.headerComponentId;
              return (
                <tr
                  key={`${p.header}-${p.pin}`}
                  className={isHeaderSelected ? 'highlighted' : ''}
                  onClick={() => onSelectHeader(p.headerComponentId)}
                  title="Click to highlight this header on the 3D board"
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
