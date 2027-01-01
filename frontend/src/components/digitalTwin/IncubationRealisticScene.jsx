import React, { Suspense, useEffect, useMemo, useRef } from 'react';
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

function SharedGltf({ url, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1 }) {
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

function makeScreenTexture(title, subtitle) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 288;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 512, 288);
  g.addColorStop(0, '#0f172a');
  g.addColorStop(1, '#1e3a5f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(title, 32, 118);
  ctx.fillStyle = '#bae6fd';
  ctx.font = '18px sans-serif';
  ctx.fillText(subtitle, 32, 156);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeKanbanTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);
  ['IDEA', 'BUILD', 'PITCH'].forEach((col, ci) => {
    const x = 22 + ci * 162;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x, 20, 146, 214);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(col, x + 12, 44);
    ctx.fillStyle = ['#fef9c3', '#dbeafe', '#dcfce7'][ci];
    ctx.fillRect(x + 12, 62, 122, 42);
    ctx.fillRect(x + 12, 116, 122, 42);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function InstancedOfficeChairs({ chairs }) {
  const baseRef = useRef();
  const postRef = useRef();
  const seatRef = useRef();
  const backRef = useRef();
  const count = chairs.length;

  const geoms = useMemo(() => ({
    base: new THREE.CylinderGeometry(0.22, 0.25, 0.035, 10),
    post: new THREE.CylinderGeometry(0.026, 0.032, 0.42, 8),
    seat: new RoundedBoxGeometry(0.42, 0.075, 0.4, 2, 0.024),
    back: new RoundedBoxGeometry(0.38, 0.36, 0.055, 2, 0.02),
  }), []);

  useEffect(() => () => Object.values(geoms).forEach((g) => g.dispose()), [geoms]);

  useEffect(() => {
    if (!count) return;
    const dummy = new THREE.Object3D();
    chairs.forEach((c, i) => {
      dummy.rotation.set(0, c.rotY || 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(c.x, 0.018, c.z);
      dummy.updateMatrix();
      baseRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, 0.23, c.z);
      dummy.updateMatrix();
      postRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, 0.45, c.z);
      dummy.updateMatrix();
      seatRef.current?.setMatrixAt(i, dummy.matrix);

      const bx = c.x - Math.sin(c.rotY || 0) * 0.17;
      const bz = c.z - Math.cos(c.rotY || 0) * 0.17;
      dummy.position.set(bx, 0.69, bz);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(i, dummy.matrix);
    });
    [baseRef, postRef, seatRef, backRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
  }, [chairs, count]);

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

function GlassPartitionBox({ x, z, w, d, h = 2.6 }) {
  return (
    <group position={[x, 0, z]}>
      {/* Aluminium floor & header tracks */}
      <mesh position={[0, 0.03, d / 2]}><boxGeometry args={[w, 0.06, 0.06]} /><meshStandardMaterial color="#334155" metalness={0.65} /></mesh>
      <mesh position={[0, h, d / 2]}><boxGeometry args={[w, 0.06, 0.06]} /><meshStandardMaterial color="#334155" metalness={0.65} /></mesh>
      <mesh position={[w / 2, 0.03, 0]}><boxGeometry args={[0.06, 0.06, d]} /><meshStandardMaterial color="#334155" metalness={0.65} /></mesh>
      <mesh position={[w / 2, h, 0]}><boxGeometry args={[0.06, 0.06, d]} /><meshStandardMaterial color="#334155" metalness={0.65} /></mesh>
      {/* Glass front & right walls */}
      <mesh position={[0, h / 2, d / 2]}>
        <boxGeometry args={[w - 0.04, h - 0.06, 0.025]} />
        <meshPhysicalMaterial color="#cbe9fb" transparent opacity={0.26} roughness={0.08} />
      </mesh>
      <mesh position={[w / 2, h / 2, 0]}>
        <boxGeometry args={[0.025, h - 0.06, d - 0.04]} />
        <meshPhysicalMaterial color="#cbe9fb" transparent opacity={0.26} roughness={0.08} />
      </mesh>
    </group>
  );
}

export default function IncubationRealisticScene({
  config,
  showCeiling = false,
  onSelectZone = null,
  onFps = null,
}) {
  const displayTex = useMemo(() => makeScreenTexture('Incubation Hub', 'NIELIT Smart Centre · INC-01'), []);
  const meetTex = useMemo(() => makeScreenTexture('Pitch & Review', 'Meeting Room Display'), []);
  const kanbanTex = useMemo(() => makeKanbanTexture(), []);
  const deskGeom = useMemo(() => new RoundedBoxGeometry(1.16, 0.055, 0.62, 2, 0.018), []);

  useEffect(() => () => {
    displayTex.dispose();
    meetTex.dispose();
    kanbanTex.dispose();
    deskGeom.dispose();
  }, [displayTex, meetTex, kanbanTex, deskGeom]);

  // Combine all instanced chairs (workstations + meeting room + mentor cabin)
  const allChairs = useMemo(() => {
    const list = [];
    config.workstations.forEach((ws) => {
      list.push({ x: ws.x, z: ws.z + ws.facingZ * 0.56, rotY: ws.facingZ < 0 ? 0 : Math.PI });
    });
    for (let i = 0; i < config.meetingSeats; i += 1) {
      const side = i < 3 ? -0.78 : 0.78;
      const dx = ((i % 3) - 1) * 0.78;
      list.push({ x: config.meetingRoom.x + dx, z: config.meetingRoom.z + side, rotY: side < 0 ? 0 : Math.PI });
    }
    if (config.mentorSeats > 0) {
      list.push({ x: config.mentorCabin.x, z: config.mentorCabin.z - 0.55, rotY: 0 });
    }
    if (config.mentorSeats > 1) {
      list.push({ x: config.mentorCabin.x, z: config.mentorCabin.z + 0.72, rotY: Math.PI });
    }
    return list;
  }, [config]);

  return (
    <Suspense fallback={null}>
      <directionalLight
        position={[10, 15, 10]}
        color="#fff2dc"
        intensity={0.95}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0004}
      />

      <RealisticRoomShell
        width={config.width}
        depth={config.depth}
        height={config.height}
        floorStyle="wood"
        showCeiling={showCeiling}
        showFans={false}
        onFps={onFps}
      />

      <ContactShadows position={[0, 0.008, 0]} opacity={0.32} scale={18} blur={2.2} far={4} />

      {/* Glass-walled Meeting Room */}
      <group onClick={(e) => { if (onSelectZone) { e.stopPropagation(); onSelectZone('Glass Meeting Room (6 seats)'); } }}>
        <GlassPartitionBox {...config.meetingRoom} />
        <mesh position={[config.meetingRoom.x, 0.73, config.meetingRoom.z]} castShadow receiveShadow>
          <boxGeometry args={[2.5, 0.06, 1.15]} />
          <meshStandardMaterial color="#c89b6e" roughness={0.44} />
        </mesh>
        <mesh position={[config.meetingRoom.x, 0.36, config.meetingRoom.z]}>
          <boxGeometry args={[1.6, 0.68, 0.24]} />
          <meshStandardMaterial color="#334155" metalness={0.5} />
        </mesh>
        <group position={[config.meetingRoom.x, 1.55, -config.depth / 2 + 0.14]}>
          <mesh><boxGeometry args={[2.1, 1.18, 0.05]} /><meshStandardMaterial color="#111827" roughness={0.4} /></mesh>
          <mesh position={[0, 0, 0.03]}><planeGeometry args={[1.96, 1.04]} /><meshStandardMaterial map={meetTex} roughness={0.28} /></mesh>
        </group>
      </group>

      {/* Mentor Cabin */}
      <group onClick={(e) => { if (onSelectZone) { e.stopPropagation(); onSelectZone('Mentor Cabin (2 seats)'); } }}>
        <GlassPartitionBox {...config.mentorCabin} />
        <mesh geometry={deskGeom} position={[config.mentorCabin.x, 0.74, config.mentorCabin.z + 0.08]} castShadow receiveShadow>
          <meshStandardMaterial color="#b07d4f" roughness={0.46} />
        </mesh>
        <mesh position={[config.mentorCabin.x - 0.35, 0.37, config.mentorCabin.z + 0.08]}><boxGeometry args={[0.05, 0.74, 0.5]} /><meshStandardMaterial color="#334155" /></mesh>
        <mesh position={[config.mentorCabin.x + 0.35, 0.37, config.mentorCabin.z + 0.08]}><boxGeometry args={[0.05, 0.74, 0.5]} /><meshStandardMaterial color="#334155" /></mesh>
      </group>

      {/* Discussion Area with reused CC0 Sofa 03 + Modern Coffee Table 01 */}
      <group position={[config.loungeZone.x, 0, config.loungeZone.z]}>
        <SharedGltf url={SOFA_URL} position={[0, 0, -1.05]} rotation={[0, 0, 0]} scale={0.72} />
        <SharedGltf url={COFFEE_TABLE_URL} position={[0, 0, 0.1]} rotation={[0, Math.PI / 2, 0]} scale={0.9} />
      </group>

      {/* Startup Workstation Clusters */}
      {config.workstations.map((ws) => (
        <group
          key={ws.id}
          position={[ws.x, 0, ws.z]}
          onClick={(e) => {
            if (onSelectZone) {
              e.stopPropagation();
              onSelectZone(`Cluster ${ws.cluster} · ${ws.id}`);
            }
          }}
        >
          <mesh geometry={deskGeom} position={[0, 0.74, 0]} castShadow receiveShadow>
            <meshStandardMaterial color="#d4a872" roughness={0.48} />
          </mesh>
          <mesh position={[-0.48, 0.37, 0]}><boxGeometry args={[0.05, 0.72, 0.5]} /><meshStandardMaterial color="#334155" metalness={0.55} /></mesh>
          <mesh position={[0.48, 0.37, 0]}><boxGeometry args={[0.05, 0.72, 0.5]} /><meshStandardMaterial color="#334155" metalness={0.55} /></mesh>
          {/* Decorative monitor silhouette */}
          <mesh position={[0, 0.94, -ws.facingZ * 0.14]} castShadow>
            <boxGeometry args={[0.48, 0.28, 0.025]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} />
          </mesh>
        </group>
      ))}

      {/* Instanced Office Chairs */}
      <InstancedOfficeChairs chairs={allChairs} />

      {/* Main Wall Display Screen */}
      <group position={[0.6, 1.85, -config.depth / 2 + 0.12]}>
        <mesh><boxGeometry args={[2.2, 1.24, 0.05]} /><meshStandardMaterial color="#111827" roughness={0.38} /></mesh>
        <mesh position={[0, 0, 0.03]}><planeGeometry args={[2.06, 1.1]} /><meshStandardMaterial map={displayTex} roughness={0.25} /></mesh>
      </group>

      {/* Kanban Whiteboard */}
      <group position={[-6.86, 1.55, -0.5]} rotation={[0, Math.PI / 2, 0]}>
        <mesh><boxGeometry args={[2.2, 1.18, 0.04]} /><meshStandardMaterial color="#64748b" metalness={0.5} /></mesh>
        <mesh position={[0, 0, 0.024]}><planeGeometry args={[2.08, 1.06]} /><meshStandardMaterial map={kanbanTex} roughness={0.3} /></mesh>
      </group>

      {/* Printer Stand & Office Printer */}
      <group position={[config.printerZone.x, 0, config.printerZone.z]}>
        <mesh position={[0, 0.38, 0]} castShadow><boxGeometry args={[0.68, 0.76, 0.72]} /><meshStandardMaterial color="#475569" roughness={0.55} /></mesh>
        <mesh position={[0, 0.98, 0]} castShadow><boxGeometry args={[0.56, 0.44, 0.56]} /><meshStandardMaterial color="#e2e8f0" roughness={0.38} /></mesh>
        <mesh position={[0.29, 1.08, 0]}><boxGeometry args={[0.02, 0.12, 0.24]} /><meshStandardMaterial color="#0f172a" /></mesh>
      </group>

      {/* Pantry Corner */}
      <group position={[config.pantryZone.x, 0, config.pantryZone.z]}>
        <mesh position={[0, 0.44, 0]} castShadow><boxGeometry args={[0.72, 0.88, 2.2]} /><meshStandardMaterial color="#334155" roughness={0.5} /></mesh>
        <mesh position={[0, 0.9, 0]} castShadow><boxGeometry args={[0.78, 0.045, 2.28]} /><meshStandardMaterial color="#d4a872" roughness={0.42} /></mesh>
        {/* Coffee machine + water dispenser */}
        <mesh position={[0.05, 1.09, -0.5]} castShadow><boxGeometry args={[0.3, 0.34, 0.26]} /><meshStandardMaterial color="#0f172a" roughness={0.4} /></mesh>
        <mesh position={[0.05, 1.24, 0.65]} castShadow><cylinderGeometry args={[0.12, 0.12, 0.38, 16]} /><meshPhysicalMaterial color="#60a5fa" transparent opacity={0.55} /></mesh>
      </group>

      {/* Steel Lockers */}
      <mesh position={[config.lockersZone.x, 0.9, config.lockersZone.z]} castShadow>
        <boxGeometry args={[0.56, 1.8, 2.0]} />
        <meshStandardMaterial color="#64748b" metalness={0.35} roughness={0.46} />
      </mesh>

      {/* Shared CC0 Plants */}
      {[[6.2, 0, -4.1], [-6.2, 0, 4.1], [6.2, 0, 4.1]].map(([px, py, pz], idx) => (
        <group key={idx} position={[px, py, pz]}>
          <mesh position={[0, 0.2, 0]} castShadow><cylinderGeometry args={[0.2, 0.16, 0.4, 14]} /><meshStandardMaterial color="#e7e5e4" roughness={0.6} /></mesh>
          <SharedGltf url={PLANT_URL} position={[0, 0.4, 0]} scale={1.6} />
        </group>
      ))}
    </Suspense>
  );
}
