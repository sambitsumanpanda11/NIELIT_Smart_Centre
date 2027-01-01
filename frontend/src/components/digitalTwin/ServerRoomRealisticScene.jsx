import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { ContactShadows, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import RealisticRoomShell from './RealisticRoomShell';

const EXTINGUISHER_URL = '/models/korean_fire_extinguisher_01/korean_fire_extinguisher_01_1k.gltf';
useGLTF.preload(EXTINGUISHER_URL);

function makeRaisedFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d8dee8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.fillStyle = 'rgba(15,23,42,0.06)';
  ctx.fillRect(8, 8, 240, 240);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 11);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeExitTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#15803d';
  ctx.fillRect(0, 0, 256, 80);
  ctx.strokeStyle = '#dcfce7';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 246, 70);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('EXIT', 70, 54);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function BlinkingLed({ position, color = '#22c55e', phase = 0 }) {
  const matRef = useRef();
  useFrame(({ clock }) => {
    if (!matRef.current) return;
    const pulse = Math.sin(clock.elapsedTime * 3.8 + phase) * 0.5 + 0.5;
    matRef.current.emissiveIntensity = 0.25 + pulse * 0.95;
  });
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.014, 8, 8]} />
      <meshStandardMaterial ref={matRef} color={color} emissive={color} emissiveIntensity={0.8} />
    </mesh>
  );
}

function DetailedServerRack({ rack, items = [], selectedId, onSelectDevice, onSelectRack, phaseOffset = 0 }) {
  const rackW = 0.82;
  const rackH = 2.15;
  const rackD = 1.02;
  const unitH = 0.044;

  // Determine illustrative slots (switches, patch panels, firewall, router, servers)
  const illustrativeUnits = [
    { u: 40, h: 1, type: 'patch', color: '#334155', led: '#38bdf8' },
    { u: 38, h: 1, type: 'switch', color: '#1e293b', led: '#22c55e' },
    { u: 36, h: 1, type: 'router', color: '#0f172a', led: '#38bdf8' },
    { u: 34, h: 1, type: 'firewall', color: '#7f1d1d', led: '#f59e0b' },
    { u: 26, h: 2, type: 'server', color: '#1e293b', led: '#22c55e' },
    { u: 22, h: 2, type: 'server', color: '#1e293b', led: '#22c55e' },
    { u: 16, h: 2, type: 'server', color: '#1e293b', led: '#22c55e' },
    { u: 10, h: 2, type: 'server', color: '#1e293b', led: '#22c55e' },
  ];

  return (
    <group
      position={[rack.x, 0, rack.z]}
      onClick={(e) => {
        e.stopPropagation();
        onSelectRack?.(rack);
      }}
    >
      {/* Solid dark steel rack enclosure */}
      <mesh position={[0, rackH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[rackW, rackH, rackD]} />
        <meshStandardMaterial color="#111827" metalness={0.55} roughness={0.42} />
      </mesh>
      {/* Perforated / glass front door trim */}
      <mesh position={[0, rackH / 2, rackD / 2 + 0.008]}>
        <boxGeometry args={[rackW - 0.08, rackH - 0.08, 0.012]} />
        <meshPhysicalMaterial color="#1e293b" transparent opacity={0.35} roughness={0.2} />
      </mesh>

      {/* Illustrative mounted hardware blades (never counted as DB stock) */}
      {illustrativeUnits.map((u, idx) => {
        const y = 0.08 + (u.u - 1 + u.h / 2) * unitH;
        return (
          <group key={idx} position={[0, y, rackD / 2 + 0.014]}>
            <mesh>
              <boxGeometry args={[rackW - 0.12, u.h * unitH - 0.006, 0.015]} />
              <meshStandardMaterial color={u.color} metalness={0.5} roughness={0.36} />
            </mesh>
            {/* Switch port dots / drive bay handles */}
            {u.type === 'switch' || u.type === 'patch' ? (
              [-0.24, -0.14, -0.04, 0.06, 0.16, 0.26].map((px, pi) => (
                <mesh key={pi} position={[px, 0, 0.009]}>
                  <boxGeometry args={[0.045, 0.018, 0.004]} />
                  <meshStandardMaterial color={u.type === 'patch' ? '#64748b' : '#0284c7'} />
                </mesh>
              ))
            ) : (
              <mesh position={[-0.14, 0, 0.009]}>
                <boxGeometry args={[0.32, 0.014, 0.004]} />
                <meshStandardMaterial color="#475569" />
              </mesh>
            )}
            <BlinkingLed position={[0.3, 0, 0.012]} color={u.led} phase={phaseOffset + idx * 1.1} />
          </group>
        );
      })}

      {/* Real DB equipment mounted at actual U position */}
      {items.map((item) => {
        const uStart = Number(item.u_start);
        const uHeight = Number(item.u_height);
        const y = 0.08 + (uStart - 1 + uHeight / 2) * unitH;
        const st = String(item.status || '').toLowerCase();
        const ledColor = st.includes('fault') ? '#dc2626' : st.includes('maint') ? '#f59e0b' : '#22c55e';
        const isSel = selectedId === item.id;
        return (
          <group
            key={item.id}
            position={[0, y, rackD / 2 + 0.024]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectDevice?.(item);
            }}
          >
            <mesh>
              <boxGeometry args={[rackW - 0.1, Math.max(0.036, uHeight * unitH - 0.005), 0.022]} />
              <meshStandardMaterial color={isSel ? '#2563eb' : '#0f172a'} metalness={0.5} roughness={0.35} />
            </mesh>
            <BlinkingLed position={[0.31, 0, 0.016]} color={ledColor} phase={phaseOffset + item.id} />
          </group>
        );
      })}
    </group>
  );
}

