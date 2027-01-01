import React, { useEffect, useMemo, useRef } from 'react';
import { ContactShadows, Text, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const EXTINGUISHER_URL = '/models/korean_fire_extinguisher_01/korean_fire_extinguisher_01_1k.gltf';
useGLTF.preload(EXTINGUISHER_URL);

function makeVlsiWhiteboardTexture() {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 384;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 768, 384);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('VLSI Design Flow (LAB-VLSI)', 32, 48);
  const steps = [
    { x: 40, t1: 'RTL CODE', t2: 'Verilog / VHDL', bg: '#dbeafe', bd: '#2563eb' },
    { x: 222, t1: 'SYNTHESIS', t2: 'Vivado / Quartus', bg: '#dcfce7', bd: '#16a34a' },
    { x: 404, t1: 'PLACE & ROUTE', t2: 'Timing Closure', bg: '#fef3c7', bd: '#d97706' },
    { x: 586, t1: 'BITSTREAM', t2: 'FPGA Verify', bg: '#ede9fe', bd: '#7c3aed' },
  ];
  steps.forEach((s, i) => {
    ctx.fillStyle = s.bg;
    ctx.fillRect(s.x, 120, 142, 110);
    ctx.strokeStyle = s.bd;
    ctx.lineWidth = 4;
    ctx.strokeRect(s.x, 120, 142, 110);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(s.t1, s.x + 12, 162);
    ctx.fillStyle = '#334155';
    ctx.font = '12px sans-serif';
    ctx.fillText(s.t2, s.x + 12, 194);
    if (i < steps.length - 1) {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(s.x + 146, 175);
      ctx.lineTo(s.x + 178, 175);
      ctx.stroke();
    }
  });
  ctx.fillStyle = '#64748b';
  ctx.font = '14px sans-serif';
  ctx.fillText('Workstation target: 64 GB RAM · NVMe Storage', 32, 336);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCabinetTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 512, 512);
  const labels = [
    ['FPGA', 'SOC', 'CPLD', 'JTAG'],
    ['IC', 'OPAMP', 'DAC', 'ADC'],
    ['RES', 'CAP', 'IND', 'LED'],
    ['PROBE', 'BNC', 'LEAD', 'CLIP'],
    ['PSU', 'USB', 'HDMI', 'ETH'],
    ['BOLT', 'FUSE', 'SOLDER', 'MISC'],
  ];
  labels.forEach((row, r) => {
    row.forEach((lbl, col) => {
      const x = 8 + col * 126;
      const y = 8 + r * 84;
      ctx.fillStyle = r % 2 === 0 ? '#0f766e' : '#475569';
      ctx.fillRect(x, y, 120, 78);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 14, y + 14, 92, 22);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(lbl, x + 22, y + 30);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 30, y + 50, 60, 12);
    });
  });
  const tex = new THREE.CanvasTexture(c);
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

