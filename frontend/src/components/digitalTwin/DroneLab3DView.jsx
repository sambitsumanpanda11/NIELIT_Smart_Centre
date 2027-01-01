import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { apiFetch } from '../../utils/apiClient';
import { CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import DroneLabRealisticScene from './DroneLabRealisticScene';
import './RoomDigitalTwin3D.css';

const BATTERY_STATUS_META = {
  stored: { label: 'Stored', bg: '#dcfce7', fg: '#166534', border: '#86efac', color: '#16a34a' },
  charging: { label: 'Charging', bg: '#dbeafe', fg: '#1e40af', border: '#93c5fd', color: '#2563eb' },
  in_use: { label: 'In Use', bg: '#fef3c7', fg: '#92400e', border: '#fcd34d', color: '#d97706' },
  damaged: { label: 'DAMAGED', bg: '#fee2e2', fg: '#991b1b', border: '#fca5a5', color: '#dc2626' },
};

function DroneFrameProp({ position }) {
  return (
    <group position={position}>
      {/* Stand */}
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.04, 0.06, 0.12, 10]} />
        <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.5} />
      </mesh>
      {/* X-Frame arms */}
      <mesh position={[0, 0.13, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <boxGeometry args={[0.42, 0.018, 0.032]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.13, 0]} rotation={[0, -Math.PI / 4, 0]} castShadow>
        <boxGeometry args={[0.42, 0.018, 0.032]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} />
      </mesh>
      {/* Flight controller deck */}
      <mesh position={[0, 0.145, 0]}>
        <boxGeometry args={[0.1, 0.025, 0.1]} />
        <meshStandardMaterial color="#0284c7" roughness={0.4} />
      </mesh>
      {/* 4 BLDC motors & prop hubs */}
      {[
        [-0.14, 0.14, -0.14],
        [0.14, 0.14, -0.14],
        [-0.14, 0.14, 0.14],
        [0.14, 0.14, 0.14],
      ].map((p, idx) => (
        <group key={idx} position={p}>
          <mesh position={[0, 0.018, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.036, 12]} />
            <meshStandardMaterial color="#dc2626" metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[0.16, 0.005, 0.018]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function TeamBench3D({ bench, occupiedSeats = 0, occupancyUnavailable = false, isSelected, onClick }) {
  const rotY = ((bench.rotation_deg || 0) * Math.PI) / 180;
  const isInstructor = bench.bench_role === 'INSTRUCTOR';
  const benchW = isInstructor ? 1.8 : 2.1;
  const benchD = isInstructor ? 0.9 : 1.0;

  return (
    <group
      position={[bench.pos_x, 0, bench.pos_z]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onClick(bench);
      }}
    >
      {/* Benchtop */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[benchW, 0.05, benchD]} />
        <meshStandardMaterial color={isSelected ? '#93c5fd' : isInstructor ? '#c8a274' : '#d6ad78'} roughness={0.65} />
      </mesh>
      {/* 4 steel legs */}
      {[
        [-benchW / 2 + 0.08, 0.39, -benchD / 2 + 0.08],
        [benchW / 2 - 0.08, 0.39, -benchD / 2 + 0.08],
        [-benchW / 2 + 0.08, 0.39, benchD / 2 - 0.08],
        [benchW / 2 - 0.08, 0.39, benchD / 2 - 0.08],
      ].map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.055, 0.78, 0.055]} />
          <meshStandardMaterial color="#1f2937" metalness={0.55} roughness={0.45} />
        </mesh>
      ))}

      {/* ESD mat */}
      {bench.has_esd_mat && (
        <mesh position={[-0.25, 0.809, 0.08]} receiveShadow>
          <boxGeometry args={[0.92, 0.008, 0.56]} />
          <meshStandardMaterial color="#0d9488" roughness={0.85} />
        </mesh>
      )}

      {/* Quadcopter frame on stand */}
      {bench.has_drone_stand && <DroneFrameProp position={[-0.25, 0.812, 0.06]} />}

      {/* Soldering station */}
      {bench.has_soldering_station && (
        <group position={[0.45, 0.81, -0.2]}>
          <mesh position={[0, 0.055, 0]} castShadow>
            <boxGeometry args={[0.16, 0.11, 0.14]} />
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </mesh>
          <mesh position={[0.08, 0.06, 0.08]} rotation={[0.5, 0, 0]}>
            <cylinderGeometry args={[0.01, 0.01, 0.16, 8]} />
            <meshStandardMaterial color="#f97316" />
          </mesh>
        </group>
      )}

      {/* Multimeter (yellow) */}
      {bench.has_multimeter && (
        <mesh position={[0.38, 0.822, 0.18]} castShadow>
          <boxGeometry args={[0.09, 0.032, 0.15]} />
          <meshStandardMaterial color="#eab308" roughness={0.45} />
        </mesh>
      )}

      {/* Tool kit box (red) */}
      {bench.has_toolkit && (
        <mesh position={[0.72, 0.845, 0.12]} castShadow>
          <boxGeometry args={[0.26, 0.08, 0.18]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.5} />
        </mesh>
      )}

      {/* PC monitor (shown dimmed if Not recorded in DB) */}
      <group position={[-0.75, 0.805, -0.24]}>
        <mesh position={[0, 0.16, 0]} castShadow>
          <boxGeometry args={[0.38, 0.24, 0.03]} />
          <meshStandardMaterial color={bench.pc ? '#0f172a' : '#94a3b8'} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.16, 0.018]}>
          <planeGeometry args={[0.33, 0.19]} />
          <meshStandardMaterial
            color={bench.pc ? '#22c55e' : '#cbd5e1'}
            emissive={bench.pc ? '#16a34a' : '#64748b'}
            emissiveIntensity={bench.pc ? 0.35 : 0.1}
          />
        </mesh>
      </group>

      {/* Safety indicator strip along front edge */}
      <mesh position={[0, 0.81, benchD / 2 - 0.03]}>
        <boxGeometry args={[benchW - 0.1, 0.012, 0.04]} />
        <meshStandardMaterial color={bench.props_removed_verified ? '#16a34a' : '#f59e0b'} />
      </mesh>

      {/* Chairs (5 seats per team bench, 1 for instructor) — colored by live attendance */}
      {Array.from({ length: isInstructor ? 1 : bench.seat_capacity }).map((_, sIdx) => {
        const count = isInstructor ? 1 : bench.seat_capacity;
        const spread = isInstructor ? 0 : benchW - 0.42;
        const lx = count === 1 ? 0 : -spread / 2 + (sIdx * spread) / (count - 1);
        const seatOccupied = !isInstructor && sIdx < occupiedSeats;
        const chairColor = isInstructor
          ? '#1e3a5f'
          : occupancyUnavailable
            ? '#64748b'
            : seatOccupied
              ? '#dc2626'
              : '#16a34a';
        return (
          <group key={sIdx} position={[lx, 0, benchD / 2 + 0.38]}>
            <mesh position={[0, 0.44, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.16, 0.05, 12]} />
              <meshStandardMaterial color={chairColor} roughness={0.65} />
            </mesh>
            <mesh position={[0, 0.22, 0]}>
              <cylinderGeometry args={[0.025, 0.025, 0.42, 8]} />
              <meshStandardMaterial color="#1f2937" metalness={0.5} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function PartsRack3D({ position, isSelected, onClick }) {
  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {/* Frame posts */}
      {[-0.85, 0.85].map((x) =>
        [-0.25, 0.25].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 0.85, z]} castShadow>
            <boxGeometry args={[0.06, 1.7, 0.06]} />
            <meshStandardMaterial color={isSelected ? '#2563eb' : '#334155'} metalness={0.5} roughness={0.5} />
          </mesh>
        ))
      )}
      {/* 4 shelves + storage bins */}
      {[0.25, 0.7, 1.15, 1.6].map((y, idx) => (
        <group key={idx} position={[0, y, 0]}>
          <mesh receiveShadow>
            <boxGeometry args={[1.76, 0.04, 0.56]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
          </mesh>
          {idx < 3 &&
            [-0.55, 0, 0.55].map((bx, bIdx) => (
              <mesh key={bIdx} position={[bx, 0.13, 0]} castShadow>
                <boxGeometry args={[0.42, 0.22, 0.4]} />
                <meshStandardMaterial color={['#0284c7', '#0d9488', '#d97706'][(idx + bIdx) % 3]} roughness={0.6} />
              </mesh>
            ))}
        </group>
      ))}
    </group>
  );
}

