import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { ContactShadows, Text } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import RealisticRoomShell from './RealisticRoomShell';

function makeIotWhiteboardTexture() {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 384;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 768, 384);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('IoT Architecture (Illustrative)', 32, 48);

  const boxes = [
    { x: 42, y: 120, w: 145, h: 110, bg: '#dbeafe', bd: '#2563eb', t1: 'SENSORS', t2: 'Temp · Motion' },
    { x: 228, y: 120, w: 145, h: 110, bg: '#dcfce7', bd: '#16a34a', t1: 'ESP32 / MCU', t2: 'GPIO · Wi-Fi' },
    { x: 414, y: 120, w: 145, h: 110, bg: '#fef3c7', bd: '#d97706', t1: 'MQTT', t2: 'Broker / API' },
    { x: 600, y: 120, w: 132, h: 110, bg: '#ede9fe', bd: '#7c3aed', t1: 'DASHBOARD', t2: 'Analytics UI' },
  ];
  boxes.forEach((b, idx) => {
    ctx.fillStyle = b.bg;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = b.bd;
    ctx.lineWidth = 4;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(b.t1, b.x + 14, b.y + 46);
    ctx.fillStyle = '#334155';
    ctx.font = '13px sans-serif';
    ctx.fillText(b.t2, b.x + 14, b.y + 76);
    if (idx < boxes.length - 1) {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      const ax = b.x + b.w + 4;
      const ay = b.y + b.h / 2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + 32, ay);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax + 24, ay - 8);
      ctx.lineTo(ax + 34, ay);
      ctx.lineTo(ax + 24, ay + 8);
      ctx.stroke();
    }
  });
  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  ctx.fillText('Simplified block diagram — not connected to live hardware', 32, 336);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePegboardTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#475569';
  for (let y = 16; y < 256; y += 20) {
    for (let x = 16; x < 512; x += 20) {
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDrawerLabelsTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 512, 512);
  const labels = [
    ['ESP32', 'ARDUINO', 'RPI', 'WIRE'],
    ['RES', 'CAP', 'LED', 'DIODE'],
    ['SENS', 'RELAY', 'OLED', 'BTN'],
    ['HDR', 'IC', 'BREAD', 'FUSE'],
    ['BOLT', 'NUT', 'STAND', 'HEAT'],
    ['TAPE', 'ZIP', 'USB', 'MISC'],
  ];
  const cw = 120;
  const ch = 78;
  labels.forEach((row, r) => {
    row.forEach((lbl, col) => {
      const x = 8 + col * 126;
      const y = 8 + r * 84;
      ctx.fillStyle = r % 2 === 0 ? '#0284c7' : '#64748b';
      ctx.fillRect(x, y, cw, ch);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 14, y + 14, cw - 28, 22);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(lbl, x + 22, y + 30);
      // Pull lip
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 30, y + 50, cw - 60, 12);
    });
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLaptopScreenTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(10, 10, 236, 22);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('IoT Bench · Illustrative', 18, 25);
  ctx.fillStyle = '#64748b';
  ctx.font = '11px sans-serif';
  ctx.fillText('No live device reading', 18, 72);
  ctx.fillStyle = '#334155';
  for (let i = 0; i < 3; i += 1) {
    ctx.fillRect(18, 92 + i * 16, 140 + (i % 2) * 50, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMultimeterScreenTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9ca38c';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#374151';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('-- --', 22, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Instanced ergonomic lab stools for all seats (stays well above 30 FPS).
 * Preserves per-seat occupied/vacant colour (approximate).
 */
function InstancedLabStools({ benchLayout }) {
  const baseRef = useRef();
  const postRef = useRef();
  const ringRef = useRef();
  const seatRef = useRef();
  const backRef = useRef();

  const seats = useMemo(() => {
    const out = [];
    benchLayout.forEach(({ bench, position, occupiedSlots }) => {
      const benchLen = Math.max(1.8, bench.seatCount * 0.62 + 0.35);
      const benchDepth = 1.05;
      const span = benchLen - 0.55;
      for (let i = 0; i < bench.seatCount; i += 1) {
        const sx = bench.seatCount === 1 ? 0 : -span / 2 + (span * i) / (bench.seatCount - 1);
        out.push({
          x: position[0] + sx,
          z: position[2] + benchDepth / 2 + 0.42,
          occupied: occupiedSlots.has(i),
        });
      }
    });
    return out;
  }, [benchLayout]);

  const geoms = useMemo(() => ({
    base: new THREE.CylinderGeometry(0.24, 0.27, 0.04, 10),
    post: new THREE.CylinderGeometry(0.028, 0.036, 0.48, 10),
    ring: new THREE.TorusGeometry(0.18, 0.014, 8, 18),
    seat: new RoundedBoxGeometry(0.38, 0.075, 0.36, 2, 0.025),
    back: new RoundedBoxGeometry(0.35, 0.25, 0.055, 2, 0.02),
  }), []);

  useEffect(() => () => {
    Object.values(geoms).forEach((g) => g.dispose());
  }, [geoms]);

  useEffect(() => {
    if (!seats.length) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    seats.forEach((s, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(s.x, 0.02, s.z);
      dummy.updateMatrix();
      baseRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 0.27, s.z);
      dummy.updateMatrix();
      postRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 0.19, s.z);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      ringRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.rotation.set(0, 0, 0);
      dummy.position.set(s.x, 0.51, s.z);
      dummy.updateMatrix();
      seatRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 0.72, s.z + 0.17);
      dummy.rotation.set(0.1, 0, 0);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(i, dummy.matrix);

      color.set(s.occupied ? '#dc2626' : '#16a34a');
      seatRef.current?.setColorAt(i, color);
      backRef.current?.setColorAt(i, color);
    });
    [baseRef, postRef, ringRef, seatRef, backRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
    if (seatRef.current?.instanceColor) seatRef.current.instanceColor.needsUpdate = true;
    if (backRef.current?.instanceColor) backRef.current.instanceColor.needsUpdate = true;
  }, [seats]);

  if (!seats.length) return null;

  return (
    <group>
      <instancedMesh ref={baseRef} args={[geoms.base, null, seats.length]} receiveShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.68} roughness={0.35} />
      </instancedMesh>
      <instancedMesh ref={postRef} args={[geoms.post, null, seats.length]} castShadow>
        <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.28} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[geoms.ring, null, seats.length]}>
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
      </instancedMesh>
      <instancedMesh ref={seatRef} args={[geoms.seat, null, seats.length]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={backRef} args={[geoms.back, null, seats.length]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.78} />
      </instancedMesh>
    </group>
  );
}