export function VlsiInstancedChairs({ workstations }) {
  const baseRef = useRef();
  const postRef = useRef();
  const seatRef = useRef();
  const backRef = useRef();
  const count = workstations.length;

  const geoms = useMemo(() => ({
    base: new THREE.CylinderGeometry(0.21, 0.24, 0.035, 10),
    post: new THREE.CylinderGeometry(0.025, 0.032, 0.42, 8),
    seat: new RoundedBoxGeometry(0.4, 0.07, 0.38, 2, 0.022),
    back: new RoundedBoxGeometry(0.36, 0.34, 0.052, 2, 0.018),
  }), []);

  useEffect(() => () => Object.values(geoms).forEach((g) => g.dispose()), [geoms]);

  useEffect(() => {
    if (!count) return;
    const dummy = new THREE.Object3D();
    workstations.forEach((ws, i) => {
      const z = ws.z + 0.56;
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(ws.x, 0.018, z);
      dummy.updateMatrix();
      baseRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ws.x, 0.23, z);
      dummy.updateMatrix();
      postRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ws.x, 0.45, z);
      dummy.updateMatrix();
      seatRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ws.x, 0.68, z + 0.16);
      dummy.rotation.set(0.1, 0, 0);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(i, dummy.matrix);
    });
    [baseRef, postRef, seatRef, backRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
  }, [workstations, count]);

  if (!count) return null;
  return (
    <group>
      <instancedMesh ref={baseRef} args={[geoms.base, null, count]} receiveShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.68} roughness={0.34} />
      </instancedMesh>
      <instancedMesh ref={postRef} args={[geoms.post, null, count]} castShadow>
        <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.28} />
      </instancedMesh>
      <instancedMesh ref={seatRef} args={[geoms.seat, null, count]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e3a5f" roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={backRef} args={[geoms.back, null, count]} castShadow receiveShadow>
        <meshStandardMaterial color="#254e7a" roughness={0.82} />
      </instancedMesh>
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

export function VlsiRoomAddons({ config, showCeiling = false }) {
  const wbTex = useMemo(() => makeVlsiWhiteboardTexture(), []);
  const cabTex = useMemo(() => makeCabinetTexture(), []);
  const exitTex = useMemo(() => makeExitTex(), []);
  useEffect(() => () => {
    wbTex.dispose();
    cabTex.dispose();
    exitTex.dispose();
  }, [wbTex, cabTex, exitTex]);

  return (
    <>
      <ContactShadows position={[0, 0.008, 0]} opacity={0.32} scale={20} blur={2.2} far={4} />

      {/* Whiteboard with VLSI Design Flow diagram */}
      <group position={config.whiteboardPos}>
        <mesh castShadow><boxGeometry args={[3.4, 1.56, 0.045]} /><meshStandardMaterial color="#64748b" metalness={0.55} /></mesh>
        <mesh position={[0, 0, 0.026]}><planeGeometry args={[3.24, 1.42]} /><meshStandardMaterial map={wbTex} roughness={0.3} /></mesh>
        <mesh position={[0, -0.78, 0.08]}><boxGeometry args={[2.2, 0.04, 0.1]} /><meshStandardMaterial color="#475569" /></mesh>
      </group>

      {/* Labelled Component Drawer Cabinets */}
      <group position={config.cabinetsPos}>
        <mesh position={[0, 0.94, 0]} castShadow receiveShadow><boxGeometry args={[2.0, 1.88, 0.56]} /><meshStandardMaterial color="#334155" metalness={0.45} /></mesh>
        <mesh position={[0, 0.94, 0.285]}><planeGeometry args={[1.88, 1.78]} /><meshStandardMaterial map={cabTex} roughness={0.55} /></mesh>
        <Text position={[0, 2.08, 0]} fontSize={0.14} color="#334155" anchorX="center">Component Cabinets</Text>
      </group>

      {/* Soldering Bench (back left corner, fume hood supported on poles) */}
      <group position={config.solderingPos}>
        <mesh position={[0, 0.41, 0]} castShadow receiveShadow><boxGeometry args={[2.8, 0.82, 0.9]} /><meshStandardMaterial color="#334155" roughness={0.52} /></mesh>
        <mesh position={[0, 0.84, 0]} castShadow receiveShadow><boxGeometry args={[2.9, 0.05, 0.98]} /><meshStandardMaterial color="#cbd5e1" roughness={0.42} /></mesh>
        <mesh position={[0, 0.87, -0.04]}><boxGeometry args={[2.6, 0.014, 0.72]} /><meshStandardMaterial color="#1e40af" roughness={0.78} /></mesh>
        {[-1.25, 1.25].map((px, i) => (
          <mesh key={i} position={[px, 1.44, 0.36]}><boxGeometry args={[0.05, 1.2, 0.05]} /><meshStandardMaterial color="#475569" metalness={0.65} /></mesh>
        ))}
        <mesh position={[0, 2.05, 0.05]} castShadow><boxGeometry args={[2.5, 0.22, 0.8]} /><meshStandardMaterial color="#94a3b8" metalness={0.5} /></mesh>
        <Text position={[0, 2.34, 0]} fontSize={0.14} color="#334155" anchorX="center" rotation={[0, Math.PI, 0]}>Soldering Bench</Text>
      </group>

      {/* 42U Server / License Rack */}
      <group position={config.serverRackPos}>
        <mesh position={[0, 1.05, 0]} castShadow receiveShadow><boxGeometry args={[0.85, 2.1, 0.95]} /><meshStandardMaterial color="#1e293b" metalness={0.55} roughness={0.4} /></mesh>
        {[0.3, 0.65, 1.0, 1.35, 1.7].map((y, i) => (
          <group key={i} position={[0, y, 0.48]}>
            <mesh><boxGeometry args={[0.74, 0.24, 0.02]} /><meshStandardMaterial color="#0f172a" roughness={0.35} /></mesh>
            <mesh position={[0.28, 0, 0.016]}><sphereGeometry args={[0.015, 8, 8]} /><meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.6} /></mesh>
          </group>
        ))}
      </group>

      {/* Ceiling-mounted projector (strictly hidden in Top view when ceiling is hidden) */}
      {showCeiling && (
        <group position={[-1.95, 0, -0.5]}>
          <mesh position={[0, config.height - 0.02, 0]}><cylinderGeometry args={[0.12, 0.12, 0.04, 14]} /><meshStandardMaterial color="#334155" metalness={0.7} /></mesh>
          <mesh position={[0, config.height - 0.34, 0]}><cylinderGeometry args={[0.026, 0.026, 0.64, 10]} /><meshStandardMaterial color="#475569" metalness={0.75} /></mesh>
          <mesh position={[0, config.height - 0.68, 0]} castShadow><boxGeometry args={[0.44, 0.14, 0.36]} /><meshStandardMaterial color="#f1f5f9" roughness={0.35} /></mesh>
        </group>
      )}

      {/* Framed Exit Door + Illuminated EXIT Sign */}
      <group position={config.exitDoorPos} rotation={[0, Math.PI / 2, 0]}>
        <mesh><boxGeometry args={[1.28, 2.22, 0.1]} /><meshStandardMaterial color="#334155" roughness={0.44} /></mesh>
        <mesh position={[0, -0.04, 0.02]}><boxGeometry args={[1.12, 2.08, 0.08]} /><meshStandardMaterial color="#991b1b" roughness={0.54} /></mesh>
        <mesh position={[0, 1.32, 0.04]}><boxGeometry args={[0.68, 0.22, 0.05]} /><meshStandardMaterial color="#1e293b" /></mesh>
        <mesh position={[0, 1.32, 0.07]}><planeGeometry args={[0.62, 0.18]} /><meshStandardMaterial map={exitTex} emissive="#22c55e" emissiveMap={exitTex} emissiveIntensity={0.65} /></mesh>
      </group>

      {/* CC0 Fire Extinguisher */}
      <FireExtinguisher position={config.fireExtinguisherPos} />
    </>
  );
}
