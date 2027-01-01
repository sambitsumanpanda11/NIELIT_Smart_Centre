import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { ContactShadows, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import RealisticRoomShell from './RealisticRoomShell';

const EXTINGUISHER_URL = '/models/korean_fire_extinguisher_01/korean_fire_extinguisher_01_1k.gltf';
useGLTF.preload(EXTINGUISHER_URL);

function makeMainScreenTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 420;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 1024, 420);
  g.addColorStop(0, '#0f172a');
  g.addColorStop(1, '#1e3a5f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 420);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 0, 1024, 10);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(64, 96, 92, 6);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('NIELIT Smart Centre', 64, 168);
  ctx.fillStyle = '#bae6fd';
  ctx.font = '28px sans-serif';
  ctx.fillText('Main Auditorium · AUD-CTR', 64, 218);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '20px sans-serif';
  ctx.fillText('Conferences · Convocations · Cultural Events', 64, 286);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSideScreenTexture(label) {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 384, 256);
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(14, 14, 356, 228);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(label, 38, 128);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(38, 146, 120, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeExitTexture() {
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

/**
 * Instanced burgundy theatre chairs with curved padded backrest,
 * rounded cushion, twin armrests, pedestal leg & bolted floor flange.
 */
function InstancedAuditoriumSeats({ chairs }) {
  const footRef = useRef();
  const legRef = useRef();
  const cushionRef = useRef();
  const backRef = useRef();
  const armLRef = useRef();
  const armRRef = useRef();
  const count = chairs.length;

  const geometries = useMemo(() => {
    const cushion = new RoundedBoxGeometry(0.45, 0.085, 0.43, 3, 0.028);
    const shape = new THREE.Shape();
    shape.moveTo(-0.22, 0);
    shape.lineTo(0.22, 0);
    shape.quadraticCurveTo(0.23, 0.25, 0.2, 0.52);
    shape.quadraticCurveTo(0, 0.58, -0.2, 0.52);
    shape.quadraticCurveTo(-0.23, 0.25, -0.22, 0);
    const back = new THREE.ExtrudeGeometry(shape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 2,
    });
    back.center();
    const arm = new RoundedBoxGeometry(0.058, 0.04, 0.34, 2, 0.014);
    const leg = new THREE.CylinderGeometry(0.032, 0.042, 0.38, 10);
    const foot = new THREE.CylinderGeometry(0.11, 0.125, 0.022, 12);
    return { cushion, back, arm, leg, foot };
  }, []);

  useEffect(() => () => {
    Object.values(geometries).forEach((g) => g.dispose());
  }, [geometries]);

  useEffect(() => {
    if (!count) return;
    const dummy = new THREE.Object3D();
    chairs.forEach((c, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(c.x, c.y + 0.011, c.z);
      dummy.updateMatrix();
      footRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + 0.21, c.z);
      dummy.updateMatrix();
      legRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + 0.425, c.z - 0.01);
      dummy.updateMatrix();
      cushionRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y + 0.72, c.z + 0.18);
      dummy.rotation.set(0.14, 0, 0);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.rotation.set(0, 0, 0);
      dummy.position.set(c.x - 0.245, c.y + 0.585, c.z + 0.02);
      dummy.updateMatrix();
      armLRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x + 0.245, c.y + 0.585, c.z + 0.02);
      dummy.updateMatrix();
      armRRef.current?.setMatrixAt(i, dummy.matrix);
    });
    [footRef, legRef, cushionRef, backRef, armLRef, armRRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
  }, [chairs, count]);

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
        <meshStandardMaterial color="#7f1d1d" roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={backRef} args={[geometries.back, null, count]} castShadow receiveShadow>
        <meshStandardMaterial color="#991b1b" roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={armLRef} args={[geometries.arm, null, count]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.44} />
      </instancedMesh>
      <instancedMesh ref={armRRef} args={[geometries.arm, null, count]} castShadow>
        <meshStandardMaterial color="#0f172a" roughness={0.44} />
      </instancedMesh>
    </group>
  );
}

