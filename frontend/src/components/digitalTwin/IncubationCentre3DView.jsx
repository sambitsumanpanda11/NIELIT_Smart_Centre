import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { apiFetch } from '../../utils/apiClient';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import { buildIncubationSceneConfig } from './incubationSceneConfig';
import IncubationRealisticScene from './IncubationRealisticScene';
import './RoomDigitalTwin3D.css';

function IncubationPresetController({ preset, controlsRef }) {
  const { camera } = useThree();
  const targetPos = useRef(null);
  const targetLook = useRef(null);
  useEffect(() => {
    if (preset === 'inside') {
      targetPos.current = new THREE.Vector3(0.4, 1.6, 4.2);
      targetLook.current = new THREE.Vector3(-0.8, 1.25, -2.5);
    } else if (preset === 'meeting') {
      targetPos.current = new THREE.Vector3(-0.5, 2.2, 0.6);
      targetLook.current = new THREE.Vector3(-4.1, 1.1, -2.8);
    } else if (preset === 'top') {
      targetPos.current = new THREE.Vector3(0, 16.5, 0.01);
      targetLook.current = new THREE.Vector3(0, 0, 0);
    } else {
      targetPos.current = new THREE.Vector3(6.8, 6.8, 9.8);
      targetLook.current = new THREE.Vector3(0, 0.4, 0);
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

function Plant({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.22, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.14, 0.44, 12]} />
        <meshStandardMaterial color="#b45309" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.6, 0]} castShadow>
        <dodecahedronGeometry args={[0.26, 1]} />
        <meshStandardMaterial color="#15803d" roughness={0.75} />
      </mesh>
    </group>
  );
}

function StartupCabin({ position }) {
  return (
    <group position={position}>
      {/* Floor mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <planeGeometry args={[2.3, 2.2]} />
        <meshStandardMaterial color="#e0f2fe" roughness={0.9} />
      </mesh>
      {/* Glass walls */}
      <mesh position={[0, 0.95, 1.1]}>
        <boxGeometry args={[2.3, 1.9, 0.05]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.32} roughness={0.15} />
      </mesh>
      <mesh position={[-1.15, 0.95, 0]}>
        <boxGeometry args={[0.05, 1.9, 2.2]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.32} roughness={0.15} />
      </mesh>
      <mesh position={[1.15, 0.95, 0]}>
        <boxGeometry args={[0.05, 1.9, 2.2]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.32} roughness={0.15} />
      </mesh>
      {/* Desk inside */}
      <mesh position={[0, 0.73, -0.35]} castShadow>
        <boxGeometry args={[1.45, 0.05, 0.65]} />
        <meshStandardMaterial color="#d6ad78" roughness={0.65} />
      </mesh>
      {/* 2 chairs */}
      {[-0.38, 0.38].map((x) => (
        <mesh key={x} position={[x, 0.44, 0.25]} castShadow>
          <boxGeometry args={[0.4, 0.06, 0.4]} />
          <meshStandardMaterial color="#1e3a5f" />
        </mesh>
      ))}
    </group>
  );
}

const STATUS_STYLE = {
  Active: { bg: '#dcfce7', fg: '#166534', border: '#86efac' },
  Graduated: { bg: '#dbeafe', fg: '#1e40af', border: '#93c5fd' },
  Inactive: { bg: '#e2e8f0', fg: '#334155', border: '#cbd5e1' },
};

