import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { ContactShadows, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import RealisticRoomShell from './RealisticRoomShell';

const EXTINGUISHER_URL = '/models/korean_fire_extinguisher_01/korean_fire_extinguisher_01_1k.gltf';
useGLTF.preload(EXTINGUISHER_URL);

function makeSlideTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 420;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 1024, 420);
  bg.addColorStop(0, '#0f2547');
  bg.addColorStop(1, '#1e3a6e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 420);
  // Subtle accent bar
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 0, 1024, 10);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(58, 92, 86, 6);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText('NIELIT Smart Centre', 58, 162);
  ctx.fillStyle = '#bae6fd';
  ctx.font = '28px sans-serif';
  ctx.fillText('Seminar Hall · AUD-G10', 58, 212);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(58, 260, 420, 92);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '20px sans-serif';
  ctx.fillText('Workshops · Guest Lectures · Events', 82, 314);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeExitTexture(label = 'EXIT') {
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
  ctx.fillText(label, 68, 54);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSpeakerGrilleTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#1f2937';
  for (let y = 4; y < 256; y += 6) {
    for (let x = 4; x < 128; x += 6) {
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Instanced theatre-style seat built once with curved padded backrest,
 * rounded cushion, twin armrests, side brackets, and pedestal base.
 */
function InstancedTheatreSeats({ capacity = 120 }) {
  const cushionRef = useRef();
  const backRef = useRef();
  const armLRef = useRef();
  const armRRef = useRef();
  const legRef = useRef();
  const footRef = useRef();
  const count = Math.max(0, Math.min(capacity, 400));

  const geometries = useMemo(() => {
    const cushion = new RoundedBoxGeometry(0.46, 0.085, 0.44, 3, 0.028);

    // Curved ergonomic backrest via beveled extruded arc profile
    const shape = new THREE.Shape();
    shape.moveTo(-0.23, 0);
    shape.lineTo(0.23, 0);
    shape.quadraticCurveTo(0.24, 0.25, 0.21, 0.5);
    shape.quadraticCurveTo(0, 0.56, -0.21, 0.5);
    shape.quadraticCurveTo(-0.24, 0.25, -0.23, 0);
    const back = new THREE.ExtrudeGeometry(shape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 2,
    });
    back.center();

    const arm = new RoundedBoxGeometry(0.06, 0.042, 0.34, 2, 0.014);
    const leg = new THREE.CylinderGeometry(0.032, 0.042, 0.39, 10);
    const foot = new THREE.CylinderGeometry(0.11, 0.125, 0.024, 14);
    return { cushion, back, arm, leg, foot };
  }, []);

  useEffect(() => () => {
    Object.values(geometries).forEach((g) => g.dispose());
  }, [geometries]);

  const seats = useMemo(() => {
    const colsPerSide = 6; // 12 chairs/row x 10 rows = 120 seats exact
    const rowStep = 0.85;
    const colStep = 0.68;
    const aisleHalf = 0.85; // 1.70m central aisle
    const startZ = -1.6;
    const list = [];
    for (let i = 0; i < count; i += 1) {
      const row = Math.floor(i / (colsPerSide * 2));
      const inRow = i % (colsPerSide * 2);
      const isLeft = inRow < colsPerSide;
      const col = isLeft ? inRow : inRow - colsPerSide;
      const x = isLeft
        ? -(aisleHalf + col * colStep + 0.34)
        : aisleHalf + col * colStep + 0.34;
      const z = startZ + row * rowStep;
      list.push({ x, z });
    }
    return list;
  }, [count]);

  useEffect(() => {
    if (!seats.length) return;
    const dummy = new THREE.Object3D();
    seats.forEach((s, i) => {
      // Floor flange plate
      dummy.position.set(s.x, 0.012, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      footRef.current?.setMatrixAt(i, dummy.matrix);

      // Pedestal leg
      dummy.position.set(s.x, 0.215, s.z);
      dummy.updateMatrix();
      legRef.current?.setMatrixAt(i, dummy.matrix);

      // Padded cushion
      dummy.position.set(s.x, 0.43, s.z - 0.01);
      dummy.updateMatrix();
      cushionRef.current?.setMatrixAt(i, dummy.matrix);

      // Curved padded backrest (slightly reclined toward +Z)
      dummy.position.set(s.x, 0.72, s.z + 0.19);
      dummy.rotation.set(0.14, 0, 0);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(i, dummy.matrix);

      // Twin armrests
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(s.x - 0.25, 0.59, s.z + 0.03);
      dummy.updateMatrix();
      armLRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x + 0.25, 0.59, s.z + 0.03);
      dummy.updateMatrix();
      armRRef.current?.setMatrixAt(i, dummy.matrix);
    });
    [footRef, legRef, cushionRef, backRef, armLRef, armRRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
  }, [seats]);

  if (!count) return null;

  return (
    <group>
      <instancedMesh ref={footRef} args={[geometries.foot, null, count]} receiveShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.38} />
      </instancedMesh>
      <instancedMesh ref={legRef} args={[geometries.leg, null, count]} castShadow>
        <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.34} />
      </instancedMesh>
      <instancedMesh ref={cushionRef} args={[geometries.cushion, null, count]} castShadow receiveShadow>
        <meshStandardMaterial color="#1e3a5f" roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={backRef} args={[geometries.back, null, count]} castShadow receiveShadow>
        <meshStandardMaterial color="#244773" roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={armLRef} args={[geometries.arm, null, count]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={armRRef} args={[geometries.arm, null, count]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </instancedMesh>
    </group>
  );
}

function StageWithSteps() {
  return (
    <group>
      {/* Main stage riser fascia */}
      <mesh position={[0, 0.32, -5.6]} castShadow receiveShadow>
        <boxGeometry args={[10.8, 0.64, 3.8]} />
        <meshStandardMaterial color="#273244" roughness={0.78} />
      </mesh>
      {/* Oak stage deck top with overhang */}
      <mesh position={[0, 0.67, -5.6]} castShadow receiveShadow>
        <boxGeometry args={[10.92, 0.06, 3.92]} />
        <meshStandardMaterial color="#b07d4f" roughness={0.48} />
      </mesh>
      {/* Brushed brass front stage nosing trim */}
      <mesh position={[0, 0.695, -3.65]}>
        <boxGeometry args={[10.92, 0.018, 0.05]} />
        <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.28} />
      </mesh>

      {/* Left & Right Stage Steps (3 treads each) */}
      {[-4.6, 4.6].map((sx, sIdx) => (
        <group key={sIdx} position={[sx, 0, -3.65]}>
          {[0, 1, 2].map((step) => {
            const h = (3 - step) * 0.22;
            const z = 0.16 + step * 0.3;
            return (
              <group key={step} position={[0, 0, z]}>
                <mesh position={[0, h / 2 - 0.015, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.3, h - 0.03, 0.3]} />
                  <meshStandardMaterial color="#273244" roughness={0.78} />
                </mesh>
                <mesh position={[0, h - 0.015, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.32, 0.03, 0.32]} />
                  <meshStandardMaterial color="#b07d4f" roughness={0.48} />
                </mesh>
                <mesh position={[0, h + 0.002, 0.145]}>
                  <boxGeometry args={[1.32, 0.01, 0.03]} />
                  <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.28} />
                </mesh>
              </group>
            );
          })}
        </group>
      ))}
    </group>
  );
}

function DetailedPodium({ position }) {
  const bodyGeom = useMemo(() => new RoundedBoxGeometry(0.64, 1.06, 0.48, 3, 0.025), []);
  const topGeom = useMemo(() => new RoundedBoxGeometry(0.76, 0.045, 0.56, 3, 0.015), []);
  useEffect(() => () => {
    bodyGeom.dispose();
    topGeom.dispose();
  }, [bodyGeom, topGeom]);

  return (
    <group position={position}>
      {/* Heavy weighted base plate */}
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.72, 0.06, 0.54]} />
        <meshStandardMaterial color="#1e293b" metalness={0.55} roughness={0.38} />
      </mesh>
      {/* Lectern oak body */}
      <mesh geometry={bodyGeom} position={[0, 0.58, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#7c4a24" roughness={0.52} />
      </mesh>
      {/* Front slate accent panel & brass badge */}
      <mesh position={[0, 0.62, 0.244]}>
        <boxGeometry args={[0.48, 0.68, 0.012]} />
        <meshStandardMaterial color="#1e293b" roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.86, 0.255]}>
        <boxGeometry args={[0.18, 0.05, 0.01]} />
        <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.24} />
      </mesh>
      {/* Slanted reading desk */}
      <group position={[0, 1.12, 0]} rotation={[0.2, 0, 0]}>
        <mesh geometry={topGeom} castShadow receiveShadow>
          <meshStandardMaterial color="#9a6337" roughness={0.46} />
        </mesh>
        {/* Document lip */}
        <mesh position={[0, 0.035, 0.23]}>
          <boxGeometry args={[0.7, 0.03, 0.025]} />
          <meshStandardMaterial color="#7c4a24" roughness={0.5} />
        </mesh>
      </group>
      {/* Gooseneck microphone + foam windscreen */}
      <mesh position={[0.18, 1.18, -0.08]}>
        <cylinderGeometry args={[0.025, 0.03, 0.03, 10]} />
        <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0.18, 1.32, -0.04]} rotation={[0.32, 0, 0]}>
        <cylinderGeometry args={[0.008, 0.009, 0.28, 8]} />
        <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.28} />
      </mesh>
      <mesh position={[0.18, 1.46, 0.02]}>
        <capsuleGeometry args={[0.022, 0.035, 6, 10]} />
        <meshStandardMaterial color="#1f2937" roughness={0.95} />
      </mesh>
    </group>
  );
}