function DetailedBench({ bench, position, selected, onSelect, shared }) {
  const benchLen = Math.max(1.8, bench.seatCount * 0.62 + 0.35);
  const benchDepth = 1.05;

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(bench);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Sturdy steel H-frame legs + rubber feet + cross brace */}
      {[-benchLen / 2 + 0.14, benchLen / 2 - 0.14].map((lx, i) => (
        <group key={i} position={[lx, 0, 0]}>
          {[-benchDepth / 2 + 0.12, benchDepth / 2 - 0.12].map((lz, j) => (
            <group key={j} position={[0, 0, lz]}>
              <mesh position={[0, 0.015, 0]}>
                <cylinderGeometry args={[0.04, 0.045, 0.03, 10]} />
                <meshStandardMaterial color="#0f172a" roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.39, 0]} castShadow>
                <boxGeometry args={[0.06, 0.74, 0.06]} />
                <meshStandardMaterial color="#334155" metalness={0.62} roughness={0.36} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 0.24, 0]}>
            <boxGeometry args={[0.045, 0.045, benchDepth - 0.24]} />
            <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.36} />
          </mesh>
        </group>
      ))}
      {/* Lower steel shelf */}
      <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
        <boxGeometry args={[benchLen - 0.32, 0.03, benchDepth - 0.32]} />
        <meshStandardMaterial color="#475569" metalness={0.45} roughness={0.48} />
      </mesh>

      {/* Rounded butcher-block tabletop */}
      <mesh geometry={shared.topGeom} position={[0, 0.78, 0]} scale={[benchLen / 3.45, 1, 1]} castShadow receiveShadow>
        <meshStandardMaterial color={selected ? '#dbeafe' : '#d4a872'} roughness={0.48} />
      </mesh>

      {/* Teal ESD mat */}
      <mesh geometry={shared.matGeom} position={[0, 0.822, 0.06]} scale={[(benchLen - 0.3) / 3.15, 1, 1]} receiveShadow>
        <meshStandardMaterial color={selected ? '#2563eb' : '#0f766e'} roughness={0.78} />
      </mesh>

      {/* Power strip running along back edge */}
      <group position={[0, 0.845, -benchDepth / 2 + 0.1]}>
        <mesh castShadow>
          <boxGeometry args={[benchLen - 0.5, 0.045, 0.085]} />
          <meshStandardMaterial color="#1e293b" roughness={0.42} />
        </mesh>
        {[-0.95, -0.48, 0, 0.48, 0.95].map((ox, k) => (
          <mesh key={k} position={[ox, 0.025, 0]}>
            <boxGeometry args={[0.09, 0.008, 0.048]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.5} />
          </mesh>
        ))}
        <mesh position={[-benchLen / 2 + 0.36, 0.026, 0]}>
          <boxGeometry args={[0.05, 0.012, 0.035]} />
          <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={0.6} />
        </mesh>
      </group>

      {/* ILLUSTRATIVE KIT: ESP32 dev board with RF can, pin headers & USB port */}
      <group position={[-0.95, 0.838, 0.06]}>
        <mesh castShadow><boxGeometry args={[0.14, 0.014, 0.24]} /><meshStandardMaterial color="#0f172a" roughness={0.4} /></mesh>
        <mesh position={[0, 0.014, -0.04]}><boxGeometry args={[0.08, 0.016, 0.09]} /><meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} /></mesh>
        <mesh position={[0, 0.012, 0.11]}><boxGeometry args={[0.04, 0.014, 0.032]} /><meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} /></mesh>
        {[-0.058, 0.058].map((px, pi) => (
          <mesh key={pi} position={[px, 0.015, 0]}><boxGeometry args={[0.01, 0.02, 0.19]} /><meshStandardMaterial color="#eab308" metalness={0.8} roughness={0.3} /></mesh>
        ))}
      </group>

      {/* ILLUSTRATIVE KIT: Solderless breadboard + coloured jumper wires + sensor */}
      <group position={[-0.58, 0.838, 0.06]}>
        <mesh castShadow><boxGeometry args={[0.26, 0.018, 0.16]} /><meshStandardMaterial color="#f8fafc" roughness={0.45} /></mesh>
        <mesh position={[0, 0.01, -0.068]}><boxGeometry args={[0.24, 0.003, 0.008]} /><meshStandardMaterial color="#dc2626" /></mesh>
        <mesh position={[0, 0.01, 0.068]}><boxGeometry args={[0.24, 0.003, 0.008]} /><meshStandardMaterial color="#2563eb" /></mesh>
        {/* Jumper wire arches */}
        {[
          { z: -0.03, color: '#ef4444' },
          { z: 0, color: '#eab308' },
          { z: 0.03, color: '#22c55e' },
        ].map((w, wi) => (
          <mesh key={wi} position={[-0.14, 0.035, w.z]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.06, 0.006, 6, 12, Math.PI]} />
            <meshStandardMaterial color={w.color} roughness={0.4} />
          </mesh>
        ))}
      </group>
      {/* Ultrasonic sensor silhouette */}
      <group position={[-0.56, 0.845, -0.14]}>
        <mesh><boxGeometry args={[0.12, 0.055, 0.018]} /><meshStandardMaterial color="#0284c7" roughness={0.42} /></mesh>
        {[-0.032, 0.032].map((ex, ei) => (
          <mesh key={ei} position={[ex, 0, 0.016]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.024, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
          </mesh>
        ))}
      </group>

      {/* ILLUSTRATIVE KIT: Laptop */}
      <group position={[0.2, 0.835, 0.04]}>
        <mesh castShadow><boxGeometry args={[0.48, 0.022, 0.34]} /><meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.32} /></mesh>
        <group position={[0, 0.01, -0.16]} rotation={[-0.32, 0, 0]}>
          <mesh position={[0, 0.16, 0]} castShadow><boxGeometry args={[0.48, 0.32, 0.016]} /><meshStandardMaterial color="#334155" metalness={0.55} roughness={0.34} /></mesh>
          <mesh position={[0, 0.16, 0.01]}><planeGeometry args={[0.44, 0.28]} /><meshStandardMaterial map={shared.laptopTex} roughness={0.25} /></mesh>
        </group>
      </group>

      {/* ILLUSTRATIVE KIT: Digital Multimeter (no fake reading) */}
      <group position={[0.85, 0.845, 0.08]} rotation={[0, -0.22, 0]}>
        <mesh castShadow><boxGeometry args={[0.15, 0.032, 0.24]} /><meshStandardMaterial color="#eab308" roughness={0.45} /></mesh>
        <mesh position={[0, 0.018, -0.06]}><planeGeometry args={[0.1, 0.05]} /><meshStandardMaterial map={shared.dmmTex} roughness={0.4} /></mesh>
        <mesh position={[0, 0.022, 0.025]} rotation={[0, 0, 0]}>
          <cylinderGeometry args={[0.042, 0.042, 0.014, 14]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} />
        </mesh>
      </group>

      {/* ILLUSTRATIVE KIT: Soldering iron with weighted stand */}
      <group position={[1.18, 0.835, -0.08]}>
        <mesh castShadow><boxGeometry args={[0.14, 0.03, 0.18]} /><meshStandardMaterial color="#1e293b" roughness={0.45} /></mesh>
        <mesh position={[0, 0.09, -0.03]} rotation={[0.5, 0, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.14, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.14, 0.04]} rotation={[-1.05, 0, 0]}>
          <cylinderGeometry args={[0.016, 0.018, 0.16, 8]} />
          <meshStandardMaterial color="#0284c7" roughness={0.4} />
        </mesh>
      </group>

      <Text
        position={[0, 1.18, -0.35]}
        fontSize={0.18}
        color={selected ? '#1d4ed8' : '#1e293b'}
        anchorX="center"
        anchorY="middle"
      >
        {`${bench.label} (${bench.seatCount})`}
      </Text>
    </group>
  );
}

