import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { apiFetch } from '../../utils/apiClient';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import { buildAuditoriumSceneConfig } from './auditoriumSceneConfig';
import AuditoriumRealisticScene from './AuditoriumRealisticScene';
import './RoomDigitalTwin3D.css';

/**
 * Computes tiered seating positions across 3 blocks with 2 aisles, keeping clear
 * of the stage, aisles, and exits. Total seats + wheelchairSpaces === capacity.
 */
function buildTieredSeating(capacity = 150, wheelchairSpaces = 0) {
  const safeCap = Math.max(0, Number(capacity) || 0);
  const safeWheelchair = Math.min(safeCap, Math.max(0, Number(wheelchairSpaces) || 0));
  const chairCount = safeCap - safeWheelchair;

  // 3 blocks: left (4), center (8), right (4) = 16 seats/row max, expandable rows for any capacity
  const colsLeft = 4;
  const colsCenter = 8;
  const colsRight = 4;
  const seatsPerRow = colsLeft + colsCenter + colsRight;
  const colStep = 0.66;
  const rowStep = 0.96;
  const aisleW = 1.1;
  const firstRowZ = -1.6;
  const rowTierRise = 0.14;

  const centerHalf = (colsCenter * colStep) / 2;
  const chairs = [];
  for (let i = 0; i < chairCount; i += 1) {
    const row = Math.floor(i / seatsPerRow);
    const slot = i % seatsPerRow;
    let x = 0;
    if (slot < colsLeft) {
      x = -(centerHalf + aisleW + (colsLeft - slot - 0.5) * colStep);
    } else if (slot < colsLeft + colsCenter) {
      const c = slot - colsLeft;
      x = -centerHalf + (c + 0.5) * colStep;
    } else {
      const r = slot - colsLeft - colsCenter;
      x = centerHalf + aisleW + (r + 0.5) * colStep;
    }
    const z = firstRowZ + row * rowStep;
    const y = row * rowTierRise;
    chairs.push({ x, y, z, row });
  }

  const wheelchairPositions = [];
  for (let i = 0; i < safeWheelchair; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const rowIdx = Math.floor(i / 2);
    const x = side * (centerHalf + aisleW * 0.5);
    const z = firstRowZ - 0.15 + rowIdx * 1.15;
    wheelchairPositions.push({ x, y: 0.02, z });
  }

  const totalRows = Math.max(1, Math.ceil(chairCount / seatsPerRow));
  const hallDepth = Math.max(16, Math.ceil(firstRowZ + totalRows * rowStep + 5.5) * 2 - 4);
  return { chairs, wheelchairPositions, totalRows, rowStep, rowTierRise, firstRowZ, hallDepth };
}

function InstancedTieredSeats({ chairs }) {
  const seatRef = useRef();
  const backRef = useRef();
  const baseRef = useRef();

  useEffect(() => {
    if (!chairs.length) return;
    const dummy = new THREE.Object3D();
    chairs.forEach((c, i) => {
      dummy.position.set(c.x, c.y + 0.44, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + 0.72, c.z + 0.18);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + 0.22, c.z);
      dummy.updateMatrix();
      baseRef.current?.setMatrixAt(i, dummy.matrix);
    });
    [seatRef, backRef, baseRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
  }, [chairs]);

  if (!chairs.length) return null;

  return (
    <group>
      <instancedMesh ref={seatRef} args={[null, null, chairs.length]} castShadow>
        <boxGeometry args={[0.46, 0.07, 0.44]} />
        <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={backRef} args={[null, null, chairs.length]} castShadow>
        <boxGeometry args={[0.46, 0.5, 0.07]} />
        <meshStandardMaterial color="#991b1b" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={baseRef} args={[null, null, chairs.length]}>
        <cylinderGeometry args={[0.04, 0.08, 0.42, 8]} />
        <meshStandardMaterial color="#1f2937" metalness={0.5} />
      </instancedMesh>
    </group>
  );
}

