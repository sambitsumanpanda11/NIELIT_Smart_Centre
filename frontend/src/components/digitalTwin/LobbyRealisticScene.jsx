import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { ContactShadows, Environment, useGLTF } from '@react-three/drei';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { AutoFadeWall } from './SharedOrbitRig';
import { FPSMonitor, SHARED_HDRI_URL } from './RealisticRoomShell';

const SOFA_URL = '/models/sofa_03/sofa_03_1k.gltf';
const COFFEE_TABLE_URL = '/models/modern_coffee_table_01/modern_coffee_table_01_1k.gltf';
const PLANT_URL = '/models/potted_plant_04/potted_plant_04_1k.gltf';
const EXTINGUISHER_URL = '/models/korean_fire_extinguisher_01/korean_fire_extinguisher_01_1k.gltf';

useGLTF.preload(SOFA_URL);
useGLTF.preload(COFFEE_TABLE_URL);
useGLTF.preload(PLANT_URL);
useGLTF.preload(EXTINGUISHER_URL);

/**
 * Helper to clone a loaded GLTF scene while keeping GPU geometries and textures shared.
 * Enables castShadow/receiveShadow and aligns bottom (min.y) precisely to y = 0.
 */
function SharedGltfInstance({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  targetHeight = null,
}) {
  const { scene } = useGLTF(url);
  const { cloned, offsetY, appliedScale } = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(copy);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = targetHeight && size.y > 0.001 ? targetHeight / size.y : scale;
    const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
    return { cloned: copy, offsetY: -minY * s, appliedScale: s };
  }, [scene, scale, targetHeight]);

  return (
    <group position={[position[0], position[1] + offsetY, position[2]]} rotation={rotation}>
      <primitive object={cloned} scale={appliedScale} />
    </group>
  );
}

function useRoundedBox(w, h, d, r = 0.02, segs = 3) {
  const geom = useMemo(() => new RoundedBoxGeometry(w, h, d, segs, r), [w, h, d, segs, r]);
  useEffect(() => () => geom.dispose(), [geom]);
  return geom;
}

function makeCorkTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c18f5b';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2400; i += 1) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(92,58,28,0.22)' : 'rgba(232,199,158,0.2)';
    ctx.fillRect(x, y, (i % 4) + 1, (i % 3) + 1);
  }
  // Pinned paper notices
  const notes = [
    { x: 34, y: 28, w: 96, h: 120, color: '#fef9c3', title: 'TIMETABLE' },
    { x: 152, y: 36, w: 108, h: 98, color: '#ffffff', title: 'NOTICE' },
    { x: 286, y: 24, w: 102, h: 132, color: '#eff6ff', title: 'SAFETY' },
    { x: 406, y: 40, w: 80, h: 110, color: '#ffffff', title: 'EVENTS' },
    { x: 156, y: 150, w: 114, h: 80, color: '#dcfce7', title: 'WI-FI' },
  ];
  notes.forEach((n, idx) => {
    ctx.fillStyle = 'rgba(15,23,42,0.18)';
    ctx.fillRect(n.x + 3, n.y + 4, n.w, n.h);
    ctx.fillStyle = n.color;
    ctx.fillRect(n.x, n.y, n.w, n.h);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(n.title, n.x + 10, n.y + 24);
    ctx.fillStyle = '#94a3b8';
    for (let l = 0; l < 4; l += 1) {
      ctx.fillRect(n.x + 10, n.y + 38 + l * 13, n.w - 22 - (l % 2) * 14, 4);
    }
    // Pin head
    ctx.beginPath();
    ctx.arc(n.x + n.w / 2, n.y + 8, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = ['#dc2626', '#2563eb', '#16a34a', '#d97706'][idx % 4];
    ctx.fill();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDirectoryTexture(entries = []) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 420;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 768, 420);
  // Header bar
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, 768, 66);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('CAMPUS DIRECTORY', 28, 42);
  ctx.fillStyle = '#93c5fd';
  ctx.font = '16px sans-serif';
  ctx.fillText('NIELIT Smart Centre', 560, 41);

  const visible = entries.slice(0, 12);
  if (!visible.length) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '20px sans-serif';
    ctx.fillText('No active visible rooms', 28, 120);
  } else {
    const colW = 356;
    visible.forEach((e, idx) => {
      const col = idx < 6 ? 0 : 1;
      const row = idx % 6;
      const x = 28 + col * (colW + 12);
      const y = 92 + row * 50;
      ctx.fillStyle = row % 2 === 0 ? '#1e293b' : '#162133';
      ctx.fillRect(x, y, colW - 8, 40);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 16px sans-serif';
      const label = `${e.name || 'Room'} (${e.code || ''})`;
      ctx.fillText(label.slice(0, 28), x + 12, y + 26);
      if (e.arrow) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(e.arrow, x + colW - 44, y + 27);
      }
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeKioskTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, '#0c4a6e');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 384);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('WELCOME', 68, 72);
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#bae6fd';
  ctx.fillText('NIELIT Smart Centre', 50, 102);
  const cards = ['Campus Map', 'Today Schedule', 'Labs & Halls', 'Reception Help'];
  cards.forEach((label, i) => {
    const y = 138 + i * 54;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(26, y, 204, 40);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(label, 42, y + 25);
  });
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px sans-serif';
  ctx.fillText('Main Lobby · Info Kiosk', 62, 366);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeExitSignTexture() {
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
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('EXIT', 44, 54);
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('→', 176, 53);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function PlanterWithPlant({ position }) {
  const potGeom = useRoundedBox(0.46, 0.42, 0.46, 0.05, 3);
  return (
    <group position={position}>
      {/* Matte ceramic planter plinth */}
      <mesh geometry={potGeom} position={[0, 0.21, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#e7e5e4" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.425, 0]} receiveShadow>
        <cylinderGeometry args={[0.19, 0.19, 0.02, 20]} />
        <meshStandardMaterial color="#4a3728" roughness={0.95} />
      </mesh>
      {/* Shared CC0 Poly Haven plant seated flush on top of planter */}
      <SharedGltfInstance url={PLANT_URL} position={[0, 0.42, 0]} scale={1.7} />
    </group>
  );
}

function ReceptionDesk({ position }) {
  const baseGeom = useRoundedBox(2.5, 0.96, 0.82, 0.04, 3);
  const topGeom = useRoundedBox(2.62, 0.06, 0.96, 0.025, 3);
  const riserGeom = useRoundedBox(1.55, 0.26, 0.22, 0.025, 3);
  const monGeom = useRoundedBox(0.56, 0.34, 0.025, 0.01, 2);

  return (
    <group position={position}>
      {/* Recessed brushed steel toe-kick */}
      <mesh position={[0, 0.045, 0.04]} castShadow receiveShadow>
        <boxGeometry args={[2.36, 0.09, 0.7]} />
        <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.35} />
      </mesh>
      {/* Main rounded body */}
      <mesh geometry={baseGeom} position={[0, 0.56, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e3a5f" roughness={0.48} />
      </mesh>
      {/* Warm wood vertical slats accent on front */}
      {Array.from({ length: 14 }).map((_, i) => (
        <mesh key={i} position={[-1.04 + i * 0.16, 0.55, 0.415]} castShadow>
          <boxGeometry args={[0.06, 0.78, 0.02]} />
          <meshStandardMaterial color="#c08e59" roughness={0.55} />
        </mesh>
      ))}
      {/* Subtle warm LED cove strip under counter overhang */}
      <mesh position={[0, 1.01, 0.43]}>
        <boxGeometry args={[2.3, 0.018, 0.02]} />
        <meshStandardMaterial color="#fef3c7" emissive="#fde68a" emissiveIntensity={0.9} />
      </mesh>
      {/* Rounded wooden desktop counter */}
      <mesh geometry={topGeom} position={[0, 1.05, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#d4a872" roughness={0.42} />
      </mesh>
      {/* Elevated transaction riser */}
      <mesh geometry={riserGeom} position={[-0.35, 1.2, 0.34]} castShadow receiveShadow>
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
      {/* Receptionist monitor & stand */}
      <group position={[0.25, 1.08, -0.14]} rotation={[0, -0.15, 0]}>
        <mesh position={[0, 0.01, 0]} castShadow>
          <boxGeometry args={[0.18, 0.02, 0.14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.13, -0.02]} castShadow>
          <boxGeometry args={[0.04, 0.24, 0.03]} />
          <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh geometry={monGeom} position={[0, 0.28, 0]} castShadow>
          <meshStandardMaterial color="#0f172a" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.28, -0.014]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.52, 0.3]} />
          <meshStandardMaterial color="#0284c7" emissive="#0369a1" emissiveIntensity={0.35} />
        </mesh>
      </group>
      {/* Slim keyboard */}
      <mesh position={[0.25, 1.09, 0.08]}>
        <boxGeometry args={[0.38, 0.016, 0.13]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      {/* Visitor register book */}
      <mesh position={[-0.45, 1.092, 0.02]} rotation={[0, 0.12, 0]} castShadow>
        <boxGeometry args={[0.26, 0.024, 0.34]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.75} />
      </mesh>
      {/* Small shared tabletop plant on desk corner */}
      <SharedGltfInstance url={PLANT_URL} position={[0.98, 1.08, -0.18]} scale={0.9} />
    </group>
  );
}

function RoundedCabinet({ position }) {
  const bodyGeom = useRoundedBox(0.46, 0.78, 1.9, 0.025, 3);
  const topGeom = useRoundedBox(0.5, 0.04, 1.96, 0.015, 2);
  const doorGeom = useRoundedBox(0.022, 0.68, 0.58, 0.008, 2);

  return (
    <group position={position}>
      {/* 4 brushed steel legs */}
      {[
        [-0.17, 0.08, -0.82],
        [0.17, 0.08, -0.82],
        [-0.17, 0.08, 0.82],
        [0.17, 0.08, 0.82],
      ].map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <cylinderGeometry args={[0.022, 0.018, 0.16, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.28} />
        </mesh>
      ))}
      {/* Rounded wooden carcass */}
      <mesh geometry={bodyGeom} position={[0, 0.55, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#b07d4f" roughness={0.55} />
      </mesh>
      {/* Top slab */}
      <mesh geometry={topGeom} position={[0, 0.96, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#c89b6e" roughness={0.44} />
      </mesh>
      {/* 3 cabinet doors + vertical brushed-brass handles */}
      {[-0.61, 0, 0.61].map((z, idx) => (
        <group key={idx} position={[0.238, 0.55, z]}>
          <mesh geometry={doorGeom} castShadow>
            <meshStandardMaterial color="#a37143" roughness={0.52} />
          </mesh>
          <mesh position={[0.024, 0.02, idx === 0 ? 0.22 : -0.22]}>
            <cylinderGeometry args={[0.008, 0.008, 0.16, 8]} />
            <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function DoubleGlassDoors({ position }) {
  return (
    <group position={position}>
      {/* Floor aluminium threshold strip */}
      <mesh position={[0, 0.01, 0]} receiveShadow>
        <boxGeometry args={[2.76, 0.02, 0.2]} />
        <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* Outer frame jambs & header */}
      <mesh position={[-1.34, 1.15, 0]} castShadow>
        <boxGeometry args={[0.09, 2.3, 0.14]} />
        <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.32} />
      </mesh>
      <mesh position={[1.34, 1.15, 0]} castShadow>
        <boxGeometry args={[0.09, 2.3, 0.14]} />
        <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.32} />
      </mesh>
      <mesh position={[0, 2.26, 0]} castShadow>
        <boxGeometry args={[2.78, 0.1, 0.14]} />
        <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.32} />
      </mesh>
      {/* Left & Right tempered glass door leaves */}
      {[-0.635, 0.635].map((x, idx) => (
        <group key={idx} position={[x, 1.06, 0]}>
          <mesh>
            <boxGeometry args={[1.22, 2.08, 0.028]} />
            <meshPhysicalMaterial
              color="#cbe9fb"
              transparent
              opacity={0.32}
              roughness={0.08}
              metalness={0.05}
              reflectivity={0.9}
            />
          </mesh>
          {/* Bottom & top rails */}
          <mesh position={[0, -0.99, 0]}>
            <boxGeometry args={[1.22, 0.1, 0.045]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.99, 0]}>
            <boxGeometry args={[1.22, 0.08, 0.045]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.28} />
          </mesh>
          {/* Stainless push-pull bar handles (inner & outer) */}
          {[-0.06, 0.06].map((hz, hi) => (
            <mesh key={hi} position={[idx === 0 ? 0.45 : -0.45, -0.05, hz]}>
              <cylinderGeometry args={[0.016, 0.016, 0.68, 12]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.18} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function WaterDispenser({ position }) {
  const bodyGeom = useRoundedBox(0.36, 0.96, 0.36, 0.03, 3);
  return (
    <group position={position}>
      {/* Main rounded body */}
      <mesh geometry={bodyGeom} position={[0, 0.48, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#f8fafc" roughness={0.38} />
      </mesh>
      {/* Stainless front dispenser recess */}
      <mesh position={[0.165, 0.72, 0]}>
        <boxGeometry args={[0.05, 0.28, 0.24]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.26} />
      </mesh>
      {/* Drip tray */}
      <mesh position={[0.2, 0.56, 0]} castShadow>
        <boxGeometry args={[0.09, 0.03, 0.24]} />
        <meshStandardMaterial color="#334155" roughness={0.5} />
      </mesh>
      {/* Hot & cold taps */}
      <mesh position={[0.21, 0.78, -0.05]}>
        <boxGeometry args={[0.04, 0.05, 0.025]} />
        <meshStandardMaterial color="#dc2626" roughness={0.4} />
      </mesh>
      <mesh position={[0.21, 0.78, 0.05]}>
        <boxGeometry args={[0.04, 0.05, 0.025]} />
        <meshStandardMaterial color="#2563eb" roughness={0.4} />
      </mesh>
      {/* Translucent blue 20L water bottle on top */}
      <mesh position={[0, 1.18, 0]} castShadow>
        <cylinderGeometry args={[0.135, 0.135, 0.42, 20]} />
        <meshPhysicalMaterial color="#60a5fa" transparent opacity={0.58} roughness={0.12} />
      </mesh>
      <mesh position={[0, 1.4, 0]}>
        <cylinderGeometry args={[0.06, 0.13, 0.06, 16]} />
        <meshPhysicalMaterial color="#60a5fa" transparent opacity={0.58} roughness={0.12} />
      </mesh>
    </group>
  );
}

function InfoKiosk({ position }) {
  const tex = useMemo(() => makeKioskTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  const baseGeom = useRoundedBox(0.62, 0.04, 0.46, 0.015, 2);
  const bodyGeom = useRoundedBox(0.56, 1.05, 0.09, 0.025, 3);
  return (
    <group position={position} rotation={[0, -0.35, 0]}>
      <mesh geometry={baseGeom} position={[0, 0.02, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.34, 0]} castShadow>
        <boxGeometry args={[0.18, 0.64, 0.09]} />
        <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.32} />
      </mesh>
      <group position={[0, 1.12, 0.03]} rotation={[-0.14, 0, 0]}>
        <mesh geometry={bodyGeom} castShadow>
          <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0, 0.048]}>
          <planeGeometry args={[0.48, 0.88]} />
          <meshStandardMaterial map={tex} emissive="#0ea5e9" emissiveMap={tex} emissiveIntensity={0.4} roughness={0.15} />
        </mesh>
      </group>
    </group>
  );
}

function ExitSign({ position, rotation = [0, 0, 0] }) {
  const tex = useMemo(() => makeExitSignTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow>
        <boxGeometry args={[0.66, 0.22, 0.06]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0.032]}>
        <planeGeometry args={[0.6, 0.18]} />
        <meshStandardMaterial map={tex} emissive="#22c55e" emissiveMap={tex} emissiveIntensity={0.75} />
      </mesh>
      <mesh position={[0, 0, -0.032]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.6, 0.18]} />
        <meshStandardMaterial map={tex} emissive="#22c55e" emissiveMap={tex} emissiveIntensity={0.75} />
      </mesh>
    </group>
  );
}

function WindowFrame({ position, rotation = [0, 0, 0] }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh>
        <boxGeometry args={[2.4, 1.35, 0.08]} />
        <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[2.22, 1.18]} />
        <meshPhysicalMaterial color="#dbeafe" emissive="#bae6fd" emissiveIntensity={0.3} roughness={0.1} transparent opacity={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.04]}>
        <boxGeometry args={[0.05, 1.18, 0.04]} />
        <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.3} />
      </mesh>
      {/* Window sill */}
      <mesh position={[0, -0.7, 0.07]} castShadow>
        <boxGeometry args={[2.52, 0.05, 0.18]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
      </mesh>
    </group>
  );
}

function LobbyArchitecture({ width = 12, depth = 8.5, height = 3.4, showCeiling = false }) {
  const [floorDiff, floorNor, floorRough] = useLoader(THREE.TextureLoader, [
    '/textures/floor_tiles_06/Diffuse.jpg',
    '/textures/floor_tiles_06/nor_gl.jpg',
    '/textures/floor_tiles_06/Rough.jpg',
  ]);
  const [wallDiff, wallNor, wallRough] = useLoader(THREE.TextureLoader, [
    '/textures/white_plaster_02/Diffuse.jpg',
    '/textures/white_plaster_02/nor_gl.jpg',
    '/textures/white_plaster_02/Rough.jpg',
  ]);

  useEffect(() => {
    [floorDiff, floorNor, floorRough].forEach((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(7, 5);
      t.needsUpdate = true;
    });
    floorDiff.colorSpace = THREE.SRGBColorSpace;
    [wallDiff, wallNor, wallRough].forEach((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(4, 1.6);
      t.needsUpdate = true;
    });
    wallDiff.colorSpace = THREE.SRGBColorSpace;
  }, [floorDiff, floorNor, floorRough, wallDiff, wallNor, wallRough]);

  const wallMaps = { map: wallDiff, normalMap: wallNor, roughnessMap: wallRough };

  return (
    <>
      <Environment files={SHARED_HDRI_URL} environmentIntensity={0.62} />
      <hemisphereLight args={['#f8fafc', '#cbd5e1', 0.65]} />
      <directionalLight
        position={[7, 11, 8]}
        intensity={1.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0004}
      />

      {/* PBR tiled floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial
          map={floorDiff}
          normalMap={floorNor}
          roughnessMap={floorRough}
          color="#f8fafc"
          roughness={0.55}
        />
      </mesh>
      {/* Subtle central stone/carpet walkway runner */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]} receiveShadow>
        <planeGeometry args={[2.1, depth - 0.5]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
      </mesh>
      {/* Thin brass edge trims along runner */}
      {[-1.06, 1.06].map((x, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.007, 0]}>
          <planeGeometry args={[0.03, depth - 0.5]} />
          <meshStandardMaterial color="#b08d57" metalness={0.75} roughness={0.3} />
        </mesh>
      ))}

      {/* Auto-fading plaster walls */}
      <AutoFadeWall position={[0, height / 2, -depth / 2 - 0.08]} args={[width + 0.32, height, 0.16]} normal={[0, 0, -1]} color="#f8fafc" {...wallMaps} />
      <AutoFadeWall position={[0, height / 2, depth / 2 + 0.08]} args={[width + 0.32, height, 0.16]} normal={[0, 0, 1]} color="#f8fafc" {...wallMaps} />
      <AutoFadeWall position={[-width / 2 - 0.08, height / 2, 0]} args={[0.16, height, depth]} normal={[-1, 0, 0]} color="#f8fafc" {...wallMaps} />
      <AutoFadeWall position={[width / 2 + 0.08, height / 2, 0]} args={[0.16, height, depth]} normal={[1, 0, 0]} color="#f8fafc" {...wallMaps} />

      {/* Skirting boards around all 4 walls */}
      <mesh position={[0, 0.06, -depth / 2 + 0.015]} receiveShadow><boxGeometry args={[width, 0.12, 0.03]} /><meshStandardMaterial color="#334155" roughness={0.45} /></mesh>
      <mesh position={[-width / 2 + 0.015, 0.06, 0]} receiveShadow><boxGeometry args={[0.03, 0.12, depth]} /><meshStandardMaterial color="#334155" roughness={0.45} /></mesh>
      <mesh position={[width / 2 - 0.015, 0.06, 0]} receiveShadow><boxGeometry args={[0.03, 0.12, depth]} /><meshStandardMaterial color="#334155" roughness={0.45} /></mesh>

      {/* Recessed windows on right wall */}
      <WindowFrame position={[width / 2 - 0.02, 1.85, -1.7]} rotation={[0, -Math.PI / 2, 0]} />
      <WindowFrame position={[width / 2 - 0.02, 1.85, 1.7]} rotation={[0, -Math.PI / 2, 0]} />

      {/* Optional ceiling for eye-level inside view */}
      {showCeiling && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, height, 0]}>
            <planeGeometry args={[width + 0.2, depth + 0.2]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.9} />
          </mesh>
          {[-3.2, 3.2].map((lx) => (
            [-1.8, 1.8].map((lz) => (
              <mesh key={`${lx}-${lz}`} position={[lx, height - 0.03, lz]}>
                <boxGeometry args={[1.15, 0.04, 0.6]} />
                <meshStandardMaterial color="#ffffff" emissive="#f1f5f9" emissiveIntensity={1.15} />
              </mesh>
            ))
          ))}
        </group>
      )}
    </>
  );
}

function NoticeAndDirectoryBoards({ directoryEntries }) {
  const corkTex = useMemo(() => makeCorkTexture(), []);
  const dirTex = useMemo(() => makeDirectoryTexture(directoryEntries), [directoryEntries]);
  useEffect(() => () => corkTex.dispose(), [corkTex]);
  useEffect(() => () => dirTex.dispose(), [dirTex]);

  return (
    <>
      {/* Notice board with oak frame & pinned sheets */}
      <group position={[-3.1, 1.42, -4.17]}>
        <mesh castShadow>
          <boxGeometry args={[1.72, 0.96, 0.05]} />
          <meshStandardMaterial color="#854d0e" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0, 0.028]}>
          <planeGeometry args={[1.58, 0.82]} />
          <meshStandardMaterial map={corkTex} roughness={0.85} />
        </mesh>
      </group>

      {/* Campus Directory with live DB rooms & arrows */}
      <group position={[2.8, 1.42, -4.17]}>
        <mesh castShadow>
          <boxGeometry args={[1.98, 1.12, 0.06]} />
          <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0, 0.033]}>
          <planeGeometry args={[1.84, 0.98]} />
          <meshStandardMaterial map={dirTex} emissive="#0f172a" emissiveMap={dirTex} emissiveIntensity={0.3} roughness={0.22} />
        </mesh>
      </group>
    </>
  );
}

export default function LobbyRealisticScene({
  directoryEntries = [],
  showCeiling = false,
  onFps = null,
}) {
  return (
    <Suspense fallback={null}>
      {onFps && <FPSMonitor onFps={onFps} />}
      <LobbyArchitecture width={12} depth={8.5} height={3.4} showCeiling={showCeiling} />

      {/* Soft ground contact shadows */}
      <ContactShadows position={[0, 0.012, 0]} opacity={0.36} scale={16} blur={2.1} far={4} />

      {/* Main entrance double glass doors */}
      <DoubleGlassDoors position={[0, 0, 4.18]} />

      {/* Reception desk + shared tabletop plant */}
      <ReceptionDesk position={[-3.2, 0, -1.4]} />

      {/* Rounded oak credenza/cabinet behind reception (built in code per request) */}
      <RoundedCabinet position={[-5.45, 0, -1.4]} />

      {/* Waiting zone: 2 CC0 Poly Haven Sofa 03 models + Modern Coffee Table 01 (spaced with zero wall/sofa overlap) */}
      <SharedGltfInstance url={SOFA_URL} position={[5.25, 0, -1.55]} rotation={[0, -Math.PI / 2, 0]} scale={0.78} />
      <SharedGltfInstance url={SOFA_URL} position={[5.25, 0, 1.65]} rotation={[0, -Math.PI / 2, 0]} scale={0.78} />
      <SharedGltfInstance url={COFFEE_TABLE_URL} position={[4.05, 0, 0.05]} rotation={[0, 0, 0]} scale={1.0} />

      {/* Notice board & live DB Campus Directory */}
      <NoticeAndDirectoryBoards directoryEntries={directoryEntries} />

      {/* Information Screen Kiosk */}
      <InfoKiosk position={[2.05, 0, 2.35]} />

      {/* Water Dispenser */}
      <WaterDispenser position={[-5.35, 0, 1.6]} />

      {/* CC0 Poly Haven Fire Extinguisher (scaled to realistic 0.58m height, flush at floor) */}
      <SharedGltfInstance url={EXTINGUISHER_URL} position={[-5.3, 0, 3.25]} rotation={[0, 0.6, 0]} targetHeight={0.58} />

      {/* Illuminated green Exit signs */}
      <ExitSign position={[0, 2.52, 4.13]} />
      <ExitSign position={[0, 2.52, -4.13]} rotation={[0, Math.PI, 0]} />

      {/* 4 corner/entrance plants sharing a single CC0 GLTF */}
      <PlanterWithPlant position={[-2.1, 0, 3.55]} />
      <PlanterWithPlant position={[2.1, 0, 3.55]} />
      <PlanterWithPlant position={[-5.3, 0, -3.55]} />
      <PlanterWithPlant position={[5.3, 0, -3.55]} />
    </Suspense>
  );
}