function FireExtinguisher({ position }) {
  const { scene } = useGLTF(EXTINGUISHER_URL);
  const { cloned, offsetY, scale } = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((ch) => {
      if (ch.isMesh) {
        ch.castShadow = true;
        ch.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(copy);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = size.y > 0.001 ? 0.58 / size.y : 1;
    return { cloned: copy, offsetY: -box.min.y * s, scale: s };
  }, [scene]);
  return (
    <group position={[position[0], position[1] + offsetY, position[2]]}>
      <primitive object={cloned} scale={scale} />
    </group>
  );
}

export default function ServerRoomRealisticScene({
  config,
  rackGroups,
  selectedId,
  onSelectDevice,
  onSelectDeviceInfo,
  showCeiling = false,
  onFps = null,
}) {
  const floorTex = useMemo(() => makeRaisedFloorTexture(), []);
  const exitTex = useMemo(() => makeExitTex(), []);
  const cracGeom = useMemo(() => new RoundedBoxGeometry(0.92, 2.05, 1.35, 3, 0.03), []);
  const upsGeom = useMemo(() => new RoundedBoxGeometry(0.9, 1.65, 0.95, 3, 0.03), []);

  useEffect(() => () => {
    floorTex.dispose();
    exitTex.dispose();
    cracGeom.dispose();
    upsGeom.dispose();
  }, [floorTex, exitTex, cracGeom, upsGeom]);

  return (
    <Suspense fallback={null}>
      <directionalLight
        position={[8, 12, 8]}
        color="#eef6ff"
        intensity={0.95}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-bias={-0.0004}
      />

      <RealisticRoomShell
        width={config.width}
        depth={config.depth}
        height={config.height}
        floorStyle="wood"
        showCeiling={showCeiling}
        showFans={false}
        hideDefaultDoorAndWindows
        onFps={onFps}
      />

      {/* Raised floor tile overlay */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]} receiveShadow>
        <planeGeometry args={[config.width - 0.1, config.depth - 0.1]} />
        <meshStandardMaterial map={floorTex} roughness={0.65} metalness={0.18} />
      </mesh>
      <ContactShadows position={[0, 0.012, 0]} opacity={0.34} scale={14} blur={2.1} far={4} />

      {/* 4 Server Racks (RACK-A..RACK-D) */}
      {config.racks.map((rack, idx) => (
        <DetailedServerRack
          key={rack.code}
          rack={rack}
          items={rackGroups.groups[rack.code] || []}
          selectedId={selectedId}
          onSelectDevice={onSelectDevice}
          onSelectRack={(r) => onSelectDeviceInfo?.({ title: r.label, subtitle: `Rack ${r.code} · Active (Illustrative)` })}
          phaseOffset={idx * 1.4}
        />
      ))}

      {/* Unassigned real DB items on staging shelf */}
      {rackGroups.unassigned.map((item, idx) => {
        const st = String(item.status || '').toLowerCase();
        const col = st.includes('fault') ? '#dc2626' : st.includes('maint') ? '#f59e0b' : '#22c55e';
        return (
          <group
            key={item.id}
            position={[-2.0 + idx * 1.05, 0.25, 2.2]}
            onClick={(e) => { e.stopPropagation(); onSelectDevice?.(item); }}
          >
            <mesh castShadow><boxGeometry args={[0.7, 0.16, 0.7]} /><meshStandardMaterial color={selectedId === item.id ? '#2563eb' : '#334155'} roughness={0.44} /></mesh>
            <BlinkingLed position={[0.24, 0.02, 0.36]} color={col} phase={idx} />
          </group>
        );
      })}

      {/* 2 Precision AC (CRAC) units */}
      {config.cracUnits.map((u) => (
        <group
          key={u.id}
          position={[u.x, 0, u.z]}
          onClick={(e) => { e.stopPropagation(); onSelectDeviceInfo?.({ title: u.label, subtitle: `${u.id} · Running (Simulated)` }); }}
        >
          <mesh geometry={cracGeom} position={[0, 1.025, 0]} castShadow receiveShadow>
            <meshStandardMaterial color="#e2e8f0" roughness={0.38} metalness={0.2} />
          </mesh>
          <mesh position={[-0.468, 1.45, 0]}><boxGeometry args={[0.02, 0.65, 1.05]} /><meshStandardMaterial color="#334155" roughness={0.5} /></mesh>
          <BlinkingLed position={[-0.47, 1.85, 0.4]} color="#38bdf8" phase={0.7} />
        </group>
      ))}

      {/* Online UPS with Battery Bank */}
      <group
        position={[config.ups.x, 0, config.ups.z]}
        onClick={(e) => { e.stopPropagation(); onSelectDeviceInfo?.({ title: config.ups.label, subtitle: `Load ${config.simulatedTelemetry.upsLoadPct}% (Simulated)` }); }}
      >
        <mesh geometry={upsGeom} position={[0, 0.825, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#1e293b" metalness={0.45} roughness={0.4} />
        </mesh>
        <mesh position={[-0.458, 1.32, 0]}><boxGeometry args={[0.018, 0.16, 0.42]} /><meshStandardMaterial color="#0284c7" emissive="#0284c7" emissiveIntensity={0.45} /></mesh>
        <BlinkingLed position={[-0.46, 1.32, 0.28]} color="#22c55e" phase={2.1} />
      </group>

      {/* FM-200 Clean Agent Fire Suppression Cylinder + Portable Extinguisher */}
      <group
        position={[config.suppressionCylinder.x, 0, config.suppressionCylinder.z]}
        onClick={(e) => { e.stopPropagation(); onSelectDeviceInfo?.({ title: config.suppressionCylinder.label, subtitle: 'Clean-Agent Cylinder · Standby (Illustrative)' }); }}
      >
        <mesh position={[0, 0.78, 0]} castShadow><cylinderGeometry args={[0.2, 0.2, 1.56, 20]} /><meshStandardMaterial color="#b91c1c" metalness={0.35} roughness={0.32} /></mesh>
        <mesh position={[0, 1.62, 0]}><cylinderGeometry args={[0.06, 0.08, 0.16, 12]} /><meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} /></mesh>
      </group>
      <FireExtinguisher position={[-3.35, 0, 2.75]} />

      {/* Overhead Cable Trays (mounted from ceiling rods when ceiling visible) */}
      {showCeiling && (
        <group>
          <mesh position={[0, config.height - 0.55, -0.9]}><boxGeometry args={[6.2, 0.06, 0.44]} /><meshStandardMaterial color="#64748b" metalness={0.65} /></mesh>
          {[-2.4, 0, 2.4].map((x) => (
            <mesh key={x} position={[x, config.height - 0.28, -0.9]}><cylinderGeometry args={[0.018, 0.018, 0.54, 6]} /><meshStandardMaterial color="#475569" metalness={0.7} /></mesh>
          ))}
          {/* Smoke Detector mounted flush on ceiling */}
          <mesh position={[0, config.height - 0.03, 1.2]}><cylinderGeometry args={[0.1, 0.12, 0.05, 16]} /><meshStandardMaterial color="#f8fafc" roughness={0.38} /></mesh>
          <BlinkingLed position={[0, config.height - 0.06, 1.2]} color="#ef4444" phase={4.2} />
        </group>
      )}

      {/* Temperature & Humidity Wall Sensor */}
      <group position={[config.sensorWall.x, config.sensorWall.y, config.sensorWall.z]}>
        <mesh><boxGeometry args={[0.05, 0.2, 0.14]} /><meshStandardMaterial color="#f8fafc" roughness={0.35} /></mesh>
        <mesh position={[0.028, 0.02, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[0.1, 0.08]} /><meshStandardMaterial color="#0284c7" emissive="#0284c7" emissiveIntensity={0.35} /></mesh>
      </group>

      {/* Corner CCTV Dome Camera */}
      <group position={[config.cctv.x, config.cctv.y, config.cctv.z]}>
        <mesh><cylinderGeometry args={[0.09, 0.1, 0.06, 14]} /><meshStandardMaterial color="#f1f5f9" /></mesh>
        <mesh position={[0, -0.05, 0]}><sphereGeometry args={[0.075, 12, 12]} /><meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.3} /></mesh>
      </group>

      {/* Access-Controlled Door with RFID Keypad & EXIT Sign */}
      <group position={[config.door.x, config.door.height / 2, config.door.z]}>
        <mesh><boxGeometry args={[config.door.width + 0.14, config.door.height + 0.1, 0.1]} /><meshStandardMaterial color="#334155" roughness={0.44} /></mesh>
        <mesh position={[0, -0.03, 0.02]}><boxGeometry args={[config.door.width, config.door.height - 0.06, 0.08]} /><meshStandardMaterial color="#475569" metalness={0.35} roughness={0.48} /></mesh>
        {/* RFID Card Reader */}
        <mesh position={[config.door.width / 2 + 0.22, 0.05, 0.06]}><boxGeometry args={[0.1, 0.16, 0.04]} /><meshStandardMaterial color="#0f172a" /></mesh>
        <BlinkingLed position={[config.door.width / 2 + 0.22, 0.1, 0.086]} color="#22c55e" phase={1.5} />
        {/* Illuminated EXIT Sign */}
        <mesh position={[0, config.door.height / 2 + 0.26, 0.04]}><boxGeometry args={[0.66, 0.2, 0.05]} /><meshStandardMaterial color="#1e293b" /></mesh>
        <mesh position={[0, config.door.height / 2 + 0.26, 0.068]}><planeGeometry args={[0.6, 0.16]} /><meshStandardMaterial map={exitTex} emissive="#22c55e" emissiveMap={exitTex} emissiveIntensity={0.65} /></mesh>
      </group>
    </Suspense>
  );
}
