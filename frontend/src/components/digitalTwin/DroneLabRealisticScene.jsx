import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Environment, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { DRONE_LAB_SCENE_CONFIG, buildBenchPositions } from './droneLabSceneConfig';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';

const DESK_MODEL_URL = '/models/metal_office_desk/metal_office_desk_1k.gltf';
const CHAIR_MODEL_URL = '/models/SchoolChair_01/SchoolChair_01_1k.gltf';
const HDRI_URL = '/textures/small_empty_room_1_1k.hdr';

useGLTF.preload(DESK_MODEL_URL);
useGLTF.preload(CHAIR_MODEL_URL);

// Module-level shared canvas texture caches (created once, reused everywhere)
const SIGN_TEX_CACHE = new Map();
const MONITOR_TEX_CACHE = new Map();
let LANDING_PAD_TEX = null;

function getSignTexture(text, fg = '#0f172a', bg = '#ffffff', border = fg, w = 256, h = 128) {
  const key = `${text}|${fg}|${bg}|${w}|${h}`;
  if (SIGN_TEX_CACHE.has(key)) return SIGN_TEX_CACHE.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = fg;
  ctx.font = '800 28px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = String(text).split('\n');
  lines.forEach((ln, idx) => {
    const y = h / 2 + (idx - (lines.length - 1) / 2) * 34;
    ctx.fillText(ln, w / 2, y);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  SIGN_TEX_CACHE.set(key, tex);
  return tex;
}

function getMonitorTexture(statusKey) {
  if (MONITOR_TEX_CACHE.has(statusKey)) return MONITOR_TEX_CACHE.get(statusKey);
  const metaMap = {
    recorded: { bar: '#16a34a', text: '✓ ACTIVE', sub: 'PC RECORDED' },
    unrecorded: { bar: '#64748b', text: '⊘ NOT RECORDED', sub: 'NO PC IN DB' },
    occupied: { bar: '#dc2626', text: '● OCCUPIED', sub: 'APPROXIMATE' },
  };
  const m = metaMap[statusKey] || metaMap.unrecorded;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 144);
  ctx.fillStyle = m.bar;
  ctx.fillRect(0, 0, 256, 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(m.text, 128, 72);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 15px Inter, system-ui, sans-serif';
  ctx.fillText(m.sub, 128, 112);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  MONITOR_TEX_CACHE.set(statusKey, tex);
  return tex;
}

function getLandingPadTexture() {
  if (LANDING_PAD_TEX) return LANDING_PAD_TEX;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 512, 512);
  ctx.beginPath();
  ctx.arc(256, 256, 232, 0, Math.PI * 2);
  ctx.fillStyle = '#ea580c';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(256, 256, 200, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(256, 256, 178, 0, Math.PI * 2);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 210px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('H', 256, 270);
  LANDING_PAD_TEX = new THREE.CanvasTexture(canvas);
  LANDING_PAD_TEX.colorSpace = THREE.SRGBColorSpace;
  return LANDING_PAD_TEX;
}

function extractNormalizedParts(scene, targetHeight) {
  const parts = [];
  scene.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bbox.getSize(size);
  bbox.getCenter(center);
  const scale = size.y > 0.001 ? targetHeight / size.y : 1;
  const offset = new THREE.Vector3(-center.x, -bbox.min.y, -center.z);
  scene.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      const geo = obj.geometry.clone();
      geo.applyMatrix4(obj.matrixWorld);
      geo.translate(offset.x, offset.y, offset.z);
      geo.scale(scale, scale, scale);
      parts.push({ geometry: geo, material: obj.material });
    }
  });
  return { parts };
}

