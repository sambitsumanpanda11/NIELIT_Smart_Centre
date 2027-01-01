import React, { Suspense, useEffect, useMemo } from 'react';
import { ContactShadows, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import RealisticRoomShell from './RealisticRoomShell';

const SOFA_URL = '/models/sofa_03/sofa_03_1k.gltf';
const COFFEE_TABLE_URL = '/models/modern_coffee_table_01/modern_coffee_table_01_1k.gltf';
const PLANT_URL = '/models/potted_plant_04/potted_plant_04_1k.gltf';

useGLTF.preload(SOFA_URL);
useGLTF.preload(COFFEE_TABLE_URL);
useGLTF.preload(PLANT_URL);

function SharedGltfInstance({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) {
  const { scene } = useGLTF(url);
  const { cloned, offsetY } = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((ch) => {
      if (ch.isMesh) {
        ch.castShadow = true;
        ch.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(copy);
    const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
    return { cloned: copy, offsetY: -minY * scale };
  }, [scene, scale]);

  return (
    <group position={[position[0], position[1] + offsetY, position[2]]} rotation={rotation}>
      <primitive object={cloned} scale={scale} />
    </group>
  );
}

function makeRugTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d6cfc4';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 18;
  ctx.strokeRect(20, 20, 472, 472);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(44, 44, 424, 424);
  for (let i = 60; i < 460; i += 24) {
    ctx.fillStyle = i % 48 === 0 ? 'rgba(51,65,85,0.08)' : 'rgba(120,104,88,0.07)';
    ctx.fillRect(54, i, 404, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeClockTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 120, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = i % 3 === 0 ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92);
    ctx.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108);
    ctx.stroke();
  }
  // Hands (10:10)
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(84, 96); ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(174, 88); ctx.stroke();
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath(); ctx.arc(128, 128, 7, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCorkTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c18f5b';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2000; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92,58,28,0.2)' : 'rgba(232,199,158,0.18)';
    ctx.fillRect((i * 73) % 512, (i * 137) % 256, 3, 2);
  }
  [
    { x: 40, y: 34, w: 105, h: 120, color: '#fef9c3' },
    { x: 175, y: 42, w: 120, h: 95, color: '#ffffff' },
    { x: 335, y: 30, w: 118, h: 140, color: '#e0f2fe' },
  ].forEach((n, idx) => {
    ctx.fillStyle = n.color;
    ctx.fillRect(n.x, n.y, n.w, n.h);
    ctx.fillStyle = '#94a3b8';
    for (let l = 0; l < 4; l += 1) ctx.fillRect(n.x + 12, n.y + 24 + l * 16, n.w - 24, 5);
    ctx.fillStyle = ['#dc2626', '#2563eb', '#16a34a'][idx];
    ctx.beginPath(); ctx.arc(n.x + n.w / 2, n.y + 10, 5, 0, Math.PI * 2); ctx.fill();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeArtTexture(palette = ['#1e3a5f', '#38bdf8', '#f59e0b', '#e2e8f0']) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = palette[3];
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = palette[0];
  ctx.beginPath(); ctx.arc(128, 130, 74, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = palette[1];
  ctx.fillRect(36, 172, 184, 96);
  ctx.fillStyle = palette[2];
  ctx.beginPath(); ctx.arc(176, 98, 28, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ComfortableChair({ position, rotation = 0, label, onSelect }) {
  const seatGeom = useMemo(() => new RoundedBoxGeometry(0.46, 0.08, 0.44, 3, 0.028), []);
  const backGeom = useMemo(() => new RoundedBoxGeometry(0.44, 0.42, 0.075, 3, 0.025), []);
  useEffect(() => () => {
    seatGeom.dispose();
    backGeom.dispose();
  }, [seatGeom, backGeom]);

  return (
    <group
      position={position}
      rotation={[0, rotation, 0]}
      onClick={(e) => {
        if (onSelect) {
          e.stopPropagation();
          onSelect(label);
        }
      }}
    >
      {/* 4 slightly tapered wood/steel legs */}
      {[
        [-0.17, 0.21, -0.16],
        [0.17, 0.21, -0.16],
        [-0.17, 0.21, 0.16],
        [0.17, 0.21, 0.16],
      ].map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <cylinderGeometry args={[0.022, 0.016, 0.42, 10]} />
          <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.36} />
        </mesh>
      ))}
      <mesh geometry={seatGeom} position={[0, 0.45, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e3a5f" roughness={0.85} />
      </mesh>
      <mesh geometry={backGeom} position={[0, 0.69, -0.18]} rotation={[-0.12, 0, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#254e7a" roughness={0.84} />
      </mesh>
    </group>
  );
}

function PlanterWithPlant({ position }) {
  const potGeom = useMemo(() => new RoundedBoxGeometry(0.44, 0.42, 0.44, 3, 0.05), []);
  useEffect(() => () => potGeom.dispose(), [potGeom]);
  return (
    <group position={position}>
      <mesh geometry={potGeom} position={[0, 0.21, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#e7e5e4" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.422, 0]}>
        <cylinderGeometry args={[0.18, 0.18, 0.02, 16]} />
        <meshStandardMaterial color="#4a3728" roughness={0.95} />
      </mesh>
      <SharedGltfInstance url={PLANT_URL} position={[0, 0.42, 0]} scale={1.65} />
    </group>
  );
}

function PantryCounterAndAppliances() {
  const bodyGeom = useMemo(() => new RoundedBoxGeometry(0.72, 0.86, 3.1, 3, 0.02), []);
  const topGeom = useMemo(() => new RoundedBoxGeometry(0.78, 0.045, 3.2, 3, 0.015), []);
  const doorGeom = useMemo(() => new RoundedBoxGeometry(0.022, 0.72, 0.56, 2, 0.008), []);
  const fridgeGeom = useMemo(() => new RoundedBoxGeometry(0.76, 1.82, 0.82, 3, 0.03), []);
  const dispGeom = useMemo(() => new RoundedBoxGeometry(0.36, 0.94, 0.36, 3, 0.028), []);
  const mwGeom = useMemo(() => new RoundedBoxGeometry(0.42, 0.28, 0.5, 2, 0.018), []);
  const coffeeGeom = useMemo(() => new RoundedBoxGeometry(0.34, 0.38, 0.28, 2, 0.02), []);

  useEffect(() => () => {
    [bodyGeom, topGeom, doorGeom, fridgeGeom, dispGeom, mwGeom, coffeeGeom].forEach((g) => g.dispose());
  }, [bodyGeom, topGeom, doorGeom, fridgeGeom, dispGeom, mwGeom, coffeeGeom]);

  return (
    <group>
      {/* Main Pantry Counter (right wall x=5.72) */}
      <group position={[5.72, 0, 1.1]}>
        <mesh geometry={bodyGeom} position={[0, 0.43, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#334155" roughness={0.5} />
        </mesh>
        <mesh geometry={topGeom} position={[0, 0.88, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#d4a872" roughness={0.4} />
        </mesh>
        {/* Backsplash */}
        <mesh position={[0.36, 1.06, 0]}>
          <boxGeometry args={[0.03, 0.32, 3.16]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.42} />
        </mesh>
        {/* 5 separate cabinet doors with brushed-brass handles */}
        {[-1.2, -0.6, 0, 0.6, 1.2].map((z, idx) => (
          <group key={idx} position={[-0.365, 0.44, z]}>
            <mesh geometry={doorGeom} castShadow>
              <meshStandardMaterial color="#475569" roughness={0.48} />
            </mesh>
            <mesh position={[-0.022, 0.12, idx % 2 === 0 ? 0.2 : -0.2]}>
              <cylinderGeometry args={[0.008, 0.008, 0.15, 8]} />
              <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} />
            </mesh>
          </group>
        ))}

        {/* Stainless Sink Basin & Curved Chrome Tap */}
        <group position={[0, 0.906, -0.78]}>
          <mesh>
            <boxGeometry args={[0.46, 0.015, 0.54]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
          </mesh>
          <mesh position={[0, 0.009, 0]}>
            <boxGeometry args={[0.38, 0.006, 0.46]} />
            <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.3} />
          </mesh>
          {/* Faucet vertical riser & curved spout */}
          <mesh position={[0.2, 0.14, 0]}>
            <cylinderGeometry args={[0.014, 0.018, 0.26, 10]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.14} />
          </mesh>
          <mesh position={[0.12, 0.26, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, 0.16, 10]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.14} />
          </mesh>
        </group>

        {/* Microwave */}
        <group position={[0.06, 1.045, 0.08]}>
          <mesh geometry={mwGeom} castShadow>
            <meshStandardMaterial color="#1f2937" metalness={0.45} roughness={0.35} />
          </mesh>
          <mesh position={[-0.214, 0, -0.05]}>
            <planeGeometry args={[0.3, 0.19]} />
            <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.3} />
          </mesh>
          <mesh position={[-0.225, 0, 0.12]}>
            <boxGeometry args={[0.018, 0.18, 0.018]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
          </mesh>
        </group>

        {/* Coffee Machine */}
        <group position={[0.06, 1.095, 0.92]}>
          <mesh geometry={coffeeGeom} castShadow>
            <meshStandardMaterial color="#0f172a" roughness={0.38} />
          </mesh>
          <mesh position={[-0.17, -0.09, 0]}>
            <cylinderGeometry args={[0.06, 0.065, 0.13, 12]} />
            <meshPhysicalMaterial color="#e2e8f0" transparent opacity={0.48} roughness={0.1} />
          </mesh>
        </group>
      </group>

      {/* Full-height Stainless Fridge */}
      <group position={[5.68, 0, -1.05]}>
        <mesh geometry={fridgeGeom} position={[0, 0.91, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#cbd5e1" metalness={0.72} roughness={0.28} />
        </mesh>
        {/* Divider seam + top & bottom door handles */}
        <mesh position={[-0.385, 1.18, 0]}>
          <boxGeometry args={[0.012, 0.02, 0.78]} />
          <meshStandardMaterial color="#475569" />
        </mesh>
        <mesh position={[-0.4, 1.44, 0.31]}>
          <cylinderGeometry args={[0.01, 0.01, 0.34, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[-0.4, 0.82, 0.31]}>
          <cylinderGeometry args={[0.01, 0.01, 0.42, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>

      {/* Water Dispenser */}
      <group position={[5.68, 0, 3.05]}>
        <mesh geometry={dispGeom} position={[0, 0.47, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#f8fafc" roughness={0.38} />
        </mesh>
        <mesh position={[-0.175, 0.7, 0]}>
          <boxGeometry args={[0.04, 0.26, 0.24]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.72} roughness={0.26} />
        </mesh>
        <mesh position={[-0.2, 0.75, -0.05]}>
          <boxGeometry args={[0.04, 0.05, 0.025]} />
          <meshStandardMaterial color="#dc2626" />
        </mesh>
        <mesh position={[-0.2, 0.75, 0.05]}>
          <boxGeometry args={[0.04, 0.05, 0.025]} />
          <meshStandardMaterial color="#2563eb" />
        </mesh>
        <mesh position={[0, 1.15, 0]} castShadow>
          <cylinderGeometry args={[0.135, 0.135, 0.4, 18]} />
          <meshPhysicalMaterial color="#60a5fa" transparent opacity={0.55} roughness={0.12} />
        </mesh>
      </group>
    </group>
  );
}

function SteelLockers({ position }) {
  const bodyGeom = useMemo(() => new RoundedBoxGeometry(0.56, 1.78, 1.86, 2, 0.018), []);
  const doorGeom = useMemo(() => new RoundedBoxGeometry(0.022, 0.78, 0.56, 2, 0.008), []);
  useEffect(() => () => {
    bodyGeom.dispose();
    doorGeom.dispose();
  }, [bodyGeom, doorGeom]);

  return (
    <group position={position}>
      {/* Feet */}
      {[-0.82, 0, 0.82].map((z) => (
        <mesh key={z} position={[0, 0.04, z]}>
          <boxGeometry args={[0.5, 0.08, 0.08]} />
          <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      <mesh geometry={bodyGeom} position={[0, 0.97, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#64748b" metalness={0.35} roughness={0.48} />
      </mesh>
      {/* 6 separate doors (2 rows x 3 cols) with handles & louver vents */}
      {[0.55, 1.38].map((y, ry) => (
        [-0.6, 0, 0.6].map((z, cz) => (
          <group key={`${ry}-${cz}`} position={[0.285, y, z]}>
            <mesh geometry={doorGeom} castShadow>
              <meshStandardMaterial color="#738399" metalness={0.32} roughness={0.46} />
            </mesh>
            {/* Chrome handle */}
            <mesh position={[0.022, 0, 0.21]}>
              <cylinderGeometry args={[0.008, 0.008, 0.12, 8]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
            </mesh>
            {/* Vent slots */}
            <mesh position={[0.014, 0.22, 0]}>
              <boxGeometry args={[0.006, 0.07, 0.3]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
          </group>
        ))
      ))}
    </group>
  );
}

export default function StaffLoungeRealisticScene({
  onSelectSeat = null,
  onFps = null,
}) {
  const rugTex = useMemo(() => makeRugTexture(), []);
  const clockTex = useMemo(() => makeClockTexture(), []);
  const corkTex = useMemo(() => makeCorkTexture(), []);
  const art1Tex = useMemo(() => makeArtTexture(['#1e3a5f', '#38bdf8', '#f59e0b', '#f8fafc']), []);
  const art2Tex = useMemo(() => makeArtTexture(['#7f1d1d', '#d4a872', '#334155', '#f5f0ea']), []);

  useEffect(() => () => {
    [rugTex, clockTex, corkTex, art1Tex, art2Tex].forEach((t) => t.dispose());
  }, [rugTex, clockTex, corkTex, art1Tex, art2Tex]);

  return (
    <Suspense fallback={null}>
      <directionalLight
        position={[9, 14, 9]}
        color="#fff2dc"
        intensity={0.95}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0004}
      />

      <RealisticRoomShell
        width={12.5}
        depth={9.0}
        height={3.4}
        floorStyle="wood"
        showCeiling={false}
        showFans
        hideDefaultDoorAndWindows
        onFps={onFps}
      />

      <ContactShadows position={[0, 0.008, 0]} opacity={0.34} scale={16} blur={2.2} far={4} />

      {/* Framed Access Door on back wall (clear of all furniture & wall decor) */}
      <group position={[0, 1.08, -4.42]}>
        <mesh><boxGeometry args={[1.18, 2.22, 0.09]} /><meshStandardMaterial color="#334155" roughness={0.44} /></mesh>
        <mesh position={[0, -0.03, 0.02]}><boxGeometry args={[1.02, 2.1, 0.07]} /><meshStandardMaterial color="#7c5a3c" roughness={0.58} /></mesh>
        <mesh position={[0.38, -0.05, 0.07]}><sphereGeometry args={[0.032, 10, 10]} /><meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} /></mesh>
      </group>

      {/* Glazed framed window on left wall (well clear of lockers at z=2.2) */}
      <group position={[-6.16, 1.65, -1.5]} rotation={[0, Math.PI / 2, 0]}>
        <mesh><boxGeometry args={[2.5, 1.38, 0.08]} /><meshStandardMaterial color="#334155" metalness={0.55} roughness={0.35} /></mesh>
        <mesh position={[0, 0, 0.025]}><planeGeometry args={[2.32, 1.2]} /><meshStandardMaterial color="#dbeafe" transparent opacity={0.55} roughness={0.12} /></mesh>
      </group>

      {/* Woven Area Rug under lounge sofa zone */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-3.05, 0.008, -1.4]} receiveShadow>
        <planeGeometry args={[3.2, 3.0]} />
        <meshStandardMaterial map={rugTex} roughness={0.94} />
      </mesh>

      {/* Lounge Seating: 2 CC0 Sofa 03 models (6 seats total) + Modern Coffee Table 01 */}
      <group onClick={(e) => { if (onSelectSeat) { e.stopPropagation(); onSelectSeat('Sofa Lounge Area (6 seats)'); } }}>
        <SharedGltfInstance url={SOFA_URL} position={[-3.05, 0, -2.55]} rotation={[0, 0, 0]} scale={0.78} />
        <SharedGltfInstance url={SOFA_URL} position={[-3.05, 0, -0.25]} rotation={[0, Math.PI, 0]} scale={0.78} />
      </group>
      <SharedGltfInstance url={COFFEE_TABLE_URL} position={[-3.05, 0, -1.4]} rotation={[0, Math.PI / 2, 0]} scale={1.0} />

      {/* Round Oak Meeting Table + 6 comfortable upholstered chairs */}
      <group position={[2.45, 0, -1.75]}>
        <mesh position={[0, 0.02, 0]} receiveShadow>
          <cylinderGeometry args={[0.42, 0.46, 0.04, 20]} />
          <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.34} />
        </mesh>
        <mesh position={[0, 0.37, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.12, 0.68, 14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.34} />
        </mesh>
        <mesh position={[0, 0.73, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.05, 1.05, 0.055, 28]} />
          <meshStandardMaterial color="#c89b6e" roughness={0.44} />
        </mesh>
        <SharedGltfInstance url={PLANT_URL} position={[0, 0.758, 0]} scale={0.85} />
        {Array.from({ length: 6 }).map((_, idx) => {
          const angle = (idx / 6) * Math.PI * 2;
          const r = 1.46;
          return (
            <ComfortableChair
              key={idx}
              position={[Math.cos(angle) * r, 0, Math.sin(angle) * r]}
              rotation={-angle + Math.PI / 2}
              label={`Round Table · Seat ${idx + 1}`}
              onSelect={onSelectSeat}
            />
          );
        })}
      </group>

      {/* Two Café Tables with 4 comfortable chairs each (8 seats total) */}
      {[-2.35, 0.85].map((cx, tIdx) => (
        <group key={tIdx} position={[cx, 0, 2.45]}>
          {/* Cast-iron pedestal */}
          <mesh position={[0, 0.02, 0]} receiveShadow>
            <cylinderGeometry args={[0.32, 0.34, 0.04, 16]} />
            <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.34} />
          </mesh>
          <mesh position={[0, 0.37, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.06, 0.68, 12]} />
            <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.32} />
          </mesh>
          {/* Round oak café tabletop */}
          <mesh position={[0, 0.73, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.62, 0.62, 0.045, 24]} />
            <meshStandardMaterial color="#d4a872" roughness={0.42} />
          </mesh>
          {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((a, sIdx) => (
            <ComfortableChair
              key={sIdx}
              position={[Math.cos(a) * 0.94, 0, Math.sin(a) * 0.94]}
              rotation={-a + Math.PI / 2}
              label={`Café Table ${tIdx + 1} · Seat ${sIdx + 1}`}
              onSelect={onSelectSeat}
            />
          ))}
        </group>
      ))}

      {/* Detailed Pantry Counter, Sink, Tap, Microwave, Coffee Machine, Fridge & Water Dispenser */}
      <PantryCounterAndAppliances />

      {/* Staff Lockers with 6 separate doors (flush against left wall, away from window) */}
      <SteelLockers position={[-5.82, 0, 2.15]} />

      {/* Wall Decor (mounted FLUSH on back wall z=-4.41 & right wall) */}
      {/* Wall Clock */}
      <group position={[-1.45, 2.25, -4.41]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.28, 0.28, 0.05, 24]} />
          <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0, 0.028]}>
          <circleGeometry args={[0.25, 24]} />
          <meshStandardMaterial map={clockTex} roughness={0.4} />
        </mesh>
      </group>

      {/* Notice Board */}
      <group position={[2.8, 1.55, -4.41]}>
        <mesh castShadow><boxGeometry args={[1.68, 0.9, 0.045]} /><meshStandardMaterial color="#854d0e" roughness={0.55} /></mesh>
        <mesh position={[0, 0, 0.026]}><planeGeometry args={[1.56, 0.78]} /><meshStandardMaterial map={corkTex} roughness={0.85} /></mesh>
      </group>

      {/* Framed Pictures */}
      <group position={[-3.35, 1.65, -4.41]}>
        <mesh castShadow><boxGeometry args={[0.76, 0.96, 0.04]} /><meshStandardMaterial color="#1e293b" roughness={0.42} /></mesh>
        <mesh position={[0, 0, 0.024]}><planeGeometry args={[0.66, 0.86]} /><meshStandardMaterial map={art1Tex} roughness={0.6} /></mesh>
      </group>
      <group position={[6.15, 1.75, 1.1]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh castShadow><boxGeometry args={[0.76, 0.92, 0.04]} /><meshStandardMaterial color="#7c4a24" roughness={0.48} /></mesh>
        <mesh position={[0, 0, 0.024]}><planeGeometry args={[0.66, 0.82]} /><meshStandardMaterial map={art2Tex} roughness={0.6} /></mesh>
      </group>

      {/* 3 Corner Floor Plants sharing CC0 potted_plant_04 */}
      <PlanterWithPlant position={[-5.55, 0, -3.75]} />
      <PlanterWithPlant position={[5.55, 0, -3.75]} />
      <PlanterWithPlant position={[4.8, 0, 3.85]} />
    </Suspense>
  );
}
