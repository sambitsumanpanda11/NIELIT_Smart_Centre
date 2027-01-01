import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { AutoFadeWall } from './SharedOrbitRig';

export const SHARED_HDRI_URL = '/textures/small_empty_room_1_1k.hdr';
export const SHARED_CHAIR_URL = '/models/SchoolChair_01/SchoolChair_01_1k.gltf';
export const SHARED_DESK_URL = '/models/metal_office_desk/metal_office_desk_1k.gltf';

useGLTF.preload(SHARED_CHAIR_URL);
useGLTF.preload(SHARED_DESK_URL);

function makeCleanWallTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f3f1ec';
  ctx.fillRect(0, 0, 256, 256);
  // Very subtle uniform paint stipple — zero dark blotches or stains
  for (let i = 0; i < 4200; i += 1) {
    const x = (i * 53 + (i >> 4) * 19) % 256;
    const y = (i * 97 + (i >> 5) * 31) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(210,205,196,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const plankH = 64;
  const tones = ['#b98d5e', '#ae8253', '#bf9568', '#a67b4d', '#b4885a'];
  for (let row = 0; row < 8; row += 1) {
    const y = row * plankH;
    const offset = (row % 2) * 128;
    for (let col = -1; col < 3; col += 1) {
      const x = col * 256 + offset;
      ctx.fillStyle = tones[(row * 3 + col + 4) % tones.length];
      ctx.fillRect(x, y, 256, plankH);
      // Fine subtle wood grain lines
      for (let g = 0; g < 14; g += 1) {
        const gy = y + 3 + ((g * 4.2 + row * 1.7) % (plankH - 6));
        ctx.fillStyle = g % 2 === 0 ? 'rgba(92,62,34,0.08)' : 'rgba(245,222,190,0.08)';
        ctx.fillRect(x, gy, 256, 1.5);
      }
      // Crisp plank seam
      ctx.strokeStyle = 'rgba(72,48,26,0.32)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, 256, plankH);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCarpetFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  // Alternating acoustic carpet tiles
  const tile = 256;
  for (let r = 0; r < 2; r += 1) {
    for (let col = 0; col < 2; col += 1) {
      const x0 = col * tile;
      const y0 = r * tile;
      const alt = (r + col) % 2 === 0;
      ctx.fillStyle = alt ? '#3a4658' : '#354051';
      ctx.fillRect(x0, y0, tile, tile);
      // Subtle woven linear texture
      for (let k = 0; k < tile; k += 4) {
        ctx.fillStyle = alt ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.08)';
        if (alt) {
          ctx.fillRect(x0, y0 + k, tile, 1.5);
        } else {
          ctx.fillRect(x0 + k, y0, 1.5, tile);
        }
      }
      ctx.strokeStyle = 'rgba(15,23,42,0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, tile, tile);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function CeilingFanUnit({ position }) {
  const ref = useRef();
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 1.9;
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.024, 0.024, 0.28, 8]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.5} roughness={0.35} />
      </mesh>
      <group ref={ref}>
        <mesh>
          <cylinderGeometry args={[0.1, 0.1, 0.065, 14]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>
        {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((a, i) => (
          <group key={i} rotation={[0, a, 0]}>
            <mesh position={[0.35, 0, 0]} castShadow>
              <boxGeometry args={[0.56, 0.015, 0.11]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

export function FPSMonitor({ onFps }) {
  const f = useRef(0);
  const t = useRef(0);
  useFrame((_, dt) => {
    f.current += 1;
    t.current += dt;
    if (t.current >= 0.75) {
      onFps?.(Math.round(f.current / t.current));
      f.current = 0;
      t.current = 0;
    }
  });
  return null;
}

/**
 * Reusable indoor room shell using clean procedural finishes (plain painted walls,
 * oak wood or acoustic carpet flooring), skirting boards, HDRI lighting, and
 * ceiling fixtures strictly hidden when showCeiling is false.
 */
function ShellInner({
  width = 14,
  depth = 12,
  height = 3.4,
  showCeiling = false,
  showFans = true,
  floorStyle = 'wood', // 'wood' | 'carpet'
  floorColor = '#ffffff',
  wallColor = '#f4f2ee',
  doorPos = null,
  onFps = null,
  hideDefaultDoorAndWindows = false,
}) {
  const { wallTex, floorTex } = useMemo(() => {
    const wt = makeCleanWallTexture();
    wt.repeat.set(Math.max(1, Math.round(width / 4)), 1.5);
    const ft = floorStyle === 'carpet' ? makeCarpetFloorTexture() : makeWoodFloorTexture();
    ft.repeat.set(Math.max(1, Math.round(width / 2.2)), Math.max(1, Math.round(depth / 2.2)));
    return { wallTex: wt, floorTex: ft };
  }, [width, depth, floorStyle]);

  useEffect(() => () => {
    wallTex.dispose();
    floorTex.dispose();
  }, [wallTex, floorTex]);

  const effectiveDoor = doorPos || [width / 2 - 0.04, 1.08, depth / 2 - 1.3];
  const lights = useMemo(() => {
    const out = [];
    for (const lx of [-width * 0.24, width * 0.24]) {
      for (const lz of [-depth * 0.26, depth * 0.22]) {
        out.push([lx, height - 0.03, lz]);
      }
    }
    return out;
  }, [width, depth, height]);

  return (
    <>
      {onFps && <FPSMonitor onFps={onFps} />}
      <Environment files={SHARED_HDRI_URL} environmentIntensity={0.5} />
      <hemisphereLight args={['#fff8ee', '#8b95a5', 0.58]} />

      {/* Clean Indoor Floor (wood planks or acoustic carpet tiles) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.002, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial
          color={floorColor}
          map={floorTex}
          roughness={floorStyle === 'carpet' ? 0.92 : 0.52}
          metalness={0.02}
        />
      </mesh>

      {/* Auto-fading Clean Painted Walls */}
      <AutoFadeWall
        position={[0, height / 2, -depth / 2]}
        args={[width, height, 0.14]}
        normal={[0, 0, -1]}
        color={wallColor}
        map={wallTex}
        roughness={0.92}
      />
      <AutoFadeWall
        position={[0, height / 2, depth / 2]}
        args={[width, height, 0.14]}
        normal={[0, 0, 1]}
        color={wallColor}
        map={wallTex}
        roughness={0.92}
      />
      <AutoFadeWall
        position={[-width / 2, height / 2, 0]}
        args={[0.14, height, depth]}
        normal={[-1, 0, 0]}
        color={wallColor}
        map={wallTex}
        roughness={0.92}
      />
      <AutoFadeWall
        position={[width / 2, height / 2, 0]}
        args={[0.14, height, depth]}
        normal={[1, 0, 0]}
        color={wallColor}
        map={wallTex}
        roughness={0.92}
      />

      {/* Clean dark skirting boards along walls */}
      <mesh position={[0, 0.055, -depth / 2 + 0.08]} receiveShadow>
        <boxGeometry args={[width - 0.14, 0.11, 0.03]} />
        <meshStandardMaterial color="#334155" roughness={0.48} />
      </mesh>
      <mesh position={[-width / 2 + 0.08, 0.055, 0]} receiveShadow>
        <boxGeometry args={[0.03, 0.11, depth - 0.14]} />
        <meshStandardMaterial color="#334155" roughness={0.48} />
      </mesh>
      <mesh position={[width / 2 - 0.08, 0.055, 0]} receiveShadow>
        <boxGeometry args={[0.03, 0.11, depth - 0.14]} />
        <meshStandardMaterial color="#334155" roughness={0.48} />
      </mesh>

      {/* Optional Ceiling (hides LED panels & fans cleanly when false) */}
      {showCeiling && (
        <mesh position={[0, height, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[width, depth]} />
          <meshStandardMaterial color="#f6f4ef" roughness={0.94} />
        </mesh>
      )}

      {!hideDefaultDoorAndWindows && (
        <>
          {/* Framed glazed windows (left wall) */}
          {[-depth * 0.2, depth * 0.2].map((wz, wi) => (
            <group key={wi} position={[-width / 2 + 0.09, 1.6, wz]} rotation={[0, Math.PI / 2, 0]}>
              <mesh>
                <boxGeometry args={[2.38, 1.38, 0.06]} />
                <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.35} />
              </mesh>
              <mesh position={[0, 0, 0.025]}>
                <planeGeometry args={[2.22, 1.22]} />
                <meshStandardMaterial color="#dbeafe" transparent opacity={0.55} roughness={0.12} />
              </mesh>
            </group>
          ))}

          {/* Hinged Door with frame */}
          <group position={effectiveDoor}>
            <mesh castShadow>
              <boxGeometry args={[0.08, 2.15, 1.0]} />
              <meshStandardMaterial color="#7c5a3c" roughness={0.62} />
            </mesh>
            <mesh position={[0.05, 0, 0]}>
              <boxGeometry args={[0.04, 2.22, 1.08]} />
              <meshStandardMaterial color="#334155" roughness={0.45} />
            </mesh>
          </group>
        </>
      )}

      {/* Split AC Unit */}
      <mesh position={[width / 2 - 0.16, height - 0.55, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <boxGeometry args={[1.05, 0.28, 0.22]} />
        <meshStandardMaterial color="#f6f5f2" roughness={0.32} />
      </mesh>

      {/* Warm recessed ceiling LED panels (mounted ONLY when ceiling is visible) */}
      {showCeiling && lights.map((p, i) => (
        <group key={i} position={p}>
          <mesh>
            <boxGeometry args={[0.64, 0.025, 0.64]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.45} />
          </mesh>
          <mesh position={[0, -0.015, 0]}>
            <planeGeometry args={[0.56, 0.56]} />
            <meshStandardMaterial color="#fffaf0" emissive="#fef3c7" emissiveIntensity={0.65} />
          </mesh>
        </group>
      ))}
      {showCeiling && showFans && (
        <>
          <CeilingFanUnit position={[-width * 0.2, height - 0.28, 0]} />
          <CeilingFanUnit position={[width * 0.2, height - 0.28, 0]} />
        </>
      )}
    </>
  );
}

export default function RealisticRoomShell(props) {
  return (
    <Suspense fallback={null}>
      <ShellInner {...props} />
    </Suspense>
  );
}