function InstancedGLTF({ parts, transforms }) {
  const refs = useRef([]);
  useEffect(() => {
    const dummy = new THREE.Object3D();
    parts.forEach((_, pIdx) => {
      const mesh = refs.current[pIdx];
      if (!mesh) return;
      transforms.forEach((tr, i) => {
        dummy.position.set(tr.position[0], tr.position[1], tr.position[2]);
        dummy.rotation.set(0, tr.rotationY || 0, 0);
        dummy.scale.setScalar(tr.scale || 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }, [parts, transforms]);
  if (!transforms.length) return null;
  return (
    <>
      {parts.map((part, pIdx) => (
        <instancedMesh
          key={pIdx}
          ref={(el) => { refs.current[pIdx] = el; }}
          args={[part.geometry, part.material, transforms.length]}
          castShadow
          receiveShadow
        />
      ))}
    </>
  );
}

function QuadcopterModel({ position }) {
  return (
    <group position={position}>
      {/* Stand */}
      <mesh position={[0, 0.055, 0]}>
        <cylinderGeometry args={[0.04, 0.065, 0.11, 12]} />
        <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Carbon X-Frame arms */}
      <mesh position={[0, 0.125, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <boxGeometry args={[0.46, 0.016, 0.035]} />
        <meshStandardMaterial color="#1e293b" metalness={0.35} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.125, 0]} rotation={[0, -Math.PI / 4, 0]} castShadow>
        <boxGeometry args={[0.46, 0.016, 0.035]} />
        <meshStandardMaterial color="#1e293b" metalness={0.35} roughness={0.35} />
      </mesh>
      {/* Flight controller stack + LiPo battery pack */}
      <mesh position={[0, 0.145, 0]}>
        <boxGeometry args={[0.1, 0.025, 0.1]} />
        <meshStandardMaterial color="#0284c7" roughness={0.35} metalness={0.25} />
      </mesh>
      <mesh position={[0, 0.175, 0]}>
        <boxGeometry args={[0.09, 0.035, 0.055]} />
        <meshStandardMaterial color="#2563eb" roughness={0.5} />
      </mesh>
      {/* 4 BLDC motors + 2-blade propellers */}
      {[
        [-0.15, 0.138, -0.15],
        [0.15, 0.138, -0.15],
        [-0.15, 0.138, 0.15],
        [0.15, 0.138, 0.15],
      ].map((p, i) => (
        <group key={i} position={p}>
          <mesh position={[0, 0.018, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.036, 12]} />
            <meshStandardMaterial color={i < 2 ? '#dc2626' : '#0f172a'} metalness={0.65} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.04, 0]} rotation={[0, i * 0.7, 0]}>
            <boxGeometry args={[0.18, 0.005, 0.022]} />
            <meshStandardMaterial color="#334155" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function AssemblyBench({ bench, pos, occupiedSeats, isSelected, onClick }) {
  const benchW = 2.45;
  const benchD = 0.95;
  const monitorTex = useMemo(
    () => getMonitorTexture(occupiedSeats > 0 ? 'occupied' : bench?.pc ? 'recorded' : 'unrecorded'),
    [bench?.pc, occupiedSeats]
  );

  return (
    <group
      position={pos}
      onClick={(e) => {
        e.stopPropagation();
        onClick(bench);
      }}
    >
      {/* Benchtop */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[benchW, 0.05, benchD]} />
        <meshStandardMaterial color={isSelected ? '#93c5fd' : '#c8a274'} roughness={0.62} />
      </mesh>
      {/* Steel legs */}
      {[
        [-benchW / 2 + 0.08, 0.39, -benchD / 2 + 0.08],
        [benchW / 2 - 0.08, 0.39, -benchD / 2 + 0.08],
        [-benchW / 2 + 0.08, 0.39, benchD / 2 - 0.08],
        [benchW / 2 - 0.08, 0.39, benchD / 2 - 0.08],
      ].map((lp, idx) => (
        <mesh key={idx} position={lp} castShadow>
          <boxGeometry args={[0.055, 0.78, 0.055]} />
          <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      {/* ESD mat */}
      <mesh position={[-0.2, 0.809, 0.08]} receiveShadow>
        <boxGeometry args={[0.98, 0.008, 0.56]} />
        <meshStandardMaterial color="#0f766e" roughness={0.85} />
      </mesh>
      {/* Quadcopter on stand */}
      <QuadcopterModel position={[-0.2, 0.812, 0.08]} />
      {/* Soldering station */}
      <group position={[0.52, 0.805, -0.18]}>
        <mesh position={[0, 0.055, 0]} castShadow>
          <boxGeometry args={[0.17, 0.11, 0.14]} />
          <meshStandardMaterial color="#334155" roughness={0.45} />
        </mesh>
        <mesh position={[0.09, 0.06, 0.07]} rotation={[0.5, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.18, 8]} />
          <meshStandardMaterial color="#f97316" />
        </mesh>
      </group>
      {/* Multimeter */}
      <mesh position={[0.48, 0.822, 0.18]} castShadow>
        <boxGeometry args={[0.09, 0.032, 0.15]} />
        <meshStandardMaterial color="#eab308" roughness={0.45} />
      </mesh>
      {/* Red tool kit */}
      <mesh position={[0.88, 0.848, 0.1]} castShadow>
        <boxGeometry args={[0.28, 0.085, 0.18]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.5} />
      </mesh>
      {/* Monitor (shared status texture: text + icon, never colour alone) */}
      <group position={[-0.88, 0.805, -0.24]}>
        <mesh position={[0, 0.16, 0]} castShadow>
          <boxGeometry args={[0.44, 0.27, 0.03]} />
          <meshStandardMaterial color={bench?.pc ? '#0f172a' : '#64748b'} roughness={0.35} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0.16, 0.018]}>
          <planeGeometry args={[0.4, 0.23]} />
          <meshStandardMaterial map={monitorTex} roughness={0.25} />
        </mesh>
      </group>
      {/* Props-removed safety strip */}
      <mesh position={[0, 0.809, benchD / 2 - 0.03]}>
        <boxGeometry args={[benchW - 0.12, 0.012, 0.04]} />
        <meshStandardMaterial color={bench?.props_removed_verified ? '#16a34a' : '#f59e0b'} />
      </mesh>
    </group>
  );
}

function FlightCage({ cfg, isIllustrative }) {
  const { width: w, depth: d, height: h, position } = cfg;
  const padTex = useMemo(() => getLandingPadTexture(), []);
  const illTex = useMemo(
    () => (isIllustrative ? getSignTexture('ILLUSTRATIVE\nNOT IN RECORDS', '#92400e', '#fef3c7', '#d97706', 320, 110) : null),
    [isIllustrative]
  );

  return (
    <group position={position}>
      {/* Corner truss posts */}
      {[
        [-w / 2, h / 2, -d / 2],
        [w / 2, h / 2, -d / 2],
        [-w / 2, h / 2, d / 2],
        [w / 2, h / 2, d / 2],
      ].map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.09, h, 0.09]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} />
        </mesh>
      ))}
      {/* Top ring beams */}
      <mesh position={[0, h, -d / 2]}><boxGeometry args={[w, 0.08, 0.08]} /><meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} /></mesh>
      <mesh position={[0, h, d / 2]}><boxGeometry args={[w, 0.08, 0.08]} /><meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} /></mesh>
      <mesh position={[-w / 2, h, 0]}><boxGeometry args={[0.08, 0.08, d]} /><meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} /></mesh>
      <mesh position={[w / 2, h, 0]}><boxGeometry args={[0.08, 0.08, d]} /><meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} /></mesh>
      {/* Fine transparent netting */}
      <mesh position={[0, h / 2, -d / 2]}><planeGeometry args={[w, h]} /><meshStandardMaterial color="#38bdf8" transparent opacity={0.14} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, h / 2, d / 2]}><planeGeometry args={[w, h]} /><meshStandardMaterial color="#38bdf8" transparent opacity={0.14} side={THREE.DoubleSide} /></mesh>
      <mesh position={[-w / 2, h / 2, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[d, h]} /><meshStandardMaterial color="#38bdf8" transparent opacity={0.14} side={THREE.DoubleSide} /></mesh>
      <mesh position={[w / 2, h / 2, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[d, h]} /><meshStandardMaterial color="#38bdf8" transparent opacity={0.14} side={THREE.DoubleSide} /></mesh>
      {/* Landing Pad */}
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.35, 32]} />
        <meshStandardMaterial map={padTex} roughness={0.7} />
      </mesh>
      {/* Optional illustrative badge when DB has_flight_cage == false */}
      {illTex && (
        <mesh position={[0, h + 0.38, 0]}>
          <planeGeometry args={[2.2, 0.72]} />
          <meshBasicMaterial map={illTex} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function CeilingFan({ position }) {
  const ref = useRef();
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 2.0;
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.32, 8]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.5} roughness={0.35} />
      </mesh>
      <group ref={ref}>
        <mesh><cylinderGeometry args={[0.11, 0.11, 0.07, 14]} /><meshStandardMaterial color="#f8fafc" roughness={0.3} /></mesh>
        {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((a, i) => (
          <group key={i} rotation={[0, a, 0]}>
            <mesh position={[0.38, 0, 0]} castShadow><boxGeometry args={[0.62, 0.015, 0.12]} /><meshStandardMaterial color="#e2e8f0" roughness={0.35} /></mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

function FPSCounter({ onFps }) {
  const f = useRef(0);
  const t = useRef(0);
  useFrame((_, dt) => {
    f.current += 1;
    t.current += dt;
    if (t.current >= 0.75) {
      onFps(Math.round(f.current / t.current));
      f.current = 0;
      t.current = 0;
    }
  });
  return null;
}

function PresetDriver({ target, controlsRef }) {
  const { camera } = useThree();
  const gp = useRef(null);
  const gl = useRef(null);
  const last = useRef(null);
  useEffect(() => {
    if (!target || target.id === last.current) return;
    last.current = target.id;
    gp.current = new THREE.Vector3(...target.pos);
    gl.current = new THREE.Vector3(...target.target);
  }, [target]);
  useFrame((_, dt) => {
    if (!gp.current || !gl.current) return;
    const s = Math.min(1, dt * 7);
    camera.position.lerp(gp.current, s);
    if (controlsRef?.current) {
      controlsRef.current.target.lerp(gl.current, s);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(gp.current) < 0.05) {
      gp.current = null;
      gl.current = null;
    }
  });
  return null;
}

function SceneContent({
  teamBenches,
  occupiedPerBench,
  selectedBenchId,
  onSelectBench,
  onSelectRack,
  onSelectCharging,
  showCage,
  hasFlightCageInDb,
  lipoCount,
  hasDamagedBattery,
  isTopView,
  onLoaded,
  onFps,
}) {
  const cfg = DRONE_LAB_SCENE_CONFIG;
  const { width, depth, height } = cfg.dimensions;

  const deskGltf = useGLTF(DESK_MODEL_URL);
  const chairGltf = useGLTF(CHAIR_MODEL_URL);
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
      t.repeat.set(9, 7);
      t.needsUpdate = true;
    });
    floorDiff.colorSpace = THREE.SRGBColorSpace;
    [wallDiff, wallNor, wallRough].forEach((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(6, 1.8);
      t.needsUpdate = true;
    });
    wallDiff.colorSpace = THREE.SRGBColorSpace;
    if (onLoaded) onLoaded();
  }, [floorDiff, floorNor, floorRough, wallDiff, wallNor, wallRough, onLoaded]);

  const deskNorm = useMemo(() => extractNormalizedParts(deskGltf.scene, 0.75), [deskGltf.scene]);
  const chairNorm = useMemo(() => extractNormalizedParts(chairGltf.scene, 0.86), [chairGltf.scene]);
  const benchPositions = useMemo(() => buildBenchPositions(teamBenches.length), [teamBenches.length]);

  // GPU-instanced 50 student chairs + 1 instructor chair (1 instanced draw call set!)
  const chairTransforms = useMemo(() => {
    const list = [];
    benchPositions.forEach((bp, bi) => {
      const cap = teamBenches[bi]?.seat_capacity || cfg.defaultSeatsPerBench;
      const spread = 1.95;
      for (let s = 0; s < cap; s++) {
        const lx = cap === 1 ? 0 : -spread / 2 + (s * spread) / (cap - 1);
        list.push({ position: [bp[0] + lx, 0, bp[2] + 0.65], rotationY: Math.PI });
      }
    });
    list.push({ position: [cfg.instructorDesk.position[0], 0, cfg.instructorDesk.position[2] - 0.62], rotationY: 0 });
    return list;
  }, [benchPositions, teamBenches, cfg]);

  const deskTransforms = useMemo(() => [{ position: cfg.instructorDesk.position, rotationY: Math.PI }], [cfg]);

  const cabBadgeTex = useMemo(() => {
    if (lipoCount === 0) return getSignTexture('NO BATTERY\nDATA', '#334155', '#e2e8f0', '#64748b', 256, 110);
    if (hasDamagedBattery) return getSignTexture('⚠ DAMAGED\nBATTERY', '#991b1b', '#fee2e2', '#dc2626', 256, 110);
    return getSignTexture('LiPo CABINET\nMONITORED', '#1e40af', '#dbeafe', '#2563eb', 256, 110);
  }, [lipoCount, hasDamagedBattery]);

  return (
    <>
      <FPSCounter onFps={onFps} />
      <Environment files={HDRI_URL} environmentIntensity={0.65} />
      <hemisphereLight args={['#f8fafc', '#cbd5e1', 0.65]} />
      <directionalLight position={[10, 14, 10]} intensity={1.05} castShadow shadow-mapSize={[1024, 1024]} />

      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial map={floorDiff} normalMap={floorNor} roughnessMap={floorRough} roughness={0.55} />
      </mesh>

      {/* Auto-fading walls */}
      <AutoFadeWall position={[0, height / 2, -depth / 2]} args={[width, height, 0.14]} normal={[0, 0, -1]} color="#f8fafc" map={wallDiff} normalMap={wallNor} roughnessMap={wallRough} roughness={0.9} />
      <AutoFadeWall position={[0, height / 2, depth / 2]} args={[width, height, 0.14]} normal={[0, 0, 1]} color="#f8fafc" map={wallDiff} normalMap={wallNor} roughnessMap={wallRough} roughness={0.9} />
      <AutoFadeWall position={[-width / 2, height / 2, 0]} args={[0.14, height, depth]} normal={[-1, 0, 0]} color="#f8fafc" map={wallDiff} normalMap={wallNor} roughnessMap={wallRough} roughness={0.9} />
      <AutoFadeWall position={[width / 2, height / 2, 0]} args={[0.14, height, depth]} normal={[1, 0, 0]} color="#f8fafc" map={wallDiff} normalMap={wallNor} roughnessMap={wallRough} roughness={0.9} />

      {/* Ceiling (auto-hidden in Top View) */}
      {!isTopView && (
        <mesh position={[0, height, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[width, depth]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.95} />
        </mesh>
      )}

      {/* Windows, Door, ACs, Fans, Lights */}
      {cfg.windows.map((w, i) => (
        <mesh key={i} position={w.position}>
          <boxGeometry args={[w.width, w.height, 0.08]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.45} roughness={0.1} />
        </mesh>
      ))}
      <mesh position={[cfg.door.position[0], cfg.door.height / 2, cfg.door.position[2]]} castShadow>
        <boxGeometry args={[0.08, cfg.door.height, cfg.door.width]} />
        <meshStandardMaterial color="#7c5a3c" roughness={0.7} />
      </mesh>
      {cfg.acUnits.map((ac, i) => (
        <mesh key={i} position={ac.position} rotation={[0, ac.rotationY, 0]}>
          <boxGeometry args={[1.1, 0.32, 0.24]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>
      ))}
      {!isTopView && cfg.ceilingFans.map((f, i) => <CeilingFan key={i} position={f.position} />)}
      {!isTopView && cfg.lights.map((l, i) => (
        <mesh key={i} position={l.position}>
          <boxGeometry args={[0.65, 0.03, 0.65]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.15} />
        </mesh>
      ))}

      {/* Safety signs */}
      {cfg.safetySigns.map((s, i) => {
        const tex = getSignTexture(s.text, s.color, s.bg, s.color);
        return (
          <mesh key={i} position={s.position} rotation={[0, s.rotationY, 0]}>
            <planeGeometry args={[1.15, 0.56]} />
            <meshBasicMaterial map={tex} side={THREE.DoubleSide} />
          </mesh>
        );
      })}

      {/* Tool wall pegboard */}
      <mesh position={cfg.toolWall.position} rotation={[0, cfg.toolWall.rotationY, 0]}>
        <boxGeometry args={[cfg.toolWall.width, cfg.toolWall.height, 0.06]} />
        <meshStandardMaterial color="#334155" roughness={0.65} metalness={0.3} />
      </mesh>

      {/* Spare-parts shelving rack (clickable) */}
      <group position={cfg.partsRack.position} rotation={[0, cfg.partsRack.rotationY, 0]} onClick={(e) => { e.stopPropagation(); onSelectRack?.(); }}>
        <mesh position={[0, 1.0, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.8, 2.0, 0.55]} />
          <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.45} />
        </mesh>
      </group>

      {/* LiPo Charging Cabinet (shows "No battery data" when 0 batteries recorded) */}
      <group position={cfg.chargingCabinet.position} rotation={[0, cfg.chargingCabinet.rotationY, 0]} onClick={(e) => { e.stopPropagation(); onSelectCharging?.(); }}>
        <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.35, 1.8, 0.62]} />
          <meshStandardMaterial color={lipoCount === 0 ? '#64748b' : hasDamagedBattery ? '#991b1b' : '#334155'} metalness={0.55} roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.25, 0.32]}>
          <planeGeometry args={[1.15, 0.5]} />
          <meshBasicMaterial map={cabBadgeTex} />
        </mesh>
      </group>

      {/* Fire extinguisher */}
      <group position={cfg.fireExtinguisher.position}>
        <mesh position={[0, 0.32, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 0.64, 14]} />
          <meshStandardMaterial color="#dc2626" roughness={0.35} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0.68, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.08, 10]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
      </group>

      {/* Netted flight test cage (local show/hide toggle; labelled illustrative when false in DB) */}
      {showCage && <FlightCage cfg={cfg.flightCage} isIllustrative={!hasFlightCageInDb} />}

      {/* GPU-instanced Poly Haven instructor desk + 51 chairs */}
      <InstancedGLTF parts={deskNorm.parts} transforms={deskTransforms} />
      <InstancedGLTF parts={chairNorm.parts} transforms={chairTransforms} />

      {/* 10 Assembly benches */}
      {teamBenches.map((b, i) => (
        <AssemblyBench
          key={b.id}
          bench={b}
          pos={benchPositions[i]}
          occupiedSeats={occupiedPerBench[b.id] || 0}
          isSelected={selectedBenchId === b.id}
          onClick={onSelectBench}
        />
      ))}
    </>
  );
}

