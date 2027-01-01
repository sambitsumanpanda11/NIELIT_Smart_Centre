import React, { useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import StaffLoungeRealisticScene from './StaffLoungeRealisticScene';
import './RoomDigitalTwin3D.css';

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

function Sofa({ position, rotation = 0 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Base */}
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.1, 0.34, 0.82]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>
      {/* Backrest */}
      <mesh position={[0, 0.62, -0.32]} castShadow>
        <boxGeometry args={[2.1, 0.56, 0.18]} />
        <meshStandardMaterial color="#475569" roughness={0.85} />
      </mesh>
      {/* Armrests */}
      {[-0.96, 0.96].map((x) => (
        <mesh key={x} position={[x, 0.48, 0]} castShadow>
          <boxGeometry args={[0.18, 0.36, 0.82]} />
          <meshStandardMaterial color="#475569" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

function LoungeChair({ position, rotation = 0 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.44, 0]} castShadow>
        <boxGeometry args={[0.46, 0.06, 0.44]} />
        <meshStandardMaterial color="#1e3a5f" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.68, -0.18]} castShadow>
        <boxGeometry args={[0.44, 0.44, 0.06]} />
        <meshStandardMaterial color="#254e7a" roughness={0.75} />
      </mesh>
      {[
        [-0.18, 0.21, -0.18],
        [0.18, 0.21, -0.18],
        [-0.18, 0.21, 0.18],
        [0.18, 0.21, 0.18],
      ].map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.04, 0.42, 0.04]} />
          <meshStandardMaterial color="#1f2937" metalness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Decorative 3D view for Staff Lounge (Faculty).
 * - Furniture is decorative and NOT counted as equipment/assets.
 * - Shows "No attendance data" (never student attendance or invented staff names).
 * - Lists ONLY real equipment rows assigned to this room in PostgreSQL.
 */
export default function StaffLounge3DView({
  roomName = 'Staff Lounge',
  capacity = 20,
  equipment = [],
}) {
  const controlsRef = useRef();
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [fps, setFps] = useState(null);
  const triggerRotate = (action) => setRotateSignal({ id: Date.now() + Math.random(), action });

  const realEquipment = Array.isArray(equipment) ? equipment : [];
  // Dynamic seat breakdown matching DB capacity:
  // Sofa area (up to 6) + round meeting table (up to 6) + staff workstations (remaining)
  const sofaSeats = Math.min(6, capacity);
  const meetingSeats = Math.min(6, Math.max(0, capacity - sofaSeats));
  const workstationSeats = Math.max(0, capacity - sofaSeats - meetingSeats);

  return (
    <div className="dt3d-shell">
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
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
              Occupancy: <strong>No attendance data</strong>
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

      <div className="dt3d-stage-grid">
        <div className="dt3d-canvas-wrap">
          <div className="dt3d-floating-hint">
            Decorative furniture is not counted as assets · Drag to orbit 360°
          </div>

          <Canvas
            shadows
            dpr={[1, 2]}
            gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.98 }}
            camera={{ position: [6.2, 6.2, 8.8], fov: 42 }}
          >
            <color attach="background" args={['#eef2f7']} />
            <StaffLoungeRealisticScene
              onSelectSeat={setSelectedSeat}
              onFps={setFps}
            />

            <SharedOrbitRig
              controlsRef={controlsRef}
              defaultPosition={[6.2, 6.2, 8.8]}
              defaultTarget={[0, 0.5, 0]}
              minDistance={3.2}
              maxDistance={26}
              autoRotate={autoRotate}
              rotateSignal={rotateSignal}
              onUserInteract={() => setAutoRotate(false)}
            />
          </Canvas>
        </div>

        <aside className="dt3d-side-panel">
          <div className="dt3d-panel-eyebrow">Staff Lounge (Faculty)</div>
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
            <div className="dt3d-detail-row">
              <span>Layout breakdown</span>
              <span style={{ fontSize: 11.5, color: '#334155' }}>
                Sofas: 6 · Round table: 6 · Café tables: 8
              </span>
            </div>
            {selectedSeat && (
              <div className="dt3d-detail-row">
                <span>Selected seat</span>
                <strong>{selectedSeat}</strong>
              </div>
            )}
          </div>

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