function SpeakerOnStand({ position }) {
  const grilleTex = useMemo(() => makeSpeakerGrilleTexture(), []);
  const cabGeom = useMemo(() => new RoundedBoxGeometry(0.46, 0.72, 0.36, 3, 0.03), []);
  useEffect(() => () => {
    grilleTex.dispose();
    cabGeom.dispose();
  }, [grilleTex, cabGeom]);

  return (
    <group position={position}>
      {/* Tripod splayed legs */}
      {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((a, i) => (
        <group key={i} rotation={[0, a, 0]}>
          <mesh position={[0.24, 0.22, 0]} rotation={[0, 0, -0.82]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 0.62, 8]} />
            <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.35} />
          </mesh>
        </group>
      ))}
      {/* Central telescopic pole */}
      <mesh position={[0, 0.68, 0]} castShadow>
        <cylinderGeometry args={[0.024, 0.028, 1.12, 10]} />
        <meshStandardMaterial color="#0f172a" metalness={0.72} roughness={0.3} />
      </mesh>
      {/* Locking collar */}
      <mesh position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.048, 0.048, 0.08, 12]} />
        <meshStandardMaterial color="#334155" roughness={0.45} />
      </mesh>
      {/* Rounded speaker cabinet */}
      <group position={[0, 1.56, 0]}>
        <mesh geometry={cabGeom} castShadow receiveShadow>
          <meshStandardMaterial color="#111827" roughness={0.55} />
        </mesh>
        {/* Perforated grille face */}
        <mesh position={[0, 0, 0.184]}>
          <planeGeometry args={[0.4, 0.64]} />
          <meshStandardMaterial map={grilleTex} roughness={0.62} metalness={0.35} />
        </mesh>
        {/* Subtle woofer ring */}
        <mesh position={[0, -0.1, 0.187]}>
          <ringGeometry args={[0.095, 0.12, 20]} />
          <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