function AuditoriumPresetController({ preset, controlsRef, config }) {
  const { camera } = useThree();
  const targetPos = useRef(null);
  const targetLook = useRef(null);

  useEffect(() => {
    const topY = config ? config.totalRows * config.rowTierRise : 1.3;
    const rearZ = config ? config.depth / 2 - 1.6 : 5.9;
    const stageZ = config ? config.stage.centerZ + config.stage.depth / 2 - 0.8 : -4.5;
    if (preset === 'stage') {
      targetPos.current = new THREE.Vector3(0, 2.55, stageZ);
      targetLook.current = new THREE.Vector3(0, 1.1, 3.2);
    } else if (preset === 'backrow') {
      targetPos.current = new THREE.Vector3(0, topY + 1.55, rearZ);
      targetLook.current = new THREE.Vector3(0, 2.1, -5.8);
    } else if (preset === 'balcony') {
      targetPos.current = new THREE.Vector3(0, 5.2, rearZ + 0.5);
      targetLook.current = new THREE.Vector3(0, 1.4, -4.5);
    } else if (preset === 'top') {
      targetPos.current = new THREE.Vector3(0, 24.5, 0.01);
      targetLook.current = new THREE.Vector3(0, 0, 0.4);
    } else {
      targetPos.current = new THREE.Vector3(11.5, 9.8, 13.8);
      targetLook.current = new THREE.Vector3(0, 0.8, 0.2);
    }
  }, [preset, config]);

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

export default function Auditorium3DView({
  roomId,
  roomName = 'Main Auditorium',
  capacity = 150,
  wheelchairSpaces = 0,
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

  const audConfig = useMemo(
    () => buildAuditoriumSceneConfig(capacity, wheelchairSpaces),
    [capacity, wheelchairSpaces]
  );
  const seating = useMemo(
    () => buildTieredSeating(capacity, wheelchairSpaces),
    [capacity, wheelchairSpaces]
  );

  // Reuse existing room_events API (zero second booking system)
  const fetchEvents = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await apiFetch(`/rooms/${roomId}/events`);
      if (!res.ok) return;
      setEventsData(await res.json());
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
  const floorD = Math.max(20, seating.firstRowZ + seating.totalRows * seating.rowStep + 10.5);

  return (
    <div className="dt3d-shell">
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
          <div className="dt3d-preset-group" role="group" aria-label="Auditorium camera presets">
            {[
              ['overview', 'Overview'],
              ['stage', 'From Stage'],
              ['backrow', 'Back Row'],
              ['balcony', 'Balcony view'],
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
              Seats: <strong>{seating.chairs.length}</strong> + Wheelchair: <strong>{seating.wheelchairPositions.length}</strong> (= {capacity})
            </span>
          </div>
        </div>
      </div>

      <div className="dt3d-stage-grid">
        <div className="dt3d-canvas-wrap">
          <div className="dt3d-floating-hint">
            3 tiered blocks · 2 aisles · Instanced theatre seating · Drag to orbit 360°
          </div>

          <Canvas
            shadows
            dpr={[1, 2]}
            gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.98 }}
            camera={{ position: [11.5, 9.8, 13.8], fov: 42 }}
          >
            <color attach="background" args={['#eef2f7']} />
            <AuditoriumRealisticScene
              config={audConfig}
              showCeiling={preset !== 'top'}
              onFps={setFps}
            />

            <SharedOrbitRig
              controlsRef={controlsRef}
              defaultPosition={[11.5, 9.8, 13.8]}
              defaultTarget={[0, 0.8, 0.2]}
              minDistance={4}
              maxDistance={40}
              autoRotate={autoRotate}
              rotateSignal={rotateSignal}
              onUserInteract={() => setAutoRotate(false)}
            />
            <AuditoriumPresetController preset={preset} controlsRef={controlsRef} config={audConfig} />
          </Canvas>
        </div>

        <aside className="dt3d-side-panel">
          <div className="dt3d-panel-eyebrow">Main Auditorium</div>
          <h3 className="dt3d-panel-title">{roomName}</h3>
          <div className="dt3d-detail-list">
            <div className="dt3d-detail-row">
              <span>Attendance</span>
              <strong style={{ color: '#64748b' }}>No attendance data</strong>
            </div>
            <div className="dt3d-detail-row">
              <span>Seating breakdown</span>
              <strong>{seating.chairs.length} chairs + {seating.wheelchairPositions.length} wheelchair ({capacity} total)</strong>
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