function ChargingStation3D({ position, hasDamaged, isSelected, onClick }) {
  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 1.1, 0.6]} />
        <meshStandardMaterial color={isSelected ? '#fca5a5' : hasDamaged ? '#dc2626' : '#f59e0b'} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.13, 0]}>
        <boxGeometry args={[1.24, 0.06, 0.64]} />
        <meshStandardMaterial color="#1f2937" roughness={0.5} />
      </mesh>
      {/* Fireproof LiPo charging bays */}
      {[-0.36, 0, 0.36].map((bx, idx) => (
        <mesh key={idx} position={[bx, 0.72, 0.31]}>
          <boxGeometry args={[0.26, 0.28, 0.03]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function NettedFlightCage3D({ position }) {
  return (
    <group position={position}>
      {/* Corner poles */}
      {[-2.2, 2.2].map((x) =>
        [-2.0, 2.0].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 1.4, z]}>
            <cylinderGeometry args={[0.04, 0.04, 2.8, 8]} />
            <meshStandardMaterial color="#475569" metalness={0.6} />
          </mesh>
        ))
      )}
      {/* Translucent safety net enclosure */}
      <mesh position={[0, 1.4, 0]}>
        <boxGeometry args={[4.4, 2.75, 4.0]} />
        <meshStandardMaterial color="#0284c7" transparent opacity={0.12} wireframe />
      </mesh>
    </group>
  );
}