function CeilingProjectorMounted({ ceilingHeight = 4.6, visible = true }) {
  const bodyGeom = useMemo(() => new RoundedBoxGeometry(0.46, 0.15, 0.38, 3, 0.025), []);
  useEffect(() => () => bodyGeom.dispose(), [bodyGeom]);
  if (!visible) return null;
  // Mount drops directly from the ceiling flange at y = ceilingHeight
  const projY = 3.72;
  const rodLen = ceilingHeight - projY - 0.08;
  return (
    <group position={[0, 0, -1.0]}>
      {/* Ceiling mounting flange */}
      <mesh position={[0, ceilingHeight - 0.02, 0]}>
        <cylinderGeometry args={[0.14, 0.14, 0.04, 16]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.32} />
      </mesh>
      {/* Steel downrod connecting ceiling directly to projector */}
      <mesh position={[0, projY + 0.08 + rodLen / 2, 0]}>
        <cylinderGeometry args={[0.028, 0.028, rodLen, 10]} />
        <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.28} />
      </mesh>
      {/* Projector body */}
      <mesh geometry={bodyGeom} position={[0, projY, 0]} castShadow>
        <meshStandardMaterial color="#f1f5f9" roughness={0.36} />
      </mesh>
      {/* Dark lens barrel facing screen (-Z) */}
      <mesh position={[0.08, projY, -0.2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.048, 0.055, 0.06, 16]} />
        <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.22} />
      </mesh>
    </group>
  );
}