export default function IncubationCentre3DView({
  roomId,
  roomName = 'Incubation Centre',
  capacity = 25,
  equipment = [],
}) {
  const controlsRef = useRef();
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const [preset, setPreset] = useState('overview');
  const [selectedZone, setSelectedZone] = useState(null);
  const [fps, setFps] = useState(null);
  const triggerRotate = (action) => setRotateSignal({ id: Date.now() + Math.random(), action });
  const incConfig = useMemo(() => buildIncubationSceneConfig(capacity), [capacity]);

  const [teamsData, setTeamsData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    team_name: '',
    location_label: '',
    members_count: 0,
    status: 'Active',
    joined_date: '',
  });
  const [saveErr, setSaveErr] = useState('');
  const [saveMsg, setSaveMsg] = useState('');

  const fetchTeams = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await apiFetch(`/incubation/${roomId}/teams`);
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const json = await res.json();
      setTeamsData(json);
      setLoadErr('');
    } catch (err) {
      setLoadErr(err?.message || 'Unable to load startup teams.');
    }
  }, [roomId]);

  useEffect(() => {
    fetchTeams();
  }, [fetchTeams]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaveErr('');
    setSaveMsg('');
    if (!form.team_name.trim()) {
      setSaveErr('Team name is required.');
      return;
    }
    const payload = {
      team_name: form.team_name.trim(),
      location_label: form.location_label.trim() || null,
      members_count: Math.max(0, Number(form.members_count) || 0),
      status: form.status,
      joined_date: form.joined_date || null,
    };
    const path = editingId ? `/incubation/teams/${editingId}` : `/incubation/${roomId}/teams`;
    const method = editingId ? 'PUT' : 'POST';
    try {
      const res = await apiFetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveErr(json.detail || `Failed (${res.status})`);
        return;
      }
      setTeamsData(json);
      setSaveMsg(editingId ? 'Team updated.' : 'Startup team added.');
      setFormOpen(false);
      setEditingId(null);
      setForm({ team_name: '', location_label: '', members_count: 0, status: 'Active', joined_date: '' });
    } catch (err) {
      setSaveErr(err?.message || 'Network error.');
    }
  };

  const teams = teamsData?.teams || [];
  const realEquipment = Array.isArray(equipment) ? equipment : [];
  // Decorative seating breakdown matching DB capacity: 3 cabins * 2 + 6 meeting = 12, rest open co-working
  const cabinSeats = Math.min(6, capacity);
  const meetingSeats = Math.min(6, Math.max(0, capacity - cabinSeats));
  const coworkingSeats = Math.max(0, capacity - cabinSeats - meetingSeats);

  return (
    <div className="dt3d-shell">
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
          <div className="dt3d-preset-group" role="group" aria-label="Incubation camera presets">
            {[
              ['overview', 'Overview'],
              ['inside', 'Inside View'],
              ['meeting', 'Meeting Room'],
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
            <span className="dt3d-legend-item" style={{ color: '#64748b' }}>
              Attendance: <strong>No attendance data</strong>
            </span>
            <span className="dt3d-legend-item">
              Capacity: <strong>{capacity}</strong>
            </span>
            <span className="dt3d-legend-item">
              Recorded equipment: <strong>{realEquipment.length}</strong>
            </span>
          </div>
        </div>
      </div>

      {teamsData?.capacity_warning && (
        <div style={{ padding: '8px 12px', borderRadius: 8, background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', fontSize: 12 }}>
          <strong>Warning:</strong> {teamsData.capacity_warning}
        </div>
      )}

      <div className="dt3d-stage-grid">
        <div className="dt3d-canvas-wrap">
          <div className="dt3d-floating-hint">
            Decorative furniture is not counted as assets · Drag to orbit 360°
          </div>

          <Canvas
            shadows
            dpr={[1, 2]}
            gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.98 }}
            camera={{ position: [6.8, 6.8, 9.8], fov: 42 }}
          >
            <color attach="background" args={['#eef2f7']} />
            <IncubationRealisticScene
              config={incConfig}
              showCeiling={preset === 'inside'}
              onSelectZone={setSelectedZone}
              onFps={setFps}
            />

            <SharedOrbitRig
              controlsRef={controlsRef}
              defaultPosition={[6.8, 6.8, 9.8]}
              defaultTarget={[0, 0.4, 0]}
              minDistance={3.0}
              maxDistance={28}
              autoRotate={autoRotate}
              rotateSignal={rotateSignal}
              onUserInteract={() => setAutoRotate(false)}
            />
            <IncubationPresetController preset={preset} controlsRef={controlsRef} />
          </Canvas>
        </div>

        <aside className="dt3d-side-panel">
          <div className="dt3d-panel-eyebrow">Incubation Centre</div>
          <h3 className="dt3d-panel-title">{roomName}</h3>
          <div className="dt3d-detail-list">
            <div className="dt3d-detail-row">
              <span>Attendance</span>
              <strong style={{ color: '#64748b' }}>No attendance data</strong>
            </div>
            <div className="dt3d-detail-row">
              <span>Seating capacity</span>
              <strong>{capacity} seats (decorative layout)</strong>
            </div>
            {selectedZone && (
              <div className="dt3d-detail-row">
                <span>Selected area</span>
                <strong>{selectedZone}</strong>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
            <div className="dt3d-panel-eyebrow">Startup Teams ({teams.length})</div>
            <button
              type="button"
              className="dt3d-preset-btn active"
              style={{ border: '1px solid #bfdbfe', fontSize: 11 }}
              onClick={() => {
                setEditingId(null);
                setForm({ team_name: '', location_label: '', members_count: 0, status: 'Active', joined_date: '' });
                setSaveErr('');
                setSaveMsg('');
                setFormOpen((v) => !v);
              }}
            >
              {formOpen ? 'Cancel' : '+ Add team'}
            </button>
          </div>

          {saveErr && <div style={{ fontSize: 11, color: '#991b1b' }}>{saveErr}</div>}
          {saveMsg && <div style={{ fontSize: 11, color: '#166534' }}>{saveMsg}</div>}
          {loadErr && <div style={{ fontSize: 11, color: '#991b1b' }}>{loadErr}</div>}

          {formOpen && (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 10, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8 }}>
              <input
                className="dt3d-search"
                style={{ minWidth: 0 }}
                placeholder="Team name (required)"
                value={form.team_name}
                onChange={(e) => setForm((p) => ({ ...p, team_name: e.target.value }))}
              />
              <input
                className="dt3d-search"
                style={{ minWidth: 0 }}
                placeholder="Cabin or desk (e.g. Cabin 1)"
                value={form.location_label}
                onChange={(e) => setForm((p) => ({ ...p, location_label: e.target.value }))}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="number"
                  min="0"
                  className="dt3d-search"
                  style={{ minWidth: 0, flex: 1 }}
                  placeholder="Members"
                  value={form.members_count}
                  onChange={(e) => setForm((p) => ({ ...p, members_count: e.target.value }))}
                />
                <select
                  className="dt3d-search"
                  style={{ minWidth: 0, flex: 1 }}
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="Active">Active</option>
                  <option value="Graduated">Graduated</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <input
                type="date"
                className="dt3d-search"
                style={{ minWidth: 0 }}
                value={form.joined_date}
                onChange={(e) => setForm((p) => ({ ...p, joined_date: e.target.value }))}
              />
              <button type="submit" className="dt3d-preset-btn active" style={{ border: '1px solid #bfdbfe' }}>
                {editingId ? 'Save Changes' : 'Create Startup Team'}
              </button>
            </form>
          )}

          {teams.length === 0 ? (
            <div className="dt3d-detail-row">
              <strong>No startups recorded</strong>
            </div>
          ) : (
            <div className="dt3d-detail-list">
              {teams.map((t) => {
                const st = STATUS_STYLE[t.status] || STATUS_STYLE.Inactive;
                return (
                  <div key={t.id} className="dt3d-detail-row">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{t.team_name}</strong>
                      <span className="dt3d-status-chip" style={{ background: st.bg, color: st.fg, borderColor: st.border, fontSize: 10 }}>
                        {t.status}
                      </span>
                    </div>
                    <span style={{ fontSize: 11 }}>
                      {t.location_label || 'Unassigned'} · {t.members_count} members
                      {t.joined_date ? ` · Joined ${t.joined_date}` : ''}
                    </span>
                    <button
                      type="button"
                      className="dt3d-preset-btn"
                      style={{ fontSize: 10, border: '1px solid #cbd5e1', width: 'fit-content', marginTop: 2 }}
                      onClick={() => {
                        setEditingId(t.id);
                        setForm({
                          team_name: t.team_name,
                          location_label: t.location_label || '',
                          members_count: t.members_count,
                          status: t.status,
                          joined_date: t.joined_date || '',
                        });
                        setFormOpen(true);
                      }}
                    >
                      Edit
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="dt3d-panel-eyebrow" style={{ marginTop: 10 }}>
            Assigned Equipment ({realEquipment.length})
          </div>
          {realEquipment.length === 0 ? (
            <div className="dt3d-detail-row">
              <strong>No equipment assigned in database.</strong>
            </div>
          ) : (
            <div className="dt3d-detail-list">
              {realEquipment.map((item) => (
                <div key={item.id} className="dt3d-detail-row">
                  <strong>{item.equipment_name}</strong>
                  <span style={{ fontSize: 11 }}>{item.asset_code} · {item.category} · {item.status}</span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
