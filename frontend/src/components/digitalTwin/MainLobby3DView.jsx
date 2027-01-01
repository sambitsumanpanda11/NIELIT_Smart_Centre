import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import LobbyRealisticScene from './LobbyRealisticScene';
import './RoomDigitalTwin3D.css';

function LobbyPresetController({ preset, controlsRef }) {
  const { camera } = useThree();
  const targetPos = useRef(null);
  const targetLook = useRef(null);

  useEffect(() => {
    if (preset === 'eye') {
      targetPos.current = new THREE.Vector3(0.05, 1.6, 3.25);
      targetLook.current = new THREE.Vector3(-0.35, 1.32, -3.5);
    } else if (preset === 'reception') {
      targetPos.current = new THREE.Vector3(-0.4, 1.85, 1.35);
      targetLook.current = new THREE.Vector3(-3.3, 1.05, -1.4);
    } else if (preset === 'waiting') {
      targetPos.current = new THREE.Vector3(1.1, 1.9, 1.8);
      targetLook.current = new THREE.Vector3(4.5, 0.7, 0.05);
    } else if (preset === 'top') {
      targetPos.current = new THREE.Vector3(0, 13.5, 0.01);
      targetLook.current = new THREE.Vector3(0, 0, 0);
    } else {
      targetPos.current = new THREE.Vector3(5.5, 5.8, 8.6);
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
      <mesh position={[0, 0.24, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.15, 0.48, 12]} />
        <meshStandardMaterial color="#b45309" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.65, 0]} castShadow>
        <dodecahedronGeometry args={[0.28, 1]} />
        <meshStandardMaterial color="#15803d" roughness={0.75} />
      </mesh>
    </group>
  );
}

function getDirectionArrow(lobbyRect, targetRoom) {
  const lx = lobbyRect?.x ?? null;
  const ly = lobbyRect?.y ?? null;
  const lw = lobbyRect?.w ?? 0;
  const lh = lobbyRect?.h ?? 0;
  if (lx == null || ly == null) return '';

  const tx = Number(targetRoom?.map_x);
  const ty = Number(targetRoom?.map_y);
  const tw = Number(targetRoom?.map_width);
  const th = Number(targetRoom?.map_height);
  if (!Number.isFinite(tx) || !Number.isFinite(ty) || tw <= 0 || th <= 0) {
    return '';
  }

  const dx = tx + tw / 2 - (lx + lw / 2);
  const dy = ty + th / 2 - (ly + lh / 2);
  if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return '';

  const horizontal = dx > 20 ? 1 : dx < -20 ? -1 : 0;
  const vertical = dy > 20 ? 1 : dy < -20 ? -1 : 0;
  if (horizontal === -1 && vertical === -1) return '↖';
  if (horizontal === 0 && vertical === -1) return '↑';
  if (horizontal === 1 && vertical === -1) return '↗';
  if (horizontal === -1 && vertical === 0) return '←';
  if (horizontal === 1 && vertical === 0) return '→';
  if (horizontal === -1 && vertical === 1) return '↙';
  if (horizontal === 0 && vertical === 1) return '↓';
  if (horizontal === 1 && vertical === 1) return '↘';
  return '';
}

/**
 * Decorative 3D view for Main Lobby (Entrance) — passage area.
 * - Furniture is decorative and NOT counted as equipment/assets.
 * - Entry/exit shows "No entry data" (never reuses classroom punches or shows "0 / capacity").
 * - Directory lists ONLY active, map-visible rooms from PostgreSQL with arrows derived
 *   strictly from their map coordinates (omits arrow if direction cannot be worked out).
 */
export default function MainLobby3DView({
  roomName = 'Main Lobby',
  lobbyRect = null,
  allRooms = [],
  equipment = [],
}) {
  const controlsRef = useRef();
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const [preset, setPreset] = useState('overview');
  const [fps, setFps] = useState(null);
  const triggerRotate = (action) => setRotateSignal({ id: Date.now() + Math.random(), action });

  const realEquipment = Array.isArray(equipment) ? equipment : [];

  const directoryEntries = useMemo(() => {
    return (Array.isArray(allRooms) ? allRooms : [])
      .filter((r) => {
        if (!r) return false;
        const isActive = String(r.status || 'Active').trim().toLowerCase() === 'active';
        const isVisible = r.map_visible !== false;
        const isLobby = String(r.room_type || '').trim().toLowerCase() === 'lobby';
        return isActive && isVisible && !isLobby;
      })
      .map((r) => ({
        id: r.id,
        code: r.room_number || r.code || '',
        name: r.room_name || r.name || '',
        arrow: getDirectionArrow(lobbyRect, r),
      }));
  }, [allRooms, lobbyRect]);

  return (
    <div className="dt3d-shell">
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
          <div className="dt3d-preset-group">
            {[
              ['overview', 'Overview'],
              ['eye', 'Eye-Level Inside'],
              ['reception', 'Reception'],
              ['waiting', 'Waiting Area'],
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
              Gate Entry / Exit: <strong>No entry data</strong>
            </span>
            <span className="dt3d-legend-item">
              Directory rooms: <strong>{directoryEntries.length}</strong>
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
            Clear central walking path · Decorative furniture is not counted as assets · Drag to orbit 360°
          </div>

          <Canvas
            shadows
            dpr={[1, 2]}
            gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
            camera={{ position: [5.5, 5.8, 8.6], fov: 42 }}
          >
            <color attach="background" args={['#eef2f7']} />
            <LobbyRealisticScene
              directoryEntries={directoryEntries}
              showCeiling={preset === 'eye'}
              onFps={setFps}
            />

            <SharedOrbitRig
              controlsRef={controlsRef}
              defaultPosition={[5.5, 5.8, 8.6]}
              defaultTarget={[0, 0.4, 0]}
              minDistance={2.2}
              maxDistance={24}
              autoRotate={autoRotate}
              rotateSignal={rotateSignal}
              onUserInteract={() => setAutoRotate(false)}
            />
            <LobbyPresetController preset={preset} controlsRef={controlsRef} />
          </Canvas>
        </div>

        <aside className="dt3d-side-panel">
          <div className="dt3d-panel-eyebrow">Main Lobby (Entrance)</div>
          <h3 className="dt3d-panel-title">{roomName}</h3>
          <div className="dt3d-detail-list">
            <div className="dt3d-detail-row">
              <span>Gate Entry / Exit</span>
              <strong style={{ color: '#64748b' }}>No entry data</strong>
            </div>
          </div>

          <div className="dt3d-panel-eyebrow" style={{ marginTop: 10 }}>
            Campus Directory ({directoryEntries.length})
          </div>
          <div className="dt3d-detail-list">
            {directoryEntries.length === 0 ? (
              <div className="dt3d-detail-row">
                <strong>No active visible rooms.</strong>
              </div>
            ) : (
              directoryEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="dt3d-detail-row"
                  style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <span>
                    <strong style={{ color: '#0f172a' }}>{entry.name}</strong> ({entry.code})
                  </span>
                  {entry.arrow && (
                    <strong style={{ color: '#0284c7', fontSize: 15 }}>{entry.arrow}</strong>
                  )}
                </div>
              ))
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