export default function DroneLab3DView({ roomId, roomName, attendance, onSummaryChange }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activePanel, setActivePanel] = useState('overview'); // 'bench' | 'rack' | 'charger' | 'overview'
  const [selectedBenchId, setSelectedBenchId] = useState(null);
  const [stockInputs, setStockInputs] = useState({});
  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');
  const [newBatCode, setNewBatCode] = useState('');
  const [issueBenchId, setIssueBenchId] = useState('');
  const [issueQty, setIssueQty] = useState(1);
  const [faultSource, setFaultSource] = useState('available');
  const [invSearch, setInvSearch] = useState('');
  const [invCategory, setInvCategory] = useState('ALL');
  const [expandedLipoIds, setExpandedLipoIds] = useState({});
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const triggerRotate = (action) => setRotateSignal({ id: Date.now() + Math.random(), action });
  const controlsRef = useRef();

  const fetchTwin = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await apiFetch(`/drone-lab/${roomId}/twin`);
      if (!res.ok) throw new Error(`Drone Lab API returned ${res.status}`);
      const json = await res.json();
      setData(json);
      setError('');
      if (onSummaryChange && Array.isArray(json?.parts)) {
        const recorded = json.parts.filter((p) => p.stock_recorded).length;
        onSummaryChange({
          partTypes: json.parts.length,
          stockRecorded: recorded,
          source: 'Drone parts inventory',
        });
      }
    } catch (err) {
      setError(err?.message || 'Unable to load Drone Lab data.');
    } finally {
      setLoading(false);
    }
  }, [roomId, onSummaryChange]);

  useEffect(() => {
    setLoading(true);
    fetchTwin();
  }, [fetchTwin]);

  const lipoPart = useMemo(
    () => data?.parts?.find((p) => p.is_lipo_battery) || null,
    [data]
  );

  const damagedBatteries = useMemo(
    () => (lipoPart?.batteries || []).filter((b) => b.status === 'damaged'),
    [lipoPart]
  );

  const selectedBench = useMemo(
    () => data?.benches?.find((b) => b.id === selectedBenchId) || null,
    [data, selectedBenchId]
  );

  const getPartStatusMeta = (part) => {
    if (!part.stock_recorded) {
      return { label: 'Not recorded', bg: '#f1f5f9', fg: '#475569', border: '#cbd5e1' };
    }
    if ((part.faulty_qty || 0) > 0) {
      return { label: 'Has faulty units', bg: '#fef3c7', fg: '#92400e', border: '#fcd34d' };
    }
    if ((part.available_qty ?? 0) === 0) {
      return { label: 'Out of stock', bg: '#fee2e2', fg: '#991b1b', border: '#fca5a5' };
    }
    return { label: 'In stock', bg: '#dcfce7', fg: '#166534', border: '#86efac' };
  };

  const formatPartUpdated = (value) => {
    if (!value) return 'Not recorded';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  const partCategories = useMemo(() => {
    const cats = new Set((data?.parts || []).map((p) => p.category).filter(Boolean));
    return ['ALL', ...Array.from(cats)];
  }, [data]);

  const filteredParts = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return (data?.parts || []).filter((p) => {
      if (invCategory !== 'ALL' && p.category !== invCategory) return false;
      if (!q) return true;
      return `${p.part_code} ${p.name} ${p.category}`.toLowerCase().includes(q);
    });
  }, [data, invSearch, invCategory]);

  const exportInventoryCsv = () => {
    const headers = ['Part code', 'Part name', 'Category', 'Total', 'Available', 'Issued', 'Faulty', 'Status', 'Last updated'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredParts.map((p) => [
      p.part_code,
      p.name,
      p.category,
      p.stock_recorded ? p.total_qty : 'Not recorded',
      p.stock_recorded ? p.available_qty : 'Not recorded',
      p.issued_qty ?? 0,
      p.faulty_qty ?? 0,
      getPartStatusMeta(p).label,
      formatPartUpdated(p.updated_at),
    ]);
    const csv = [headers, ...rows].map((r) => r.map(escape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'drone_lab_parts_inventory.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const postAction = async (path, method, body) => {
    setActionMsg('');
    setActionErr('');
    try {
      const res = await apiFetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionErr(json.detail || `Action failed (${res.status})`);
        return;
      }
      setActionMsg('Updated successfully.');
      await fetchTwin();
    } catch (err) {
      setActionErr(err?.message || 'Network error.');
    }
  };

  if (loading) {
    return (
      <div className="dt3d-empty-state">
        <h4>Loading Drone Lab Twin...</h4>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="dt3d-empty-state">
        <h4>Drone Lab data unavailable</h4>
        <p>{error || 'Could not retrieve Drone Lab benches and inventory.'}</p>
      </div>
    );
  }

  const attendancePresent = attendance?.students_present;
  const hasAttendance = attendancePresent !== null && attendancePresent !== undefined && Number.isFinite(Number(attendancePresent));
  const occupiedLabel = hasAttendance ? `${Number(attendancePresent)} / ${data.capacity}` : 'unavailable';

  return (
    <div className="dt3d-shell">
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
          <button
            type="button"
            className={`dt3d-preset-btn${activePanel === 'rack' ? ' active' : ''}`}
            onClick={() => setActivePanel('rack')}
            style={{ border: '1px solid #cbd5e1', background: activePanel === 'rack' ? '#eff6ff' : '#f8fafc' }}
          >
            Parts Storage Rack
          </button>
          <button
            type="button"
            className={`dt3d-preset-btn${activePanel === 'charger' ? ' active' : ''}`}
            onClick={() => setActivePanel('charger')}
            style={{ border: '1px solid #cbd5e1', background: activePanel === 'charger' ? '#fffbeb' : '#f8fafc' }}
          >
            LiPo Charging Station
          </button>
          {damagedBatteries.length > 0 && (
            <span
              className="dt3d-status-chip"
              style={{ background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
            >
              Warning: {damagedBatteries.length} Damaged Battery (Blocked)
            </span>
          )}
        </div>

        <div className="dt3d-toolbar-right">
          <div className="dt3d-legend">
            <span className="dt3d-legend-item">
              Occupied: <strong>{occupiedLabel}</strong>
              {hasAttendance && Number(attendancePresent) > 0 && (
                <span style={{ color: '#92400e', marginLeft: 4 }}>(Approximate)</span>
              )}
            </span>
            <span className="dt3d-legend-item">
              Benches: {data.benches.filter((b) => b.bench_role === 'TEAM').length} team + 1 instructor
            </span>
            <span className="dt3d-legend-item">
              Flight cage: {data.has_flight_cage ? 'Enabled' : 'Disabled'}
            </span>
          </div>
        </div>
      </div>

      {actionErr && (
        <div style={{ padding: '8px 12px', borderRadius: 8, background: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b', fontSize: 12 }}>
          {actionErr}
        </div>
      )}
      {actionMsg && (
        <div style={{ padding: '8px 12px', borderRadius: 8, background: '#dcfce7', border: '1px solid #86efac', color: '#166534', fontSize: 12 }}>
          {actionMsg}
        </div>
      )}

      <div className="dt3d-stage-grid">
        <div className="dt3d-canvas-wrap" style={{ position: 'relative' }}>
          {(() => {
            const teamBenches = (data.benches || []).filter((b) => b.bench_role === 'TEAM');
            let remaining = hasAttendance ? Math.max(0, Number(attendancePresent)) : 0;
            const occMap = {};
            teamBenches.forEach((b) => {
              const take = remaining > 0 ? Math.min(b.seat_capacity || 0, remaining) : 0;
              occMap[b.id] = take;
              remaining -= take;
            });
            return (
              <DroneLabRealisticScene
                teamBenches={teamBenches}
                occupiedPerBench={occMap}
                selectedBenchId={activePanel === 'bench' ? selectedBenchId : null}
                onSelectBench={(b) => {
                  setSelectedBenchId(b.id);
                  setActivePanel('bench');
                }}
                onSelectRack={() => setActivePanel('rack')}
                onSelectCharging={() => setActivePanel('charger')}
                hasFlightCageInDb={Boolean(data.has_flight_cage)}
                lipoCount={Array.isArray(data.batteries) ? data.batteries.length : 0}
                hasDamagedBattery={damagedBatteries.length > 0}
              />
            );
          })()}
        </div>

        <aside className="dt3d-side-panel">
          {activePanel === 'bench' && selectedBench ? (
            <>
              <div className="dt3d-panel-eyebrow">{selectedBench.bench_role} Bench</div>
              <h3 className="dt3d-panel-title">{selectedBench.bench_name}</h3>
              <div className="dt3d-detail-list">
                <div className="dt3d-detail-row">
                  <span>Bench code</span>
                  <strong>{selectedBench.bench_code}</strong>
                </div>
                <div className="dt3d-detail-row">
                  <span>PC workstation</span>
                  <strong>{selectedBench.pc ? `${selectedBench.pc.asset_code} (${selectedBench.pc.status})` : 'Not recorded'}</strong>
                </div>
                <div className="dt3d-detail-row">
                  <span>Seat capacity</span>
                  <strong>{selectedBench.seat_capacity} seats (attendance count is Approximate)</strong>
                </div>
                <div className="dt3d-detail-row">
                  <span>Propellers removed checklist (today)</span>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedBench.props_removed_verified)}
                      onChange={(e) =>
                        postAction(`/drone-lab/benches/${selectedBench.id}/checklist`, 'PATCH', {
                          props_removed_verified: e.target.checked,
                        })
                      }
                    />
                    {selectedBench.props_removed_verified
                      ? `Verified by ${selectedBench.props_removed_verified_by || 'staff'}`
                      : 'Not verified for today'}
                  </label>
                </div>
                <div className="dt3d-detail-row">
                  <span>Parts held by this bench</span>
                  {selectedBench.parts_held.length === 0 ? (
                    <strong>None</strong>
                  ) : (
                    selectedBench.parts_held.map((h) => (
                      <div key={h.part_id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span>{h.name}</span>
                        <strong>{h.quantity}</strong>
                      </div>
                    ))
                  )}
                </div>
                {selectedBench.batteries_held.length > 0 && (
                  <div className="dt3d-detail-row">
                    <span>LiPo batteries held</span>
                    {selectedBench.batteries_held.map((b) => (
                      <strong key={b.id}>{b.battery_code} ({b.status})</strong>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : activePanel === 'charger' ? (
            <>
              <div className="dt3d-panel-eyebrow">Safety & Power</div>
              <h3 className="dt3d-panel-title">LiPo Charging Station</h3>
              <p style={{ margin: 0, fontSize: 11.5, color: '#64748b' }}>
                Positioned away from student seats and exits. Damaged batteries are blocked from issuing.
              </p>
              {lipoPart && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="dt3d-search"
                    style={{ minWidth: 0, flex: 1 }}
                    placeholder="Battery code (e.g. LIPO-01)"
                    value={newBatCode}
                    onChange={(e) => setNewBatCode(e.target.value)}
                  />
                  <button
                    type="button"
                    className="dt3d-preset-btn active"
                    onClick={() => {
                      if (!newBatCode.trim()) return;
                      postAction(`/drone-lab/parts/${lipoPart.id}/batteries`, 'POST', {
                        battery_code: newBatCode.trim(),
                        status: 'stored',
                      });
                      setNewBatCode('');
                    }}
                  >
                    Add
                  </button>
                </div>
              )}
              <div className="dt3d-detail-list">
                {(lipoPart?.batteries || []).length === 0 ? (
                  <div className="dt3d-detail-row">
                    <span>Batteries</span>
                    <strong>Not recorded</strong>
                  </div>
                ) : (
                  lipoPart.batteries.map((b) => {
                    const meta = BATTERY_STATUS_META[b.status] || BATTERY_STATUS_META.stored;
                    return (
                      <div key={b.id} className="dt3d-detail-row">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong>{b.battery_code}</strong>
                          <span
                            className="dt3d-status-chip"
                            style={{ background: meta.bg, color: meta.fg, borderColor: meta.border, fontSize: 10 }}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                          {['stored', 'charging', 'damaged'].map((st) => (
                            <button
                              key={st}
                              type="button"
                              className="dt3d-preset-btn"
                              style={{ fontSize: 10, border: '1px solid #cbd5e1' }}
                              onClick={() =>
                                postAction(`/drone-lab/batteries/${b.id}/status`, 'PATCH', { status: st })
                              }
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <>
              <div className="dt3d-panel-eyebrow">Parts Storage Rack</div>
              <h3 className="dt3d-panel-title">Drone Parts Inventory</h3>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <select
                  className="dt3d-search"
                  style={{ minWidth: 110, flex: 1 }}
                  value={issueBenchId}
                  onChange={(e) => setIssueBenchId(e.target.value)}
                >
                  <option value="">Select bench...</option>
                  {data.benches.map((b) => (
                    <option key={b.id} value={b.id}>{b.bench_code}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  className="dt3d-search"
                  style={{ minWidth: 56, width: 64 }}
                  value={issueQty}
                  onChange={(e) => setIssueQty(Math.max(1, Number(e.target.value) || 1))}
                />
                <select
                  className="dt3d-search"
                  style={{ minWidth: 96 }}
                  value={faultSource}
                  onChange={(e) => setFaultSource(e.target.value)}
                >
                  <option value="available">Faulty from avail.</option>
                  <option value="issued">Faulty from issued</option>
                </select>
              </div>
              <div className="dt3d-detail-list">
                {data.parts.map((part) => (
                  <div key={part.id} className="dt3d-detail-row">
                    <strong>{part.name}</strong>
                    <span style={{ fontSize: 10.5 }}>{part.part_code} · {part.category}</span>
                    {part.stock_recorded ? (
                      <span style={{ fontSize: 11, color: '#0f172a' }}>
                        Total: {part.total_qty} | Avail: {part.available_qty} | Issued: {part.issued_qty} | Faulty: {part.faulty_qty}
                      </span>
                    ) : (
                      <span style={{ fontSize: 11, color: '#92400e', fontWeight: 600 }}>Not recorded</span>
                    )}
                    {!part.is_lipo_battery && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                        <input
                          type="number"
                          min="0"
                          placeholder="Set total"
                          style={{ width: 72, padding: '2px 5px', fontSize: 11, border: '1px solid #cbd5e1', borderRadius: 4 }}
                          value={stockInputs[part.id] ?? ''}
                          onChange={(e) => setStockInputs((prev) => ({ ...prev, [part.id]: e.target.value }))}
                        />
                        <button
                          type="button"
                          className="dt3d-preset-btn"
                          style={{ fontSize: 10, border: '1px solid #cbd5e1' }}
                          onClick={() => {
                            const val = Number(stockInputs[part.id]);
                            if (!Number.isFinite(val) || val < 0) return;
                            postAction(`/drone-lab/parts/${part.id}/stock`, 'PATCH', { total_qty: val });
                          }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="dt3d-preset-btn"
                          style={{ fontSize: 10, border: '1px solid #86efac', background: '#dcfce7', color: '#166534' }}
                          onClick={() =>
                            issueBenchId &&
                            postAction(`/drone-lab/parts/${part.id}/issue`, 'POST', {
                              bench_id: Number(issueBenchId),
                              quantity: issueQty,
                            })
                          }
                        >
                          Issue
                        </button>
                        <button
                          type="button"
                          className="dt3d-preset-btn"
                          style={{ fontSize: 10, border: '1px solid #93c5fd', background: '#dbeafe', color: '#1e40af' }}
                          onClick={() =>
                            issueBenchId &&
                            postAction(`/drone-lab/parts/${part.id}/return`, 'POST', {
                              bench_id: Number(issueBenchId),
                              quantity: issueQty,
                            })
                          }
                        >
                          Return
                        </button>
                        <button
                          type="button"
                          className="dt3d-preset-btn"
                          style={{ fontSize: 10, border: '1px solid #fca5a5', background: '#fee2e2', color: '#991b1b' }}
                          onClick={() =>
                            postAction(`/drone-lab/parts/${part.id}/faulty`, 'POST', {
                              source: faultSource,
                              quantity: issueQty,
                              bench_id: faultSource === 'issued' && issueBenchId ? Number(issueBenchId) : undefined,
                            })
                          }
                        >
                          Faulty
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* ================================================================= */}
      {/* DRONE PARTS INVENTORY TABLE (below 3D scene)                       */}
      {/* ================================================================= */}
      <div
        style={{
          marginTop: 4,
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 12,
          padding: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <div className="dt3d-panel-eyebrow">Drone Parts Inventory</div>
            <h3 className="dt3d-panel-title" style={{ marginTop: 2 }}>
              Parts Stock Table ({filteredParts.length} of {data.parts.length})
            </h3>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <input
              type="search"
              className="dt3d-search"
              placeholder="Search part code, name, category..."
              value={invSearch}
              onChange={(e) => setInvSearch(e.target.value)}
            />
            <select
              className="dt3d-search"
              style={{ minWidth: 150 }}
              value={invCategory}
              onChange={(e) => setInvCategory(e.target.value)}
              aria-label="Filter by category"
            >
              {partCategories.map((cat) => (
                <option key={cat} value={cat}>{cat === 'ALL' ? 'All categories' : cat}</option>
              ))}
            </select>
            <button
              type="button"
              className="dt3d-preset-btn"
              onClick={exportInventoryCsv}
              style={{ border: '1px solid #cbd5e1', background: '#f8fafc', padding: '7px 12px' }}
            >
              Export CSV
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 980 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                {['Part code', 'Part name', 'Category', 'Total', 'Available', 'Issued', 'Faulty', 'Status', 'Last updated', 'Actions'].map((h) => (
                  <th key={h} style={{ padding: '10px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredParts.map((part) => {
                const st = getPartStatusMeta(part);
                const isExpanded = Boolean(expandedLipoIds[part.id]);
                return (
                  <React.Fragment key={part.id}>
                    <tr style={{ borderBottom: '1px solid #f1f5f9', color: '#0f172a' }}>
                      <td style={{ padding: '10px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {part.is_lipo_battery && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLipoIds((prev) => ({ ...prev, [part.id]: !prev[part.id] }))
                            }
                            style={{
                              marginRight: 6,
                              border: '1px solid #cbd5e1',
                              background: '#f8fafc',
                              borderRadius: 4,
                              cursor: 'pointer',
                              fontSize: 10,
                              padding: '1px 5px',
                            }}
                            aria-label="Toggle individual LiPo batteries"
                          >
                            {isExpanded ? '−' : '+'}
                          </button>
                        )}
                        {part.part_code}
                      </td>
                      <td style={{ padding: '10px', fontWeight: 600 }}>{part.name}</td>
                      <td style={{ padding: '10px', color: '#475569' }}>{part.category}</td>
                      <td style={{ padding: '10px' }}>{part.stock_recorded ? part.total_qty : 'Not recorded'}</td>
                      <td style={{ padding: '10px' }}>{part.stock_recorded ? part.available_qty : 'Not recorded'}</td>
                      <td style={{ padding: '10px' }}>{part.issued_qty ?? 0}</td>
                      <td style={{ padding: '10px' }}>{part.faulty_qty ?? 0}</td>
                      <td style={{ padding: '10px', whiteSpace: 'nowrap' }}>
                        <span
                          className="dt3d-status-chip"
                          style={{ background: st.bg, color: st.fg, borderColor: st.border, fontSize: 11 }}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td style={{ padding: '10px', color: '#64748b', whiteSpace: 'nowrap', fontSize: 11.5 }}>
                        {formatPartUpdated(part.updated_at)}
                      </td>
                      <td style={{ padding: '10px', whiteSpace: 'nowrap' }}>
                        {part.is_lipo_battery ? (
                          <button
                            type="button"
                            className="dt3d-preset-btn"
                            style={{ border: '1px solid #cbd5e1', fontSize: 11 }}
                            onClick={() => {
                              setExpandedLipoIds((prev) => ({ ...prev, [part.id]: true }));
                              setActivePanel('charger');
                            }}
                          >
                            Manage batteries
                          </button>
                        ) : (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <input
                              type="number"
                              min="0"
                              placeholder="Qty"
                              style={{ width: 52, padding: '3px 5px', fontSize: 11, border: '1px solid #cbd5e1', borderRadius: 4 }}
                              value={stockInputs[part.id] ?? ''}
                              onChange={(e) => setStockInputs((prev) => ({ ...prev, [part.id]: e.target.value }))}
                            />
                            <button
                              type="button"
                              className="dt3d-preset-btn"
                              style={{ fontSize: 10.5, border: '1px solid #cbd5e1' }}
                              onClick={() => {
                                const val = Number(stockInputs[part.id]);
                                if (!Number.isFinite(val) || val < 0) return;
                                postAction(`/drone-lab/parts/${part.id}/stock`, 'PATCH', { total_qty: val });
                              }}
                            >
                              Record stock
                            </button>
                            <button
                              type="button"
                              className="dt3d-preset-btn"
                              style={{ fontSize: 10.5, border: '1px solid #86efac', background: '#dcfce7', color: '#166534' }}
                              onClick={() => {
                                if (!issueBenchId) {
                                  setActionErr('Select a bench in the side panel before issuing.');
                                  return;
                                }
                                postAction(`/drone-lab/parts/${part.id}/issue`, 'POST', {
                                  bench_id: Number(issueBenchId),
                                  quantity: issueQty,
                                });
                              }}
                            >
                              Issue
                            </button>
                            <button
                              type="button"
                              className="dt3d-preset-btn"
                              style={{ fontSize: 10.5, border: '1px solid #93c5fd', background: '#dbeafe', color: '#1e40af' }}
                              onClick={() => {
                                if (!issueBenchId) {
                                  setActionErr('Select a bench in the side panel before returning.');
                                  return;
                                }
                                postAction(`/drone-lab/parts/${part.id}/return`, 'POST', {
                                  bench_id: Number(issueBenchId),
                                  quantity: issueQty,
                                });
                              }}
                            >
                              Return
                            </button>
                            <button
                              type="button"
                              className="dt3d-preset-btn"
                              style={{ fontSize: 10.5, border: '1px solid #fca5a5', background: '#fee2e2', color: '#991b1b' }}
                              onClick={() =>
                                postAction(`/drone-lab/parts/${part.id}/faulty`, 'POST', {
                                  source: faultSource,
                                  quantity: issueQty,
                                  bench_id: faultSource === 'issued' && issueBenchId ? Number(issueBenchId) : undefined,
                                })
                              }
                            >
                              Mark faulty
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                    {part.is_lipo_battery && isExpanded && (
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                        <td colSpan={10} style={{ padding: '10px 24px' }}>
                          {(part.batteries || []).length === 0 ? (
                            <span style={{ color: '#64748b', fontSize: 12 }}>
                              No individual LiPo batteries recorded yet.
                            </span>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                              {part.batteries.map((b) => {
                                const bm = BATTERY_STATUS_META[b.status] || BATTERY_STATUS_META.stored;
                                return (
                                  <div
                                    key={b.id}
                                    style={{
                                      padding: '8px 12px',
                                      borderRadius: 8,
                                      background: '#ffffff',
                                      border: `1px solid ${bm.border}`,
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 8,
                                      fontSize: 12,
                                    }}
                                  >
                                    <strong>{b.battery_code}</strong>
                                    <span
                                      className="dt3d-status-chip"
                                      style={{ background: bm.bg, color: bm.fg, borderColor: bm.border, fontSize: 10 }}
                                    >
                                      {bm.label}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