function Printer3DCorner({ position }) {
  return (
    <group position={position}>
      {/* Side table */}
      <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.05, 0.76, 0.85]} />
        <meshStandardMaterial color="#475569" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.12, 0.045, 0.92]} />
        <meshStandardMaterial color="#d4a872" roughness={0.45} />
      </mesh>
      {/* 3D printer gantry frame (illustrative) */}
      <group position={[0, 0.8, 0]}>
        <mesh position={[0, 0.03, 0]} castShadow><boxGeometry args={[0.58, 0.06, 0.54]} /><meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} /></mesh>
        {/* Heated bed */}
        <mesh position={[0, 0.075, 0]}><boxGeometry args={[0.38, 0.02, 0.38]} /><meshStandardMaterial color="#0f172a" roughness={0.35} /></mesh>
        {/* Vertical extrusions & crossbar */}
        {[-0.25, 0.25].map((x, i) => (
          <mesh key={i} position={[x, 0.34, -0.08]} castShadow><boxGeometry args={[0.045, 0.62, 0.045]} /><meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.32} /></mesh>
        ))}
        <mesh position={[0, 0.64, -0.08]}><boxGeometry args={[0.55, 0.045, 0.045]} /><meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.32} /></mesh>
        {/* X-axis rail & extruder */}
        <mesh position={[0, 0.36, -0.05]}><boxGeometry args={[0.5, 0.035, 0.035]} /><meshStandardMaterial color="#334155" metalness={0.6} /></mesh>
        <mesh position={[-0.04, 0.34, 0]}><boxGeometry args={[0.1, 0.12, 0.1]} /><meshStandardMaterial color="#2563eb" roughness={0.4} /></mesh>
        {/* Filament spool */}
        <mesh position={[0.26, 0.72, -0.08]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.1, 0.035, 10, 20]} />
          <meshStandardMaterial color="#f97316" roughness={0.48} />
        </mesh>
      </group>
      <Text position={[0, 1.88, 0]} fontSize={0.14} color="#334155" anchorX="center">
        3D Printer (Illustrative)
      </Text>
    </group>
  );
}

