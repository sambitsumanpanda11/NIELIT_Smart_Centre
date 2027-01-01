import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { apiFetch } from '../../utils/apiClient';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import { buildServerRoomSceneConfig } from './serverRoomSceneConfig';
import ServerRoomRealisticScene from './ServerRoomRealisticScene';
import './RoomDigitalTwin3D.css';

const STATUS_BADGE = {
  active: { label: 'Active', color: '#16a34a', bg: '#dcfce7', fg: '#166534', border: '#86efac' },
  maintenance: { label: 'Maintenance', color: '#d97706', bg: '#fef3c7', fg: '#92400e', border: '#fcd34d' },
  faulty: { label: 'Faulty', color: '#dc2626', bg: '#fee2e2', fg: '#991b1b', border: '#fca5a5' },
  unknown: { label: 'Unknown', color: '#64748b', bg: '#e2e8f0', fg: '#334155', border: '#94a3b8' },
};

function getDeviceStatusKey(status) {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return 'unknown';
  if (s.includes('fault') || s.includes('broken') || s.includes('fail') || s.includes('offline')) return 'faulty';
  if (s.includes('maint')) return 'maintenance';
  if (s === 'active') return 'active';
  return 'unknown';
}

function formatRackPosition(item) {
  if (!item?.rack_code || !item?.u_start || !item?.u_height) return 'Unassigned';
  const end = Number(item.u_start) + Number(item.u_height) - 1;
  return `${item.rack_code} · U${item.u_start}–U${end}`;
}

function RaisedFloor({ showBasePlane = true }) {
  return (
    <group>
      {showBasePlane && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[12, 8.5]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.75} />
        </mesh>
      )}
      <gridHelper args={[12, 20, '#94a3b8', '#cbd5e1']} position={[0, 0.01, 0]} />
      <mesh position={[0, -0.15, 0]}>
        <boxGeometry args={[12.4, 0.3, 8.9]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.85} />
      </mesh>
    </group>
  );
}

function RoomArchitecture({ showWalls = true }) {
  return (
    <group>
      {showWalls && (
        <>
          {/* Back wall (-Z) — auto-fades when facing camera */}
          <AutoFadeWall
            position={[0, 1.35, -4.3]}
            args={[12.3, 2.7, 0.16]}
            normal={[0, 0, -1]}
            color="#f1f5f9"
          />
          {/* Left wall (-X) — auto-fades when facing camera */}
          <AutoFadeWall
            position={[-6.08, 1.35, 0]}
            args={[0.16, 2.7, 8.6]}
            normal={[-1, 0, 0]}
            color="#f1f5f9"
          />
          {/* Right wall (+X) — auto-fades when facing camera */}
          <AutoFadeWall
            position={[6.08, 1.35, 0]}
            args={[0.16, 2.7, 8.6]}
            normal={[1, 0, 0]}
            color="#f1f5f9"
          />
        </>
      )}
      {/* Access door (left side of back wall) */}
      <mesh position={[-4.6, 1.05, -4.18]} castShadow>
        <boxGeometry args={[1.0, 2.1, 0.08]} />
        <meshStandardMaterial color="#475569" roughness={0.6} />
      </mesh>
      {/* Fire extinguisher near access door */}
      <group position={[-3.75, 0, -3.95]}>
        <mesh position={[0, 0.34, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.09, 0.56, 12]} />
          <meshStandardMaterial color="#dc2626" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.66, 0]}>
          <cylinderGeometry args={[0.03, 0.04, 0.1, 8]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
      </group>
      {/* Overhead cable trays */}
      <mesh position={[0, 2.35, -0.6]}>
        <boxGeometry args={[6.4, 0.06, 0.42]} />
        <meshStandardMaterial color="#64748b" metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[0, 2.35, 1.4]}>
        <boxGeometry args={[6.4, 0.06, 0.42]} />
        <meshStandardMaterial color="#64748b" metalness={0.5} roughness={0.5} />
      </mesh>
      {/* Faded cooling unit placeholder ("Not recorded") */}
      <mesh position={[4.85, 1.0, -3.6]}>
        <boxGeometry args={[1.1, 2.0, 0.85]} />
        <meshStandardMaterial color="#94a3b8" transparent opacity={0.22} wireframe />
      </mesh>
      {/* Faded UPS placeholder ("Not recorded") */}
      <mesh position={[4.85, 0.75, 2.1]}>
        <boxGeometry args={[0.9, 1.5, 0.9]} />
        <meshStandardMaterial color="#94a3b8" transparent opacity={0.22} wireframe />
      </mesh>
    </group>
  );
}