export default function DroneLabRealisticScene({
  teamBenches = [],
  occupiedPerBench = {},
  selectedBenchId = null,
  onSelectBench,
  onSelectRack,
  onSelectCharging,
  hasFlightCageInDb = false,
  lipoCount = 0,
  hasDamagedBattery = false,
}) {
  const startRef = useRef(performance.now());
  const controlsRef = useRef();
  const [loadMs, setLoadMs] = useState(null);
  const [fps, setFps] = useState(null);
  const [showCage, setShowCage] = useState(true);
  const [activePreset, setActivePreset] = useState('overview');
  const [presetTarget, setPresetTarget] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);

  const presets = useMemo(
    () => ({
      overview: { pos: [14, 10.5, 15], target: [0, 0.8, 0] },
      top: { pos: [0, 22, 0.1], target: [0, 0, 0] },
      inside: { pos: [-2.5, 1.7, 5.8], target: [0, 1.2, -3.5] },
      cage: { pos: [10.5, 2.4, 4.2], target: [6.0, 1.2, -0.5] },
    }),
    []
  );

  const goPreset = (k) => {
    setActivePreset(k);
    setAutoRotate(false);
    setPresetTarget({ id: Date.now() + Math.random(), ...presets[k] });
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '560px', borderRadius: '12px', overflow: 'hidden', background: '#e2e8f0', border: '1px solid #cbd5e1' }}>
      <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 10, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', pointerEvents: 'none' }}>
        <div style={{ display: 'flex', gap: '4px', pointerEvents: 'auto', flexWrap: 'wrap' }}>
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'top', label: 'Top View' },
            { id: 'inside', label: 'Inside View' },
            { id: 'cage', label: 'Flight Cage' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => goPreset(p.id)}
              style={{
                padding: '4px 9px',
                borderRadius: '6px',
                border: activePreset === p.id ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                background: activePreset === p.id ? '#1d4ed8' : 'rgba(255,255,255,0.92)',
                color: activePreset === p.id ? '#fff' : '#0f172a',
                fontSize: '0.73rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowCage((v) => !v)}
            style={{
              padding: '4px 9px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: showCage ? '#fef3c7' : '#ffffff',
              color: '#92400e',
              fontSize: '0.73rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {showCage ? 'Hide Cage' : 'Show Cage'}
          </button>
        </div>
      </div>

      <Canvas shadows camera={{ position: presets.overview.pos, fov: 45, near: 0.1, far: 140 }}>
        <color attach="background" args={['#e2e8f0']} />
        <Suspense fallback={null}>
          <SceneContent
            teamBenches={teamBenches}
            occupiedPerBench={occupiedPerBench}
            selectedBenchId={selectedBenchId}
            onSelectBench={onSelectBench}
            onSelectRack={onSelectRack}
            onSelectCharging={onSelectCharging}
            showCage={showCage}
            hasFlightCageInDb={hasFlightCageInDb}
            lipoCount={lipoCount}
            hasDamagedBattery={hasDamagedBattery}
            isTopView={activePreset === 'top'}
            onFps={setFps}
            onLoaded={() => {
              if (loadMs === null) setLoadMs(Math.round(performance.now() - startRef.current));
            }}
          />
        </Suspense>
        <PresetDriver target={presetTarget} controlsRef={controlsRef} />
        <SharedOrbitRig
          controlsRef={controlsRef}
          defaultPosition={presets.overview.pos}
          defaultTarget={presets.overview.target}
          minDistance={2}
          maxDistance={36}
          autoRotate={autoRotate}
          rotateSignal={rotateSignal}
          onUserInteract={() => setAutoRotate(false)}
        />
      </Canvas>

      <div style={{ position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
        <CameraControlsBar
          autoRotate={autoRotate}
          onRotateLeft={() => setRotateSignal({ id: Date.now() + Math.random(), action: 'left' })}
          onRotateRight={() => setRotateSignal({ id: Date.now() + Math.random(), action: 'right' })}
          onToggleAutoRotate={() => setAutoRotate((v) => !v)}
          onReset={() => goPreset('overview')}
        />
      </div>
    </div>
  );
}
