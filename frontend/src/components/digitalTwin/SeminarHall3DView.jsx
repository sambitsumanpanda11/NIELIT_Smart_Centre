import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { apiFetch } from '../../utils/apiClient';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import SeminarHallRealisticScene from './SeminarHallRealisticScene';
import './RoomDigitalTwin3D.css';

function InstancedAudienceChairs({ capacity = 120 }) {
  const seatRef = useRef();
  const backRef = useRef();
  const legRef = useRef();
  const count = Math.max(0, Math.min(capacity, 400));

  const seats = useMemo(() => {
    const colsPerSide = 6; // 12 chairs per row (6 left + centre aisle + 6 right)
    const rowStep = 0.85;
    const colStep = 0.68;
    const aisleHalf = 0.85;
    const startZ = -1.6;
    const list = [];
    for (let i = 0; i < count; i += 1) {
      const row = Math.floor(i / (colsPerSide * 2));
      const inRow = i % (colsPerSide * 2);
      const isLeft = inRow < colsPerSide;
      const col = isLeft ? inRow : inRow - colsPerSide;
      const x = isLeft
        ? -(aisleHalf + col * colStep + 0.34)
        : aisleHalf + col * colStep + 0.34;
      const z = startZ + row * rowStep;
      list.push({ x, z });
    }
    return list;
  }, [count]);

  useEffect(() => {
    if (!seats.length) return;
    const dummy = new THREE.Object3D();
    seats.forEach((s, i) => {
      dummy.position.set(s.x, 0.44, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 0.72, s.z + 0.18);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 0.22, s.z);
      dummy.updateMatrix();
      legRef.current?.setMatrixAt(i, dummy.matrix);
    });
    [seatRef, backRef, legRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
  }, [seats]);

  if (!count) return null;

  return (
    <group>
      <instancedMesh ref={seatRef} args={[null, null, count]} castShadow>
        <boxGeometry args={[0.46, 0.06, 0.44]} />
        <meshStandardMaterial color="#1e3a5f" roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={backRef} args={[null, null, count]} castShadow>
        <boxGeometry args={[0.46, 0.48, 0.06]} />
        <meshStandardMaterial color="#254e7a" roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={legRef} args={[null, null, count]}>
        <cylinderGeometry args={[0.04, 0.08, 0.42, 8]} />
        <meshStandardMaterial color="#1f2937" metalness={0.5} />
      </instancedMesh>
    </group>
  );
}