function ServerRack({ position, items, selectedId, onSelect }) {
  const rackH = 2.15;
  const rackW = 0.82;
  const rackD = 1.02;
  const unitH = 0.045; // 42U visual scale

  return (
    <group position={position}>
      {/* Faded translucent rack cabinet outline */}
      <mesh position={[0, rackH / 2, 0]}>
        <boxGeometry args={[rackW, rackH, rackD]} />
        <meshStandardMaterial color="#475569" transparent opacity={0.14} wireframe />
      </mesh>
      {/* 4 solid corner posts */}
      {[
        [-rackW / 2 + 0.025, rackH / 2, -rackD / 2 + 0.025],
        [rackW / 2 - 0.025, rackH / 2, -rackD / 2 + 0.025],
        [-rackW / 2 + 0.025, rackH / 2, rackD / 2 - 0.025],
        [rackW / 2 - 0.025, rackH / 2, rackD / 2 - 0.025],
      ].map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.045, rackH, 0.045]} />
          <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      {/* Faded placeholder patch panel & switch outline ("Not recorded") */}
      <mesh position={[0, rackH - 0.14, 0]}>
        <boxGeometry args={[rackW - 0.09, 0.08, rackD - 0.12]} />
        <meshStandardMaterial color="#94a3b8" transparent opacity={0.28} />
      </mesh>

      {/* Solid real DB equipment placed at its actual U position */}
      {items.map((item) => {
        const uStart = Number(item.u_start);
        const uHeight = Number(item.u_height);
        const h = Math.max(unitH * 0.85, uHeight * unitH - 0.008);
        const y = 0.08 + (uStart - 1 + uHeight / 2) * unitH;
        const stKey = getDeviceStatusKey(item.status);
        const st = STATUS_BADGE[stKey];
        const isSelected = selectedId === item.id;
        return (
          <group
            key={item.id}
            position={[0, y, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(item);
            }}
          >
            <mesh castShadow>
              <boxGeometry args={[rackW - 0.08, h, rackD - 0.1]} />
              <meshStandardMaterial
                color={isSelected ? '#2563eb' : '#1e293b'}
                roughness={0.45}
                metalness={0.45}
              />
            </mesh>
            {/* Front status LED */}
            <mesh position={[rackW / 2 - 0.11, 0, rackD / 2 - 0.04]}>
              <sphereGeometry args={[0.018, 10, 10]} />
              <meshStandardMaterial color={st.color} emissive={st.color} emissiveIntensity={0.85} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function CameraPresetController({ preset, controlsRef }) {
  const { camera } = useThree();
  const targetPos = useRef(null);
  const targetLook = useRef(null);

  useEffect(() => {
    if (preset === 'inside') {
      targetPos.current = new THREE.Vector3(-3.3, 1.62, 1.8);
      targetLook.current = new THREE.Vector3(1.5, 1.2, -0.9);
    } else if (preset === 'front') {
      targetPos.current = new THREE.Vector3(0, 1.8, 4.4);
      targetLook.current = new THREE.Vector3(0, 1.0, -0.9);
    } else if (preset === 'rear') {
      targetPos.current = new THREE.Vector3(0, 1.8, -3.5);
      targetLook.current = new THREE.Vector3(0, 1.0, -0.6);
    } else if (preset === 'top') {
      targetPos.current = new THREE.Vector3(0, 12.2, 0.01);
      targetLook.current = new THREE.Vector3(0, 0, 0);
    } else {
      targetPos.current = new THREE.Vector3(5.8, 5.2, 7.6);
      targetLook.current = new THREE.Vector3(0, 0.8, 0);
    }
  }, [preset]);

  useFrame((_, delta) => {
    if (!targetPos.current || !targetLook.current) return;
    const step = Math.min(1, delta * 6);
    camera.position.lerp(targetPos.current, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(targetLook.current, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(targetPos.current) < 0.05) {
      targetPos.current = null;
      targetLook.current = null;
    }
  });

  return null;
}

export default function ServerRoom3DView({
  roomName,
  roomCapacity = 0,
  equipment = [],
  attendance = null,
  onEquipmentUpdated,
}) {
  const controlsRef = useRef();
  const [preset, setPreset] = useState('overview');
  const [selectedId, setSelectedId] = useState(null);
  const [selectedFixture, setSelectedFixture] = useState(null);
  const srvConfig = useMemo(() => buildServerRoomSceneConfig(), []);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [rackForm, setRackForm] = useState({ rack_code: '', u_start: '', u_height: '' });
  const [saveMsg, setSaveMsg] = useState('');
  const [saveErr, setSaveErr] = useState('');
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const [fps, setFps] = useState(null);
  const triggerRotate = (action) => setRotateSignal({ id: Date.now() + Math.random(), action });

  // Only real DB equipment rows (placeholders are NEVER counted or listed)
  const serverEquipment = useMemo(() => (Array.isArray(equipment) ? equipment : []), [equipment]);

  const selectedItem = useMemo(
    () => serverEquipment.find((e) => e.id === selectedId) || null,
    [serverEquipment, selectedId]
  );

  useEffect(() => {
    if (selectedItem) {
      setRackForm({
        rack_code: selectedItem.rack_code || '',
        u_start: selectedItem.u_start ?? '',
        u_height: selectedItem.u_height ?? '',
      });
      setSaveMsg('');
      setSaveErr('');
    }
  }, [selectedItem]);

  const rackGroups = useMemo(() => {
    const groups = { 'RACK-A': [], 'RACK-B': [] };
    const unassigned = [];
    for (const item of serverEquipment) {
      if (item.rack_code && item.u_start && item.u_height) {
        const key = String(item.rack_code).trim().toUpperCase();
        if (!groups[key]) groups[key] = [];
        groups[key].push(item);
      } else {
        unassigned.push(item);
      }
    }
    return { groups, unassigned };
  }, [serverEquipment]);

  const filteredEquipment = useMemo(() => {
    const q = search.trim().toLowerCase();
    return serverEquipment.filter((e) => {
      const stKey = getDeviceStatusKey(e.status);
      if (statusFilter !== 'ALL' && stKey !== statusFilter) return false;
      if (!q) return true;
      return `${e.asset_code} ${e.equipment_name} ${e.category} ${e.brand || ''} ${e.model || ''} ${e.rack_code || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [serverEquipment, search, statusFilter]);

  const exportCsv = () => {
    const headers = ['Asset code', 'Name', 'Category', 'Brand', 'Model', 'Purchase date', 'Status', 'Rack position'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredEquipment.map((e) => [
      e.asset_code,
      e.equipment_name,
      e.category,
      e.brand || 'Not recorded',
      e.model || 'Not recorded',
      e.purchase_date || 'Not recorded',
      STATUS_BADGE[getDeviceStatusKey(e.status)].label,
      formatRackPosition(e),
    ]);
    const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'server_room_equipment.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveRackPosition = async () => {
    if (!selectedItem) return;
    setSaveMsg('');
    setSaveErr('');
    const cleanRack = rackForm.rack_code.trim();
    const uStart = rackForm.u_start === '' ? null : Number(rackForm.u_start);
    const uHeight = rackForm.u_height === '' ? null : Number(rackForm.u_height);
    try {
      const res = await apiFetch(`/equipment/${selectedItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rack_code: cleanRack || null,
          u_start: uStart,
          u_height: uHeight,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveErr(json.detail || `Failed (${res.status})`);
        return;
      }
      setSaveMsg('Rack position saved.');
      if (onEquipmentUpdated && json.equipment) onEquipmentUpdated(json.equipment);
    } catch (err) {
      setSaveErr(err?.message || 'Network error.');
    }
  };

  const rawPresent = attendance?.students_present;
  const peopleLabel =
    rawPresent !== null && rawPresent !== undefined && Number.isFinite(Number(rawPresent))
      ? `${Number(rawPresent)} / ${attendance?.capacity ?? roomCapacity}`
      : 'unavailable';

  const rackKeys = Object.keys(rackGroups.groups);

  return (
    <div className="dt3d-shell">
      {/* Environmental monitoring strip — clearly labelled Simulated */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 8,
        }}
      >
        {[
          {
            label: 'Temperature (Simulated)',
            value: `${srvConfig.simulatedTelemetry.temperatureC} °C`,
            alert: srvConfig.simulatedTelemetry.temperatureC > srvConfig.limits.tempMaxC,
            limit: `Limit ≤ ${srvConfig.limits.tempMaxC} °C`,
          },
          {
            label: 'Humidity (Simulated)',
            value: `${srvConfig.simulatedTelemetry.humidityPct}% RH`,
            alert: srvConfig.simulatedTelemetry.humidityPct > srvConfig.limits.humidityMaxPct,
            limit: `Limit ≤ ${srvConfig.limits.humidityMaxPct}%`,
          },
          {
            label: 'UPS Load (Simulated)',
            value: `${srvConfig.simulatedTelemetry.upsLoadPct}%`,
            alert: srvConfig.simulatedTelemetry.upsLoadPct > srvConfig.limits.upsLoadMaxPct,
            limit: `Limit ≤ ${srvConfig.limits.upsLoadMaxPct}%`,
          },
          {
            label: 'Network (Simulated)',
            value: srvConfig.simulatedTelemetry.networkStatus,
            alert: false,
            limit: 'Core switches',
          },
          {
            label: 'Entry Logs',
            value: peopleLabel === 'unavailable' ? 'No gate log data' : peopleLabel,
            alert: false,
            limit: 'Not class attendance',
          },
        ].map((card) => (
          <div
            key={card.label}
            style={{
              padding: '8px 12px',
              background: card.alert ? '#fef2f2' : '#ffffff',
              border: `1px solid ${card.alert ? '#fca5a5' : '#e2e8f0'}`,
              borderRadius: 9,
              fontSize: 11.5,
            }}
          >
            <div style={{ color: card.alert ? '#991b1b' : '#64748b', fontWeight: 600 }}>{card.label}</div>
            <div style={{ color: card.alert ? '#b91c1c' : '#0f172a', fontWeight: 700, marginTop: 2 }}>{card.value}</div>
            <div style={{ color: '#94a3b8', fontSize: 10 }}>{card.limit}</div>
          </div>
        ))}
      </div>

      {/* Camera toolbar */}
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
          <div className="dt3d-preset-group">
            {[
              ['overview', 'Overview'],
              ['inside', 'Inside View'],
              ['front', 'Front of Racks'],
              ['rear', 'Rear of Racks'],
              ['top', 'Top'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`dt3d-preset-btn${preset === id ? ' active' : ''}`}
                onClick={() => {
                  setAutoRotate(false);
                  setPreset(id);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <CameraControlsBar
            autoRotate={autoRotate}
            onRotateLeft={() => { setAutoRotate(false); triggerRotate('left'); }}
            onRotateRight={() => { setAutoRotate(false); triggerRotate('right'); }}
            onToggleAutoRotate={() => setAutoRotate((v) => !v)}
            onReset={() => { setAutoRotate(false); triggerRotate('reset'); }}
          />
        </div>
        <div className="dt3d-toolbar-right">
          <div className="dt3d-legend">
            <span className="dt3d-legend-item">
              <i className="dt3d-legend-dot" style={{ background: '#16a34a' }} /> Active
            </span>
            <span className="dt3d-legend-item">
              <i className="dt3d-legend-dot" style={{ background: '#d97706' }} /> Maintenance
            </span>
            <span className="dt3d-legend-item">
              <i className="dt3d-legend-dot" style={{ background: '#dc2626' }} /> Faulty
            </span>
            <span className="dt3d-legend-item">
              <i className="dt3d-legend-dot" style={{ background: '#64748b' }} /> Unknown
            </span>
            <span className="dt3d-legend-item" style={{ color: '#64748b' }}>
              Outline = Not recorded (not counted)
            </span>
          </div>
        </div>
      </div>

      <div className="dt3d-stage-grid">
        <div className="dt3d-canvas-wrap">
          <div className="dt3d-floating-hint">
            Solid blocks = DB assets · Faded outlines = Not recorded placeholders (cooling, UPS, patch panel)
          </div>

          <Canvas
            shadows
            dpr={[1, 2]}
            gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.98 }}
            camera={{ position: [5.8, 5.2, 7.6], fov: 42 }}
          >
            <color attach="background" args={['#eef2f7']} />
            <ServerRoomRealisticScene
              config={srvConfig}
              rackGroups={rackGroups}
              selectedId={selectedId}
              onSelectDevice={(item) => { setSelectedFixture(null); setSelectedId(item.id); }}
              onSelectDeviceInfo={(info) => { setSelectedId(null); setSelectedFixture(info); }}
              showCeiling={preset === 'inside'}
              onFps={setFps}
            />

            <SharedOrbitRig
              controlsRef={controlsRef}
              defaultPosition={[5.6, 5.2, 7.6]}
              defaultTarget={[0, 0.8, 0]}
              minDistance={2.8}
              maxDistance={22}
              autoRotate={autoRotate}
              rotateSignal={rotateSignal}
              onUserInteract={() => setAutoRotate(false)}
            />
            <CameraPresetController preset={preset} controlsRef={controlsRef} />
          </Canvas>
        </div>

        <aside className="dt3d-side-panel">
          {selectedItem ? (
            <>
              <div className="dt3d-panel-eyebrow">Selected Device</div>
              <h3 className="dt3d-panel-title">{selectedItem.equipment_name}</h3>
              {(() => {
                const st = STATUS_BADGE[getDeviceStatusKey(selectedItem.status)];
                return (
                  <span
                    className="dt3d-status-chip"
                    style={{ background: st.bg, color: st.fg, borderColor: st.border }}
                  >
                    {st.label}
                  </span>
                );
              })()}
              <div className="dt3d-detail-list">
                <div className="dt3d-detail-row"><span>Asset code</span><strong>{selectedItem.asset_code}</strong></div>
                <div className="dt3d-detail-row"><span>Category</span><strong>{selectedItem.category}</strong></div>
                <div className="dt3d-detail-row"><span>Brand</span><strong>{selectedItem.brand || 'Not recorded'}</strong></div>
                <div className="dt3d-detail-row"><span>Model</span><strong>{selectedItem.model || 'Not recorded'}</strong></div>
                <div className="dt3d-detail-row"><span>Purchase date</span><strong>{selectedItem.purchase_date || 'Not recorded'}</strong></div>
                <div className="dt3d-detail-row"><span>Rack position</span><strong>{formatRackPosition(selectedItem)}</strong></div>
              </div>

              <div className="dt3d-panel-eyebrow" style={{ marginTop: 8 }}>
                Assign Rack Position (Admin Only)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input
                  className="dt3d-search"
                  style={{ minWidth: 0 }}
                  placeholder="Rack code (e.g. RACK-A)"
                  value={rackForm.rack_code}
                  onChange={(e) => setRackForm((p) => ({ ...p, rack_code: e.target.value }))}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="number"
                    min="1"
                    max="42"
                    className="dt3d-search"
                    style={{ minWidth: 0, flex: 1 }}
                    placeholder="U start"
                    value={rackForm.u_start}
                    onChange={(e) => setRackForm((p) => ({ ...p, u_start: e.target.value }))}
                  />
                  <input
                    type="number"
                    min="1"
                    max="42"
                    className="dt3d-search"
                    style={{ minWidth: 0, flex: 1 }}
                    placeholder="U height"
                    value={rackForm.u_height}
                    onChange={(e) => setRackForm((p) => ({ ...p, u_height: e.target.value }))}
                  />
                </div>
                <button
                  type="button"
                  className="dt3d-preset-btn active"
                  style={{ border: '1px solid #bfdbfe' }}
                  onClick={handleSaveRackPosition}
                >
                  Save Position
                </button>
                {saveErr && <div style={{ fontSize: 11, color: '#991b1b' }}>{saveErr}</div>}
                {saveMsg && <div style={{ fontSize: 11, color: '#166534' }}>{saveMsg}</div>}
              </div>
            </>
          ) : selectedFixture ? (
            <>
              <div className="dt3d-panel-eyebrow">Selected Fixture</div>
              <h3 className="dt3d-panel-title">{selectedFixture.title}</h3>
              <div className="dt3d-detail-list">
                <div className="dt3d-detail-row">
                  <span>Status</span>
                  <strong>{selectedFixture.subtitle}</strong>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="dt3d-panel-eyebrow">Recorded Devices</div>
              <h3 className="dt3d-panel-title">{serverEquipment.length} Assets</h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Click any solid server block in 3D or choose from the list below.
              </p>
              <div className="dt3d-mini-list">
                {serverEquipment.map((item) => {
                  const st = STATUS_BADGE[getDeviceStatusKey(item.status)];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="dt3d-mini-seat"
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span><strong>{item.asset_code}</strong> · {item.equipment_name}</span>
                      <span style={{ color: st.fg, fontSize: 11, fontWeight: 700 }}>{st.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Equipment table below 3D view (DB rows only; placeholders excluded) */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div>
            <div className="dt3d-panel-eyebrow">Server Room Inventory</div>
            <h3 className="dt3d-panel-title" style={{ marginTop: 2 }}>
              Recorded Equipment ({filteredEquipment.length} of {serverEquipment.length})
            </h3>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input
              type="search"
              className="dt3d-search"
              placeholder="Search asset, name, rack..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="dt3d-search"
              style={{ minWidth: 140 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All statuses</option>
              <option value="active">Active</option>
              <option value="maintenance">Maintenance</option>
              <option value="faulty">Faulty</option>
              <option value="unknown">Unknown</option>
            </select>
            <button
              type="button"
              className="dt3d-preset-btn"
              onClick={exportCsv}
              style={{ border: '1px solid #cbd5e1', background: '#f8fafc', padding: '7px 12px' }}
            >
              Export CSV
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 820 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                {['Asset code', 'Name', 'Category', 'Brand', 'Model', 'Purchase date', 'Status', 'Rack position'].map((h) => (
                  <th key={h} style={{ padding: '10px', fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredEquipment.map((item) => {
                const st = STATUS_BADGE[getDeviceStatusKey(item.status)];
                return (
                  <tr
                    key={item.id}
                    style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <td style={{ padding: '10px', fontWeight: 700 }}>{item.asset_code}</td>
                    <td style={{ padding: '10px', fontWeight: 600 }}>{item.equipment_name}</td>
                    <td style={{ padding: '10px', color: '#475569' }}>{item.category}</td>
                    <td style={{ padding: '10px', color: '#475569' }}>{item.brand || 'Not recorded'}</td>
                    <td style={{ padding: '10px', color: '#475569' }}>{item.model || 'Not recorded'}</td>
                    <td style={{ padding: '10px', color: '#475569' }}>{item.purchase_date || 'Not recorded'}</td>
                    <td style={{ padding: '10px' }}>
                      <span
                        className="dt3d-status-chip"
                        style={{ background: st.bg, color: st.fg, borderColor: st.border, fontSize: 11 }}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td style={{ padding: '10px', fontWeight: 600 }}>{formatRackPosition(item)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
