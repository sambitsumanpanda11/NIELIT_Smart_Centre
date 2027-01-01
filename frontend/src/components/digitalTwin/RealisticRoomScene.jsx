import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Environment, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { STATUS_META } from './roomLayoutAdapter';
import { buildRoomSceneConfig } from './roomSceneConfig';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';

const DESK_MODEL_URL = '/models/metal_office_desk/metal_office_desk_1k.gltf';
const CHAIR_MODEL_URL = '/models/SchoolChair_01/SchoolChair_01_1k.gltf';
const HDRI_URL = '/textures/small_empty_room_1_1k.hdr';

useGLTF.preload(DESK_MODEL_URL);
useGLTF.preload(CHAIR_MODEL_URL);

// 4 shared canvas textures total (one per status, never one per PC)
const SHARED_SCREEN_CACHE = new Map();

function getSharedStatusScreenTexture(statusKey) {
  const key = STATUS_META[statusKey] ? statusKey : 'vacant';
  if (SHARED_SCREEN_CACHE.has(key)) return SHARED_SCREEN_CACHE.get(key);

  const meta = STATUS_META[key];
  const icon =
    key === 'vacant' ? '✓' :
    key === 'occupied' ? '●' :
    key === 'offline' ? '⊘' : '⚠';

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');

  // Dark bezel-friendly screen background with soft gradient
  const grad = ctx.createLinearGradient(0, 0, 256, 144);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 144);

  // Subtle top bar
  ctx.fillStyle = meta.color;
  ctx.fillRect(0, 0, 256, 14);

  // Status icon + text (never colour alone)
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 34px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${icon} ${meta.short}`, 128, 76);

  ctx.fillStyle = meta.border;
  ctx.font = '600 15px Inter, system-ui, sans-serif';
  ctx.fillText(meta.label.toUpperCase(), 128, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  SHARED_SCREEN_CACHE.set(key, tex);
  return tex;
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
  return {
    parts,
    scaledHeight: size.y * scale,
    scaledWidth: size.x * scale,
    scaledDepth: size.z * scale,
  };
}

function InstancedGLTFGroup({ parts, transforms }) {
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

function CeilingFan({ position }) {
  const bladesRef = useRef();
  useFrame((_, delta) => {
    if (bladesRef.current) bladesRef.current.rotation.y += delta * 2.2;
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.28, 8]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.5} />
      </mesh>
      <group ref={bladesRef}>
        <mesh>
          <cylinderGeometry args={[0.11, 0.11, 0.07, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.4} />
        </mesh>
        {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((ang, i) => (
          <group key={i} rotation={[0, ang, 0]}>
            <mesh position={[0.36, 0, 0]} castShadow>
              <boxGeometry args={[0.58, 0.015, 0.12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.35} metalness={0.25} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

function WorkstationUnit({ seat, deskTopY, seatInfo, isSelected, onSelect }) {
  const statusKey = seatInfo?.status || 'vacant';
  const meta = STATUS_META[statusKey] || STATUS_META.vacant;
  const screenTex = useMemo(() => getSharedStatusScreenTexture(statusKey), [statusKey]);

  return (
    <group
      position={[seat.deskPos[0], deskTopY, seat.deskPos[2]]}
      rotation={[0, 0, 0]}
      onClick={(e) => {
        e.stopPropagation();
        if (onSelect) onSelect(seat, seatInfo);
      }}
    >
      {/* Monitor stand base */}
      <mesh position={[0, 0.01, -0.18]} castShadow receiveShadow>
        <boxGeometry args={[0.2, 0.02, 0.16]} />
        <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.6} />
      </mesh>
      {/* Monitor neck */}
      <mesh position={[0, 0.14, -0.22]} castShadow>
        <boxGeometry args={[0.045, 0.24, 0.03]} />
        <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.65} />
      </mesh>
      {/* Bevelled monitor housing */}
      <mesh position={[0, 0.29, -0.18]} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.34, 0.028]} />
        <meshStandardMaterial color={isSelected ? '#2563eb' : '#0f172a'} roughness={0.3} metalness={0.5} />
      </mesh>
      {/* Shared status screen (text + icon, never colour alone) */}
      <mesh position={[0, 0.29, -0.164]}>
        <planeGeometry args={[0.51, 0.29]} />
        <meshStandardMaterial
          map={screenTex}
          emissive={meta.emissive}
          emissiveIntensity={0.22}
          roughness={0.2}
        />
      </mesh>

      {/* Keyboard */}
      <mesh position={[0, 0.012, 0.12]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.02, 0.14]} />
        <meshStandardMaterial color="#1e293b" roughness={0.6} metalness={0.2} />
      </mesh>
      {/* Mouse */}
      <mesh position={[0.29, 0.015, 0.12]} castShadow>
        <boxGeometry args={[0.06, 0.026, 0.1]} />
        <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.2} />
      </mesh>

      {/* Vented PC tower on right edge */}
      <mesh position={[0.45, 0.2, -0.05]} castShadow receiveShadow>
        <boxGeometry args={[0.18, 0.4, 0.38]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.45} />
      </mesh>
      {/* Tower power/status LED */}
      <mesh position={[0.45, 0.36, 0.142]}>
        <boxGeometry args={[0.06, 0.018, 0.008]} />
        <meshStandardMaterial color={meta.color} emissive={meta.emissive} emissiveIntensity={1.1} />
      </mesh>
    </group>
  );
}

function ClassroomSeatBadge({ seat, deskTopY, seatInfo, isSelected, onSelect }) {
  const statusKey = seatInfo?.status || 'vacant';
  const meta = STATUS_META[statusKey] || STATUS_META.vacant;
  const screenTex = useMemo(() => getSharedStatusScreenTexture(statusKey), [statusKey]);

  return (
    <group
      position={[seat.deskPos[0], deskTopY, seat.deskPos[2]]}
      onClick={(e) => {
        e.stopPropagation();
        if (onSelect) onSelect(seat, seatInfo);
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.48, 0.27]} />
        <meshStandardMaterial
          map={screenTex}
          emissive={meta.emissive}
          emissiveIntensity={isSelected ? 0.55 : 0.16}
          roughness={0.35}
        />
      </mesh>
    </group>
  );
}

function FPSReporter({ onFps }) {
  const frames = useRef(0);
  const acc = useRef(0);
  useFrame((_, delta) => {
    frames.current += 1;
    acc.current += delta;
    if (acc.current >= 0.75) {
      onFps(Math.round(frames.current / acc.current));
      frames.current = 0;
      acc.current = 0;
    }
  });
  return null;
}

function RoomContent({ config, seatStatusMap, selectedSeatId, onSelectSeat, isTopView, onLoaded, onFps }) {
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
    const repX = Math.max(1, Math.round(config.dimensions.width / 1.8));
    const repZ = Math.max(1, Math.round(config.dimensions.depth / 1.8));
    [floorDiff, floorNor, floorRough].forEach((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repZ);
      t.needsUpdate = true;
    });
    floorDiff.colorSpace = THREE.SRGBColorSpace;
    [wallDiff, wallNor, wallRough].forEach((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(Math.max(1, Math.round(config.dimensions.width / 3)), 1.5);
      t.needsUpdate = true;
    });
    wallDiff.colorSpace = THREE.SRGBColorSpace;
    if (onLoaded) onLoaded();
  }, [config.dimensions.width, config.dimensions.depth, floorDiff, floorNor, floorRough, wallDiff, wallNor, wallRough, onLoaded]);

  const deskNorm = useMemo(() => extractNormalizedParts(deskGltf.scene, 0.75), [deskGltf.scene]);
  const chairNorm = useMemo(() => extractNormalizedParts(chairGltf.scene, 0.86), [chairGltf.scene]);

  const deskTransforms = useMemo(
    () => [
      ...config.seats.map((s) => ({ position: s.deskPos, rotationY: 0 })),
      { position: config.instructorDesk.position, rotationY: Math.PI },
    ],
    [config]
  );

  const chairTransforms = useMemo(
    () => [
      ...config.seats.map((s) => ({ position: s.chairPos, rotationY: Math.PI })),
      {
        position: [config.instructorDesk.position[0], 0, config.instructorDesk.position[2] - 0.62],
        rotationY: 0,
      },
    ],
    [config]
  );

  const { width, depth, height } = config.dimensions;

  return (
    <>
      <FPSReporter onFps={onFps} />
      <Environment files={HDRI_URL} environmentIntensity={0.65} />
      <hemisphereLight args={['#f8fafc', '#cbd5e1', 0.65]} />
      <directionalLight
        position={[width * 0.6, height * 2.2, depth * 0.7]}
        intensity={1.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-width * 0.8}
        shadow-camera-right={width * 0.8}
        shadow-camera-top={depth * 0.8}
        shadow-camera-bottom={-depth * 0.8}
      />

      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial map={floorDiff} normalMap={floorNor} roughnessMap={floorRough} roughness={0.55} />
      </mesh>

      {/* Walls (AutoFadeWall hides camera-facing walls so 360° orbit never blocks view) */}
      <AutoFadeWall
        position={[0, height / 2, -depth / 2]}
        args={[width, height, 0.14]}
        normal={[0, 0, -1]}
        color="#f8fafc"
        map={wallDiff}
        normalMap={wallNor}
        roughnessMap={wallRough}
        roughness={0.9}
      />
      <AutoFadeWall
        position={[0, height / 2, depth / 2]}
        args={[width, height, 0.14]}
        normal={[0, 0, 1]}
        color="#f8fafc"
        map={wallDiff}
        normalMap={wallNor}
        roughnessMap={wallRough}
        roughness={0.9}
      />
      <AutoFadeWall
        position={[-width / 2, height / 2, 0]}
        args={[0.14, height, depth]}
        normal={[-1, 0, 0]}
        color="#f8fafc"
        map={wallDiff}
        normalMap={wallNor}
        roughnessMap={wallRough}
        roughness={0.9}
      />
      <AutoFadeWall
        position={[width / 2, height / 2, 0]}
        args={[0.14, height, depth]}
        normal={[1, 0, 0]}
        color="#f8fafc"
        map={wallDiff}
        normalMap={wallNor}
        roughnessMap={wallRough}
        roughness={0.9}
      />

      {/* Ceiling (auto-hidden in Top View) */}
      {!isTopView && (
        <mesh position={[0, height, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[width, depth]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.95} />
        </mesh>
      )}

      {/* Windows (glazed aluminum frames) */}
      {config.windows.map((w, i) => (
        <group key={i} position={w.position}>
          <mesh>
            <boxGeometry args={[0.08, w.height, w.width]} />
            <meshStandardMaterial color="#bae6fd" transparent opacity={0.45} roughness={0.1} metalness={0.2} />
          </mesh>
          <mesh position={[0.02, w.height / 2, 0]}>
            <boxGeometry args={[0.1, 0.06, w.width + 0.08]} />
            <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.7} />
          </mesh>
          <mesh position={[0.02, -w.height / 2, 0]}>
            <boxGeometry args={[0.12, 0.07, w.width + 0.1]} />
            <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.7} />
          </mesh>
        </group>
      ))}

      {/* Door */}
      <group position={[config.door.position[0], config.door.height / 2, config.door.position[2]]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.08, config.door.height, config.door.width]} />
          <meshStandardMaterial color="#7c5a3c" roughness={0.7} />
        </mesh>
        <mesh position={[-0.06, -0.05, 0.35]}>
          <sphereGeometry args={[0.035, 12, 12]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
        </mesh>
      </group>

      {/* Whiteboard */}
      <group position={config.whiteboard.position}>
        <mesh castShadow>
          <boxGeometry args={[config.whiteboard.width + 0.1, config.whiteboard.height + 0.1, 0.04]} />
          <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, 0.026]}>
          <planeGeometry args={[config.whiteboard.width, config.whiteboard.height]} />
          <meshStandardMaterial color="#ffffff" roughness={0.18} metalness={0.05} />
        </mesh>
      </group>

      {/* Ceiling Projector */}
      {!isTopView && (
        <group position={config.projector.position}>
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.36, 8]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh castShadow>
            <boxGeometry args={[0.38, 0.14, 0.3]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.2} />
          </mesh>
          <mesh position={[0, -0.01, -0.155]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.03, 16]} />
            <meshStandardMaterial color="#0ea5e9" emissive="#0284c7" emissiveIntensity={0.4} roughness={0.1} />
          </mesh>
        </group>
      )}

      {/* Split AC units */}
      {config.acUnits.map((ac, i) => (
        <mesh key={i} position={ac.position} rotation={[0, ac.rotationY, 0]} castShadow>
          <boxGeometry args={[1.05, 0.32, 0.24]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.15} />
        </mesh>
      ))}

      {/* Ceiling fans */}
      {!isTopView && config.ceilingFans.map((f, i) => <CeilingFan key={i} position={f.position} />)}

      {/* LED Panel Lights */}
      {!isTopView && config.lights.map((l, i) => (
        <mesh key={i} position={l.position}>
          <boxGeometry args={[0.6, 0.03, 0.6]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.2} />
        </mesh>
      ))}

      {/* Corner Server / Network Rack (labs only; decorative — never counted as equipment) */}
      {config.serverRack && (
        <group position={[config.serverRack.position[0], 1.05, config.serverRack.position[2]]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.7, 2.1, 0.75]} />
            <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0.38]}>
            <boxGeometry args={[0.62, 1.98, 0.02]} />
            <meshStandardMaterial color="#1e293b" transparent opacity={0.75} roughness={0.2} metalness={0.5} />
          </mesh>
        </group>
      )}

      {/* GPU-Instanced CC0 Poly Haven Desks & Chairs */}
      <InstancedGLTFGroup parts={deskNorm.parts} transforms={deskTransforms} />
      <InstancedGLTFGroup parts={chairNorm.parts} transforms={chairTransforms} />

      {/* Detailed procedural workstations (PC seats only; classrooms show clickable seat badge instead of fake PCs) */}
      {config.seats.map((seat) =>
        seat.hasPc ? (
          <WorkstationUnit
            key={seat.seatId}
            seat={seat}
            deskTopY={0.75}
            seatInfo={seatStatusMap?.[seat.seatId]}
            isSelected={selectedSeatId === seat.seatId}
            onSelect={onSelectSeat}
          />
        ) : (
          <ClassroomSeatBadge
            key={seat.seatId}
            seat={seat}
            deskTopY={0.76}
            seatInfo={seatStatusMap?.[seat.seatId]}
            isSelected={selectedSeatId === seat.seatId}
            onSelect={onSelectSeat}
          />
        )
      )}
    </>
  );
}

function PresetDriver({ presetTarget, controlsRef }) {
  const { camera } = useThree();
  const goalPos = useRef(null);
  const goalLook = useRef(null);
  const lastId = useRef(null);

  useEffect(() => {
    if (!presetTarget || presetTarget.id === lastId.current) return;
    lastId.current = presetTarget.id;
    goalPos.current = new THREE.Vector3(...presetTarget.pos);
    goalLook.current = new THREE.Vector3(...presetTarget.target);
  }, [presetTarget]);

  useFrame((_, delta) => {
    if (!goalPos.current || !goalLook.current) return;
    const step = Math.min(1, delta * 7);
    camera.position.lerp(goalPos.current, step);
    if (controlsRef?.current) {
      controlsRef.current.target.lerp(goalLook.current, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(goalPos.current) < 0.05) {
      goalPos.current = null;
      goalLook.current = null;
    }
  });
  return null;
}

export default function RealisticRoomScene({
  room,
  seatList = null,
  seatStatusMap = {},
  selectedSeatId = null,
  onSelectSeat,
}) {
  const startTimeRef = useRef(performance.now());
  const controlsRef = useRef();
  const [loadMs, setLoadMs] = useState(null);
  const [fps, setFps] = useState(null);
  const [activePreset, setActivePreset] = useState('overview');
  const [presetTarget, setPresetTarget] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);

  const config = useMemo(() => buildRoomSceneConfig(room, seatList), [room, seatList]);
  const { width, depth, height } = config.dimensions;

  const presets = useMemo(
    () => ({
      overview: { pos: [width * 0.85, height * 2.1, depth * 0.95], target: [0, 0.8, 0] },
      top: { pos: [0, Math.max(width, depth) * 1.25, 0.1], target: [0, 0, 0] },
      inside: { pos: [0, 1.55, depth * 0.42], target: [0, 1.15, -depth * 0.4] },
      front: { pos: [0, 2.2, -depth * 0.85], target: [0, 0.8, 0] },
    }),
    [width, depth, height]
  );

  const handlePreset = (key) => {
    setActivePreset(key);
    setAutoRotate(false);
    if (presets[key]) {
      setPresetTarget({ id: Date.now() + Math.random(), ...presets[key] });
    }
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '540px', borderRadius: '12px', overflow: 'hidden', background: '#e2e8f0', border: '1px solid #cbd5e1' }}>
      {/* Top HUD: presets + live FPS + load time + assumed note */}
      <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 10, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', pointerEvents: 'none' }}>
        <div style={{ display: 'flex', gap: '4px', pointerEvents: 'auto' }}>
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'top', label: 'Top View' },
            { id: 'inside', label: 'Inside View' },
            { id: 'front', label: 'Front' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handlePreset(p.id)}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                border: activePreset === p.id ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
                background: activePreset === p.id ? '#1d4ed8' : 'rgba(255,255,255,0.92)',
                color: activePreset === p.id ? '#ffffff' : '#0f172a',
                fontSize: '0.74rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <Canvas shadows camera={{ position: presets.overview.pos, fov: 45, near: 0.1, far: 120 }}>
        <color attach="background" args={['#e2e8f0']} />
        <Suspense fallback={null}>
          <RoomContent
            config={config}
            seatStatusMap={seatStatusMap}
            selectedSeatId={selectedSeatId}
            onSelectSeat={onSelectSeat}
            isTopView={activePreset === 'top'}
            onFps={setFps}
            onLoaded={() => {
              if (loadMs === null) setLoadMs(Math.round(performance.now() - startTimeRef.current));
            }}
          />
        </Suspense>
        <PresetDriver presetTarget={presetTarget} controlsRef={controlsRef} />
        <SharedOrbitRig
          controlsRef={controlsRef}
          defaultPosition={presets.overview.pos}
          defaultTarget={presets.overview.target}
          minDistance={1.5}
          maxDistance={32}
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
          onReset={() => handlePreset('overview')}
        />
      </div>
    </div>
  );
}