export default function IoTLabRealisticScene({
  benchLayout,
  selectedBench,
  onSelectBench,
  showCeiling = false,
  onFps = null,
}) {
  const shared = useMemo(() => ({
    topGeom: new RoundedBoxGeometry(3.45, 0.07, 1.05, 3, 0.02),
    matGeom: new RoundedBoxGeometry(3.15, 0.012, 0.72, 2, 0.006),
    wbTex: makeIotWhiteboardTexture(),
    pegTex: makePegboardTexture(),
    drawerTex: makeDrawerLabelsTexture(),
    laptopTex: makeLaptopScreenTexture(),
    dmmTex: makeMultimeterScreenTexture(),
  }), []);

  useEffect(() => () => {
    shared.topGeom.dispose();
    shared.matGeom.dispose();
    shared.wbTex.dispose();
    shared.pegTex.dispose();
    shared.drawerTex.dispose();
    shared.laptopTex.dispose();
    shared.dmmTex.dispose();
  }, [shared]);

  return (
    <Suspense fallback={null}>
      <directionalLight
        position={[9, 14, 10]}
        color="#fff2dc"
        intensity={0.95}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0004}
      />

      <RealisticRoomShell
        width={14.0}
        depth={11.5}
        height={3.4}
        floorStyle="wood"
        showCeiling={showCeiling}
        showFans={false}
        onFps={onFps}
      />

      <ContactShadows position={[0, 0.008, 0]} opacity={0.32} scale={18} blur={2.2} far={4} />

      {/* Component Drawer Cabinet with labelled drawers (back wall left) */}
      <group position={[-3.3, 0, -5.28]}>
        <mesh position={[0, 0.96, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.1, 1.92, 0.56]} />
          <meshStandardMaterial color="#334155" metalness={0.45} roughness={0.48} />
        </mesh>
        <mesh position={[0, 0.96, 0.285]}>
          <planeGeometry args={[1.98, 1.82]} />
          <meshStandardMaterial map={shared.drawerTex} roughness={0.55} />
        </mesh>
        <Text position={[0, 2.1, 0]} fontSize={0.14} color="#334155" anchorX="center">
          Component Cabinets (Illustrative)
        </Text>
      </group>

      {/* Pegboard Tool Wall (flush on back wall) */}
      <group position={[-0.6, 1.62, -5.64]}>
        <mesh castShadow><boxGeometry args={[2.2, 1.15, 0.04]} /><meshStandardMaterial color="#475569" roughness={0.5} /></mesh>
        <mesh position={[0, 0, 0.024]}><planeGeometry args={[2.08, 1.04]} /><meshStandardMaterial map={shared.pegTex} roughness={0.65} /></mesh>
        {/* Tool silhouettes */}
        {[-0.7, -0.35, 0, 0.35, 0.7].map((tx, i) => (
          <mesh key={i} position={[tx, 0.05, 0.045]}>
            <boxGeometry args={[0.06, 0.42 - (i % 2) * 0.1, 0.025]} />
            <meshStandardMaterial color={['#dc2626', '#2563eb', '#eab308', '#334155', '#f97316'][i]} roughness={0.4} />
          </mesh>
        ))}
      </group>

      {/* Whiteboard with IoT architecture diagram (flush on back wall) */}
      <group position={[2.65, 1.62, -5.64]}>
        <mesh castShadow><boxGeometry args={[3.2, 1.56, 0.045]} /><meshStandardMaterial color="#64748b" metalness={0.55} roughness={0.35} /></mesh>
        <mesh position={[0, 0, 0.026]}><planeGeometry args={[3.04, 1.42]} /><meshStandardMaterial map={shared.wbTex} roughness={0.3} /></mesh>
        {/* Marker tray */}
        <mesh position={[0, -0.78, 0.08]}><boxGeometry args={[2.2, 0.04, 0.1]} /><meshStandardMaterial color="#475569" metalness={0.6} /></mesh>
      </group>

      {/* 3D Printer corner */}
      <Printer3DCorner position={[5.45, 0, -4.15]} />

      {/* Soldering Area Bench (right wall, fume hood mounted on back vertical support frame so nothing floats) */}
      <group position={[5.75, 0, 0.85]}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow><boxGeometry args={[1.05, 0.84, 3.6]} /><meshStandardMaterial color="#334155" roughness={0.52} /></mesh>
        <mesh position={[0, 0.86, 0]} castShadow receiveShadow><boxGeometry args={[1.15, 0.05, 3.7]} /><meshStandardMaterial color="#cbd5e1" roughness={0.42} /></mesh>
        <mesh position={[-0.06, 0.892, 0]}><boxGeometry args={[0.88, 0.014, 3.35]} /><meshStandardMaterial color="#1e40af" roughness={0.78} /></mesh>
        {/* Wall-supported fume hood pillars + hood */}
        {[-1.5, 1.5].map((pz, i) => (
          <mesh key={i} position={[0.42, 1.45, pz]}><boxGeometry args={[0.06, 1.2, 0.06]} /><meshStandardMaterial color="#475569" metalness={0.65} /></mesh>
        ))}
        <mesh position={[0.08, 2.08, 0]} castShadow><boxGeometry args={[0.92, 0.24, 3.2]} /><meshStandardMaterial color="#94a3b8" metalness={0.5} roughness={0.42} /></mesh>
        <Text position={[0, 2.4, 0]} fontSize={0.14} color="#334155" anchorX="center" rotation={[0, -Math.PI / 2, 0]}>
          Soldering Area (Illustrative)
        </Text>
      </group>

      {/* Detailed Team Benches + Illustrative Kits */}
      {benchLayout.map(({ bench, position }) => (
        <DetailedBench
          key={bench.id}
          bench={bench}
          position={position}
          selected={selectedBench?.id === bench.id}
          onSelect={onSelectBench}
          shared={shared}
        />
      ))}

      {/* Instanced Lab Stools (all 30 seats) */}
      <InstancedLabStools benchLayout={benchLayout} />
    </Suspense>
  );
}