function FireExtinguisherModel({ position }) {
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

export default function SeminarHallRealisticScene({
  capacity = 120,
  showCeiling = true,
  onFps = null,
}) {
  const slideTex = useMemo(() => makeSlideTexture(), []);
  const exitTex = useMemo(() => makeExitTexture('EXIT'), []);
  useEffect(() => () => {
    slideTex.dispose();
    exitTex.dispose();
  }, [slideTex, exitTex]);

  return (
    <Suspense fallback={null}>
      {/* Warm, soft indoor lighting */}
      <directionalLight
        position={[9, 14, 10]}
        color="#fff2dc"
        intensity={0.95}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-bias={-0.0004}
      />

      {/* Clean indoor shell: plain warm-white walls + acoustic slate-blue carpet flooring */}
      <RealisticRoomShell
        width={14.0}
        depth={16.0}
        height={4.6}
        floorStyle="carpet"
        showCeiling={showCeiling}
        showFans={false}
        hideDefaultDoorAndWindows
        onFps={onFps}
      />

      {/* Soft contact shadows under stage, seats, speakers, podium, control desk */}
      <ContactShadows position={[0, 0.008, 0]} opacity={0.34} scale={20} blur={2.2} far={4} />

      {/* Central aisle runner matching carpet tone with subtle trim */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 2.2]} receiveShadow>
        <planeGeometry args={[1.45, 9.8]} />
        <meshStandardMaterial color="#475569" roughness={0.95} />
      </mesh>

      {/* Stage with bullnose edge, brass nosing & side steps */}
      <StageWithSteps />

      {/* Framed projector screen with presentation content */}
      <group position={[0, 2.38, -7.88]}>
        <mesh castShadow>
          <boxGeometry args={[6.68, 2.66, 0.06]} />
          <meshStandardMaterial color="#111827" roughness={0.38} metalness={0.45} />
        </mesh>
        <mesh position={[0, 0, 0.035]}>
          <planeGeometry args={[6.4, 2.4]} />
          <meshStandardMaterial map={slideTex} emissive="#0f2547" emissiveMap={slideTex} emissiveIntensity={0.28} roughness={0.3} />
        </mesh>
      </group>

      {/* Ceiling-mounted projector (strictly hidden when ceiling is hidden in Top view) */}
      <CeilingProjectorMounted ceilingHeight={4.6} visible={showCeiling} />

      {/* Speakers on tripod stands (flush on stage deck y=0.70) */}
      <SpeakerOnStand position={[-4.55, 0.7, -6.15]} />
      <SpeakerOnStand position={[4.55, 0.7, -6.15]} />

      {/* Detailed podium with gooseneck microphone */}
      <DetailedPodium position={[2.25, 0.7, -4.45]} />

      {/* Instanced theatre-style seats (exact DB capacity: 120) */}
      <InstancedTheatreSeats capacity={capacity} />

      {/* Rear AV Control Desk */}
      <group position={[0, 0, 7.1]}>
        <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.2, 0.88, 0.82]} />
          <meshStandardMaterial color="#334155" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.3, 0.045, 0.9]} />
          <meshStandardMaterial color="#1e293b" roughness={0.42} />
        </mesh>
        {/* Mixing console + dual monitors */}
        <mesh position={[-0.45, 0.96, 0.05]} rotation={[0.14, 0, 0]}>
          <boxGeometry args={[0.9, 0.07, 0.46]} />
          <meshStandardMaterial color="#0f172a" roughness={0.45} />
        </mesh>
        {[0.55, 1.1].map((mx) => (
          <mesh key={mx} position={[mx, 1.1, -0.18]} castShadow>
            <boxGeometry args={[0.46, 0.3, 0.03]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} />
          </mesh>
        ))}
      </group>

      {/* Framed Entry & Emergency Exit Doors + illuminated EXIT signs */}
      <group position={[-4.8, 1.05, 7.9]}>
        <mesh>
          <boxGeometry args={[1.56, 2.2, 0.1]} />
          <meshStandardMaterial color="#334155" roughness={0.42} />
        </mesh>
        <mesh position={[0, -0.04, -0.02]}>
          <boxGeometry args={[1.4, 2.08, 0.08]} />
          <meshStandardMaterial color="#6b4423" roughness={0.58} />
        </mesh>
        <mesh position={[0, 1.32, -0.05]}>
          <boxGeometry args={[0.72, 0.22, 0.05]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
        <mesh position={[0, 1.32, -0.078]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.66, 0.18]} />
          <meshStandardMaterial map={exitTex} emissive="#22c55e" emissiveMap={exitTex} emissiveIntensity={0.65} />
        </mesh>
      </group>
      <group position={[4.8, 1.05, 7.9]}>
        <mesh>
          <boxGeometry args={[1.36, 2.2, 0.1]} />
          <meshStandardMaterial color="#334155" roughness={0.42} />
        </mesh>
        <mesh position={[0, -0.04, -0.02]}>
          <boxGeometry args={[1.2, 2.08, 0.08]} />
          <meshStandardMaterial color="#991b1b" roughness={0.52} />
        </mesh>
        {/* Panic push bar */}
        <mesh position={[0, -0.1, -0.08]}>
          <boxGeometry args={[0.88, 0.06, 0.05]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0, 1.32, -0.05]}>
          <boxGeometry args={[0.72, 0.22, 0.05]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
        <mesh position={[0, 1.32, -0.078]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.66, 0.18]} />
          <meshStandardMaterial map={exitTex} emissive="#22c55e" emissiveMap={exitTex} emissiveIntensity={0.65} />
        </mesh>
      </group>

      {/* CC0 Fire Extinguisher */}
      <FireExtinguisherModel position={[6.2, 0, 7.2]} />
    </Suspense>
  );
}