function PleatedCurtain({ position, width = 2.0, height = 4.6, folds = 6 }) {
  const foldW = width / folds;
  return (
    <group position={position}>
      {Array.from({ length: folds }).map((_, i) => (
        <mesh
          key={i}
          position={[-width / 2 + foldW * (i + 0.5), height / 2, (i % 2 === 0 ? 0.08 : -0.06)]}
          castShadow
        >
          <cylinderGeometry args={[foldW * 0.56, foldW * 0.56, height, 10]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#7f1d1d' : '#6b1717'} roughness={0.94} />
        </mesh>
      ))}
    </group>
  );
}

function StagePodium({ position }) {
  const bodyGeom = useMemo(() => new RoundedBoxGeometry(0.66, 1.06, 0.5, 3, 0.025), []);
  const topGeom = useMemo(() => new RoundedBoxGeometry(0.78, 0.045, 0.56, 3, 0.015), []);
  useEffect(() => () => {
    bodyGeom.dispose();
    topGeom.dispose();
  }, [bodyGeom, topGeom]);

  return (
    <group position={position}>
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.74, 0.06, 0.54]} />
        <meshStandardMaterial color="#1e293b" metalness={0.55} roughness={0.38} />
      </mesh>
      <mesh geometry={bodyGeom} position={[0, 0.58, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#7c4a24" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.62, 0.255]}>
        <boxGeometry args={[0.48, 0.66, 0.012]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} />
      </mesh>
      <group position={[0, 1.12, 0]} rotation={[0.2, 0, 0]}>
        <mesh geometry={topGeom} castShadow>
          <meshStandardMaterial color="#9a6337" roughness={0.46} />
        </mesh>
      </group>
      <mesh position={[0.18, 1.32, -0.04]} rotation={[0.3, 0, 0]}>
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

export default function AuditoriumRealisticScene({
  config,
  showCeiling = true,
  onFps = null,
}) {
  const mainTex = useMemo(() => makeMainScreenTexture(), []);
  const sideLTex = useMemo(() => makeSideScreenTexture('LIVE FEED'), []);
  const sideRTex = useMemo(() => makeSideScreenTexture('SLIDES'), []);
  const exitTex = useMemo(() => makeExitTexture(), []);

  useEffect(() => () => {
    mainTex.dispose();
    sideLTex.dispose();
    sideRTex.dispose();
    exitTex.dispose();
  }, [mainTex, sideLTex, sideRTex, exitTex]);

  const { width, depth, height, stage, chairs, wheelchairPositions, totalRows, rowStep, rowTierRise, firstRowZ, doors, windows } = config;
  const stageFrontZ = stage.centerZ + stage.depth / 2;
  const topRiserY = totalRows * rowTierRise;

  return (
    <Suspense fallback={null}>
      <directionalLight
        position={[11, 18, 12]}
        color="#fff2dc"
        intensity={0.95}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-bias={-0.0004}
      />

      <RealisticRoomShell
        width={width}
        depth={depth}
        height={height}
        floorStyle="carpet"
        showCeiling={showCeiling}
        showFans={false}
        hideDefaultDoorAndWindows
        onFps={onFps}
      />

      <ContactShadows position={[0, 0.008, 0]} opacity={0.34} scale={26} blur={2.4} far={5} />

      {/* Tiered risers under each seating row */}
      {Array.from({ length: totalRows }).map((_, rowIdx) => {
        const h = (rowIdx + 1) * rowTierRise;
        const z = firstRowZ + rowIdx * rowStep;
        return (
          <group key={rowIdx}>
            <mesh position={[0, h / 2, z]} receiveShadow>
              <boxGeometry args={[config.contentWidth + 1.4, h, rowStep]} />
              <meshStandardMaterial color={rowIdx % 2 === 0 ? '#2f3a4a' : '#354152'} roughness={0.92} />
            </mesh>
            {/* Subtle brass safety step strip */}
            <mesh position={[0, h + 0.003, z - rowStep / 2 + 0.03]}>
              <boxGeometry args={[config.contentWidth + 1.4, 0.008, 0.04]} />
              <meshStandardMaterial color="#b08d57" metalness={0.7} roughness={0.35} />
            </mesh>
          </group>
        );
      })}

      {/* Raised stage with oak deck, dark fascia, brass nosing & 4-tread side steps */}
      <group>
        <mesh position={[0, stage.height / 2 - 0.03, stage.centerZ]} castShadow receiveShadow>
          <boxGeometry args={[stage.width, stage.height - 0.06, stage.depth]} />
          <meshStandardMaterial color="#273244" roughness={0.78} />
        </mesh>
        <mesh position={[0, stage.height - 0.03, stage.centerZ]} castShadow receiveShadow>
          <boxGeometry args={[stage.width + 0.14, 0.06, stage.depth + 0.14]} />
          <meshStandardMaterial color="#b07d4f" roughness={0.48} />
        </mesh>
        <mesh position={[0, stage.height + 0.004, stageFrontZ + 0.05]}>
          <boxGeometry args={[stage.width + 0.14, 0.018, 0.05]} />
          <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.28} />
        </mesh>
        {[-5.6, 5.6].map((sx, sIdx) => (
          <group key={sIdx} position={[sx, 0, stageFrontZ]}>
            {[0, 1, 2, 3].map((st) => {
              const h = (4 - st) * (stage.height / 4);
              const z = 0.14 + st * 0.28;
              return (
                <group key={st} position={[0, 0, z]}>
                  <mesh position={[0, h / 2 - 0.015, 0]} castShadow receiveShadow>
                    <boxGeometry args={[1.4, h - 0.03, 0.28]} />
                    <meshStandardMaterial color="#273244" roughness={0.78} />
                  </mesh>
                  <mesh position={[0, h - 0.015, 0]} castShadow receiveShadow>
                    <boxGeometry args={[1.42, 0.03, 0.3]} />
                    <meshStandardMaterial color="#b07d4f" roughness={0.48} />
                  </mesh>
                </group>
              );
            })}
          </group>
        ))}
      </group>

      {/* Pleated burgundy stage wing curtains + top valance */}
      <PleatedCurtain position={[-7.2, stage.height, -depth / 2 + 0.85]} width={2.2} height={height - stage.height - 0.15} folds={7} />
      <PleatedCurtain position={[7.2, stage.height, -depth / 2 + 0.85]} width={2.2} height={height - stage.height - 0.15} folds={7} />
      {showCeiling && (
        <mesh position={[0, height - 0.38, -depth / 2 + 0.85]} castShadow>
          <boxGeometry args={[16.8, 0.65, 0.25]} />
          <meshStandardMaterial color="#7f1d1d" roughness={0.94} />
        </mesh>
      )}

      {/* Main framed screen + 2 angled side screens */}
      <group position={[0, 3.05, -depth / 2 + 0.14]}>
        <mesh><boxGeometry args={[7.4, 3.06, 0.07]} /><meshStandardMaterial color="#111827" roughness={0.4} /></mesh>
        <mesh position={[0, 0, 0.04]}><planeGeometry args={[7.1, 2.8]} /><meshStandardMaterial map={mainTex} emissive="#0f172a" emissiveMap={mainTex} emissiveIntensity={0.28} roughness={0.3} /></mesh>
      </group>
      {[
        { x: -5.4, tex: sideLTex, rotY: 0.22 },
        { x: 5.4, tex: sideRTex, rotY: -0.22 },
      ].map((s, idx) => (
        <group key={idx} position={[s.x, 2.95, -depth / 2 + 0.55]} rotation={[0, s.rotY, 0]}>
          <mesh><boxGeometry args={[2.9, 1.98, 0.06]} /><meshStandardMaterial color="#111827" roughness={0.4} /></mesh>
          <mesh position={[0, 0, 0.035]}><planeGeometry args={[2.7, 1.78]} /><meshStandardMaterial map={s.tex} emissive="#0f172a" emissiveMap={s.tex} emissiveIntensity={0.24} roughness={0.3} /></mesh>
        </group>
      ))}

      {/* Stage light truss & spotlight cans (supported on side poles so nothing floats!) */}
      <group>
        {[-6.8, 6.8].map((px) => (
          <mesh key={px} position={[px, (height - 0.8) / 2 + stage.height, stageFrontZ - 0.2]}>
            <cylinderGeometry args={[0.045, 0.045, height - stage.height - 0.9, 8]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.32} />
          </mesh>
        ))}
        {showCeiling && (
          <>
            <mesh position={[0, height - 0.9, stageFrontZ - 0.2]}>
              <boxGeometry args={[13.8, 0.14, 0.22]} />
              <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.32} />
            </mesh>
            {[-4.2, -2.1, 0, 2.1, 4.2].map((lx) => (
              <mesh key={lx} position={[lx, height - 1.06, stageFrontZ - 0.16]} rotation={[0.5, 0, 0]}>
                <cylinderGeometry args={[0.09, 0.12, 0.22, 10]} />
                <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.35} />
              </mesh>
            ))}
            {/* Ceiling-mounted projector */}
            <group position={[0, 0, 1.0]}>
              <mesh position={[0, height - 0.02, 0]}>
                <cylinderGeometry args={[0.14, 0.14, 0.04, 14]} />
                <meshStandardMaterial color="#334155" metalness={0.7} />
              </mesh>
              <mesh position={[0, height - 0.45, 0]}>
                <cylinderGeometry args={[0.028, 0.028, 0.86, 10]} />
                <meshStandardMaterial color="#475569" metalness={0.75} />
              </mesh>
              <mesh position={[0, height - 0.92, 0]} castShadow>
                <boxGeometry args={[0.52, 0.16, 0.42]} />
                <meshStandardMaterial color="#f1f5f9" roughness={0.35} />
              </mesh>
            </group>
          </>
        )}
      </group>

      {/* Suspended line-array speaker columns on vertical poles */}
      {[-6.2, 6.2].map((sx) => (
        <group key={sx} position={[sx, stage.height, stageFrontZ - 0.3]}>
          <mesh position={[0, 1.1, 0]} castShadow>
            <cylinderGeometry args={[0.032, 0.036, 2.2, 10]} />
            <meshStandardMaterial color="#1f2937" metalness={0.7} />
          </mesh>
          <mesh position={[0, 2.2, 0]} castShadow>
            <boxGeometry args={[0.56, 1.55, 0.48]} />
            <meshStandardMaterial color="#111827" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Stage podium with microphone */}
      <StagePodium position={[2.8, stage.height, stageFrontZ - 0.8]} />

      {/* Instanced theatre seats (exact capacity minus wheelchairSpaces) */}
      <InstancedAuditoriumSeats chairs={chairs} />

      {/* Configurable wheelchair spaces */}
      {wheelchairPositions.map((w, idx) => (
        <mesh key={idx} position={[w.x, w.y, w.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.9, 1.0]} />
          <meshStandardMaterial color="#0284c7" transparent opacity={0.55} />
        </mesh>
      ))}

      {/* Rear AV control booth */}
      <group position={[0, topRiserY, depth / 2 - 1.15]}>
        <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 0.96, 1.25]} />
          <meshStandardMaterial color="#334155" roughness={0.52} />
        </mesh>
        <mesh position={[0, 0.98, 0]} castShadow>
          <boxGeometry args={[4.5, 0.05, 1.32]} />
          <meshStandardMaterial color="#1e293b" roughness={0.42} />
        </mesh>
      </group>

      {/* Glazed clerestory windows on side walls */}
      {windows.map((w, idx) => (
        <group key={idx} position={[w.x, w.y, w.z]} rotation={[0, w.rotY, 0]}>
          <mesh><boxGeometry args={[3.8, 1.35, 0.08]} /><meshStandardMaterial color="#334155" metalness={0.55} roughness={0.35} /></mesh>
          <mesh position={[0, 0, 0.025]}><planeGeometry args={[3.6, 1.18]} /><meshStandardMaterial color="#dbeafe" transparent opacity={0.55} roughness={0.12} /></mesh>
        </group>
      ))}

      {/* Framed doors & illuminated EXIT signs */}
      {doors.map((d, idx) => (
        <group key={idx} position={[d.x, d.height / 2, d.z]} rotation={[0, d.rotY || 0, 0]}>
          <mesh><boxGeometry args={[d.width + 0.16, d.height + 0.1, 0.1]} /><meshStandardMaterial color="#334155" roughness={0.42} /></mesh>
          <mesh position={[0, -0.02, -0.02]}><boxGeometry args={[d.width, d.height - 0.06, 0.08]} /><meshStandardMaterial color={d.emergency ? '#991b1b' : '#6b4423'} roughness={0.54} /></mesh>
          <mesh position={[0, d.height / 2 + 0.28, -0.04]}><boxGeometry args={[0.72, 0.22, 0.05]} /><meshStandardMaterial color="#1e293b" /></mesh>
          <mesh position={[0, d.height / 2 + 0.28, -0.068]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.66, 0.18]} />
            <meshStandardMaterial map={exitTex} emissive="#22c55e" emissiveMap={exitTex} emissiveIntensity={0.65} />
          </mesh>
        </group>
      ))}

      {/* Side wall Split AC units */}
      {[-width / 2 + 0.16, width / 2 - 0.16].map((ax, i) => (
        <mesh key={i} position={[ax, height - 0.7, 2.2]} rotation={[0, i === 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <boxGeometry args={[1.15, 0.3, 0.24]} />
          <meshStandardMaterial color="#f6f5f2" roughness={0.32} />
        </mesh>
      ))}

      {/* CC0 Fire Extinguishers */}
      <FireExtinguisherModel position={[-width / 2 + 0.7, 0, 2.8]} />
      <FireExtinguisherModel position={[width / 2 - 0.7, 0, 2.8]} />
    </Suspense>
  );
}