function HallPresetController({ preset, controlsRef }) {
  const { camera } = useThree();
  const targetPos = useRef(null);
  const targetLook = useRef(null);

  useEffect(() => {
    if (preset === 'stage') {
      targetPos.current = new THREE.Vector3(0, 2.2, 4.2);
      targetLook.current = new THREE.Vector3(0, 1.3, -5.2);
    } else if (preset === 'audience') {
      targetPos.current = new THREE.Vector3(0, 2.6, -4.4);
      targetLook.current = new THREE.Vector3(0, 0.8, 3.8);
    } else if (preset === 'top') {
      targetPos.current = new THREE.Vector3(0, 19.5, 0.01);
      targetLook.current = new THREE.Vector3(0, 0, 0.6);
    } else {
      targetPos.current = new THREE.Vector3(8.5, 8.2, 12.2);
      targetLook.current = new THREE.Vector3(0, 0.6, 0.4);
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

export default function SeminarHall3DView({
  roomId,
  roomName = 'Seminar Hall',
  capacity = 120,
  equipment = [],
}) {
  const controlsRef = useRef();
  const [preset, setPreset] = useState('overview');
  const [fps, setFps] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const triggerRotate = (action) => setRotateSignal({ id: Date.now() + Math.random(), action });

  const [eventsData, setEventsData] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    organiser: '',
    event_date: '',
    start_time: '10:00',
    end_time: '11:00',
    expected_attendees: 0,
  });
  const [saveErr, setSaveErr] = useState('');
  const [saveMsg, setSaveMsg] = useState('');

  const fetchEvents = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await apiFetch(`/rooms/${roomId}/events`);
      if (!res.ok) return;
      const json = await res.json();
      setEventsData(json);
    } catch {
      // handled gracefully
    }
  }, [roomId]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleBookEvent = async (e) => {
    e.preventDefault();
    setSaveErr('');
    setSaveMsg('');
    if (!form.title.trim() || !form.organiser.trim() || !form.event_date) {
      setSaveErr('Title, organiser, and date are required.');
      return;
    }
    try {
      const res = await apiFetch(`/rooms/${roomId}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title.trim(),
          organiser: form.organiser.trim(),
          event_date: form.event_date,
          start_time: form.start_time,
          end_time: form.end_time,
          expected_attendees: Math.max(0, Number(form.expected_attendees) || 0),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveErr(json.detail || `Booking failed (${res.status})`);
        return;
      }
      setSaveMsg(json.event?.capacity_warning ? `Booked with warning: ${json.event.capacity_warning}` : 'Event booked.');
      setFormOpen(false);
      setForm({ title: '', organiser: '', event_date: '', start_time: '10:00', end_time: '11:00', expected_attendees: 0 });
      await fetchEvents();
    } catch (err) {
      setSaveErr(err?.message || 'Network error.');
    }
  };

  const activeAndUpcoming = [
    ...(eventsData?.current || []),
    ...(eventsData?.upcoming || []),
  ];
  const realEquipment = Array.isArray(equipment) ? equipment : [];

  return (
    <div className="dt3d-shell">
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
          <div className="dt3d-preset-group" role="group" aria-label="Hall camera presets">
            {[
              ['overview', 'Overview'],
              ['audience', 'Audience'],
              ['stage', 'Stage'],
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
            onReset={() => { setAutoRotate(false); setPreset('overview'); triggerRotate('reset'); }}
          />
        </div>
        <div className="dt3d-toolbar-right">
          <div className="dt3d-legend">
            <span className="dt3d-legend-item" style={{ color: '#64748b' }}>
              Attendance: <strong>No attendance data</strong>
            </span>
            <span className="dt3d-legend-item">
              Seats: <strong>{capacity}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="dt3d-stage-grid">
        <div className="dt3d-canvas-wrap">
          <div className="dt3d-floating-hint">
            Instanced audience seating · Decorative furniture not counted as assets · Drag to orbit 360°
          </div>

          <Canvas
            shadows
            dpr={[1, 2]}
            gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.98 }}
            camera={{ position: [8.5, 8.2, 12.2], fov: 42 }}
          >
            <color attach="background" args={['#eef2f7']} />
            <SeminarHallRealisticScene
              capacity={capacity}
              showCeiling={preset !== 'top'}
              onFps={setFps}
            />

            <SharedOrbitRig
              controlsRef={controlsRef}
              defaultPosition={[8.5, 8.2, 12.2]}
              defaultTarget={[0, 0.6, 0.4]}
              minDistance={4}
              maxDistance={32}
              autoRotate={autoRotate}
              rotateSignal={rotateSignal}
              onUserInteract={() => setAutoRotate(false)}
            />
            <HallPresetController preset={preset} controlsRef={controlsRef} />
          </Canvas>
        </div>

        <aside className="dt3d-side-panel">
          <div className="dt3d-panel-eyebrow">Seminar Hall</div>
          <h3 className="dt3d-panel-title">{roomName}</h3>
          <div className="dt3d-detail-list">
            <div className="dt3d-detail-row">
              <span>Attendance</span>
              <strong style={{ color: '#64748b' }}>No attendance data</strong>
            </div>
            <div className="dt3d-detail-row">
              <span>Seating capacity</span>
              <strong>{capacity} seats</strong>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
            <div className="dt3d-panel-eyebrow">Events ({activeAndUpcoming.length})</div>
            <button
              type="button"
              className="dt3d-preset-btn active"
              style={{ border: '1px solid #bfdbfe', fontSize: 11 }}
              onClick={() => { setSaveErr(''); setSaveMsg(''); setFormOpen((v) => !v); }}
            >
              {formOpen ? 'Cancel' : '+ Book Event'}
            </button>
          </div>
          {saveErr && <div style={{ fontSize: 11, color: '#991b1b' }}>{saveErr}</div>}
          {saveMsg && <div style={{ fontSize: 11, color: '#166534' }}>{saveMsg}</div>}

          {formOpen && (
            <form onSubmit={handleBookEvent} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 10, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8 }}>
              <input className="dt3d-search" style={{ minWidth: 0 }} placeholder="Event title (required)" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} />
              <input className="dt3d-search" style={{ minWidth: 0 }} placeholder="Organiser (required)" value={form.organiser} onChange={(e) => setForm((p) => ({ ...p, organiser: e.target.value }))} />
              <input type="date" className="dt3d-search" style={{ minWidth: 0 }} value={form.event_date} onChange={(e) => setForm((p) => ({ ...p, event_date: e.target.value }))} />
              <div style={{ display: 'flex', gap: 6 }}>
                <input type="time" className="dt3d-search" style={{ minWidth: 0, flex: 1 }} value={form.start_time} onChange={(e) => setForm((p) => ({ ...p, start_time: e.target.value }))} />
                <input type="time" className="dt3d-search" style={{ minWidth: 0, flex: 1 }} value={form.end_time} onChange={(e) => setForm((p) => ({ ...p, end_time: e.target.value }))} />
              </div>
              <input type="number" min="0" className="dt3d-search" style={{ minWidth: 0 }} placeholder="Expected attendees" value={form.expected_attendees} onChange={(e) => setForm((p) => ({ ...p, expected_attendees: e.target.value }))} />
              <button type="submit" className="dt3d-preset-btn active" style={{ border: '1px solid #bfdbfe' }}>Save Event</button>
            </form>
          )}

          {activeAndUpcoming.length === 0 ? (
            <div className="dt3d-detail-row">
              <strong>No events recorded</strong>
            </div>
          ) : (
            <div className="dt3d-detail-list">
              {activeAndUpcoming.map((ev) => (
                <div key={ev.id} className="dt3d-detail-row">
                  <strong>{ev.title}</strong>
                  <span style={{ fontSize: 11 }}>{ev.organiser} · {ev.event_date} · {ev.start_time}–{ev.end_time} IST</span>
                  {ev.capacity_warning && (
                    <span style={{ fontSize: 10.5, color: '#92400e', fontWeight: 600 }}>{ev.capacity_warning}</span>
                  )}
                </div>
              ))}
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
