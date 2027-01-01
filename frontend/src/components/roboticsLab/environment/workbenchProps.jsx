import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { UNO_DIMENSIONS } from '../ArduinoUnoData';

/**
 * Exact vertical clearance derived from rendered Arduino Uno Rev3 geometry:
 * - PCB thickness = 0.16 (bottom edge = -0.08, bevel = -0.095, bottom texture = -0.096)
 * - InstancedSolderJoints center y = -0.106, height = 0.028 -> lowest point = -0.120
 * Placing the ESD mat top at y = -0.32 gives 0.200 units (2.0 mm) clearance below solder joints.
 */
export const BENCH_TOP_Y = -0.32;
export const PCB_BOTTOM_Y = -UNO_DIMENSIONS.thickness / 2 - 0.016; // -0.096
const NO_RAYCAST = () => null;

/** Four brass hex standoffs bridging exact Uno mounting holes down to the ESD mat */
export function BoardStandoffs() {
  const height = Math.abs(PCB_BOTTOM_Y - BENCH_TOP_Y);
  const midY = (PCB_BOTTOM_Y + BENCH_TOP_Y) / 2;
  return (
    <group name="uno-standoffs">
      {UNO_DIMENSIONS.mountingHoles.map(([hx, hz], idx) => (
        <mesh key={idx} position={[hx, midY, hz]} castShadow raycast={NO_RAYCAST}>
          <cylinderGeometry args={[0.145, 0.145, height, 6]} />
          <meshStandardMaterial color="#d4a942" metalness={0.85} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

/** Procedural wooden tabletop, steel edge rail, and anti-static blue/slate ESD mat */
export function WorkbenchSurface({ woodTextures, esdMatTex }) {
  return (
    <group name="workbench-surface">
      {/* Blue/slate ESD mat (top surface exactly at BENCH_TOP_Y) */}
      <mesh position={[0, BENCH_TOP_Y - 0.025, 0.1]} receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[14.2, 0.05, 9.2]} />
        <meshStandardMaterial map={esdMatTex} roughness={0.82} metalness={0.04} />
      </mesh>
      {/* Solid hardwood butcher-block tabletop */}
      <mesh position={[0, BENCH_TOP_Y - 0.35, -0.3]} receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[28, 0.6, 15]} />
        <meshStandardMaterial
          map={woodTextures.map}
          bumpMap={woodTextures.bumpMap}
          bumpScale={0.015}
          roughness={0.68}
          metalness={0.05}
        />
      </mesh>
      {/* Anodized front steel edge rail */}
      <mesh position={[0, BENCH_TOP_Y - 0.35, 7.25]} raycast={NO_RAYCAST}>
        <boxGeometry args={[28, 0.62, 0.18]} />
        <meshStandardMaterial color="#273244" metalness={0.72} roughness={0.38} />
      </mesh>
    </group>
  );
}

/** Perforated lab pegboard wall + shelf rail positioned far behind the Uno */
export function LabPegboardBackdrop({ pegboardTex }) {
  return (
    <group name="lab-pegboard-backdrop">
      <mesh position={[0, BENCH_TOP_Y + 4.4, -7.8]} receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[28, 9.6, 0.25]} />
        <meshStandardMaterial map={pegboardTex} roughness={0.86} metalness={0.12} />
      </mesh>
      {/* Soft top wall cap */}
      <mesh position={[0, BENCH_TOP_Y + 9.25, -7.7]} raycast={NO_RAYCAST}>
        <boxGeometry args={[28, 0.22, 0.45]} />
        <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.45} />
      </mesh>
    </group>
  );
}

/** Soldering station + stand + resting iron (Illustrative / decor only) */
export function SolderingStationProp({ lcdTex, position = [-6.2, BENCH_TOP_Y, -3.2] }) {
  return (
    <group name="prop-soldering-station" position={position} rotation={[0, 0.28, 0]}>
      {/* Base unit */}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[2.1, 1.44, 2.4]} />
        <meshStandardMaterial color="#1e293b" roughness={0.55} metalness={0.22} />
      </mesh>
      {/* Front tilted panel */}
      <mesh position={[0, 0.78, 1.21]} raycast={NO_RAYCAST}>
        <planeGeometry args={[1.65, 0.76]} />
        <meshStandardMaterial map={lcdTex} emissive="#0ea5e9" emissiveIntensity={0.22} roughness={0.35} />
      </mesh>
      {/* Control knob */}
      <mesh position={[0, 0.28, 1.24]} rotation={[Math.PI / 2, 0, 0]} castShadow raycast={NO_RAYCAST}>
        <cylinderGeometry args={[0.18, 0.21, 0.22, 20]} />
        <meshStandardMaterial color="#0f172a" roughness={0.48} />
      </mesh>
      {/* Brass sponge tray & iron stand */}
      <mesh position={[1.55, 0.14, 0.25]} castShadow receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[1.1, 0.28, 1.75]} />
        <meshStandardMaterial color="#334155" metalness={0.45} roughness={0.45} />
      </mesh>
      <mesh position={[1.55, 0.3, 0.62]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.78, 0.08, 0.68]} />
        <meshStandardMaterial color="#ca8a04" roughness={0.9} />
      </mesh>
      {/* Angled iron barrel */}
      <group position={[1.55, 0.92, -0.05]} rotation={[-0.65, 0, 0]}>
        <mesh position={[0, 0, 0]} castShadow raycast={NO_RAYCAST}>
          <cylinderGeometry args={[0.13, 0.15, 1.05, 14]} />
          <meshStandardMaterial color="#0284c7" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.92, 0]} castShadow raycast={NO_RAYCAST}>
          <cylinderGeometry args={[0.045, 0.065, 0.95, 12]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.22} />
        </mesh>
      </group>
    </group>
  );
}

/** Digital multimeter with dial & leads (Illustrative / decor only) */
export function MultimeterProp({ lcdTex, position = [6.3, BENCH_TOP_Y, -2.5] }) {
  return (
    <group name="prop-multimeter" position={position} rotation={[0, -0.35, 0]}>
      {/* Protective yellow holster */}
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[2.0, 0.44, 3.2]} />
        <meshStandardMaterial color="#eab308" roughness={0.62} metalness={0.05} />
      </mesh>
      {/* Dark face */}
      <mesh position={[0, 0.45, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[1.68, 0.04, 2.86]} />
        <meshStandardMaterial color="#1f2937" roughness={0.55} />
      </mesh>
      {/* LCD */}
      <mesh position={[0, 0.48, -0.78]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
        <planeGeometry args={[1.38, 0.68]} />
        <meshStandardMaterial map={lcdTex} roughness={0.35} />
      </mesh>
      {/* Rotary selector dial */}
      <mesh position={[0, 0.5, 0.28]} castShadow raycast={NO_RAYCAST}>
        <cylinderGeometry args={[0.52, 0.55, 0.14, 24]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.59, 0.28]} rotation={[0, 0.4, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.12, 0.08, 0.88]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>
      {/* Probe jacks */}
      {[
        { x: -0.45, color: '#dc2626' },
        { x: 0, color: '#0f172a' },
        { x: 0.45, color: '#dc2626' },
      ].map(({ x, color }, idx) => (
        <mesh key={idx} position={[x, 0.48, 1.12]} raycast={NO_RAYCAST}>
          <cylinderGeometry args={[0.11, 0.11, 0.06, 14]} />
          <meshStandardMaterial color={color} roughness={0.45} />
        </mesh>
      ))}
    </group>
  );
}

/** Mini half-size breadboard with instanced tie-points + curved jumper wires */
export function BreadboardProp({ position = [6.1, BENCH_TOP_Y, 1.8] }) {
  const holeRef = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const holes = useMemo(() => {
    const arr = [];
    for (let r = 0; r < 14; r += 1) {
      const z = -1.6 + r * 0.245;
      for (let c = 0; c < 4; c += 1) {
        arr.push([-0.68 + c * 0.18, z], [0.14 + c * 0.18, z]);
      }
    }
    return arr;
  }, []);

  useEffect(() => {
    if (!holeRef.current) return;
    holes.forEach(([x, z], i) => {
      dummy.position.set(x, 0.215, z);
      dummy.updateMatrix();
      holeRef.current.setMatrixAt(i, dummy.matrix);
    });
    holeRef.current.instanceMatrix.needsUpdate = true;
  }, [holes, dummy]);

  const wires = useMemo(() => {
    const specs = [
      { pts: [[-0.5, 0.22, -0.6], [-0.4, 0.68, -0.2], [0.3, 0.68, 0.2], [0.5, 0.22, 0.5]], color: '#ef4444' },
      { pts: [[-0.32, 0.22, 0.8], [-0.2, 0.62, 1.15], [0.4, 0.62, 1.15], [0.32, 0.22, 0.9]], color: '#22c55e' },
      { pts: [[0.14, 0.22, -1.1], [0.25, 0.58, -0.5], [0.65, 0.58, -0.1], [0.68, 0.22, 0.2]], color: '#f59e0b' },
    ];
    return specs.map((w) => ({
      color: w.color,
      geo: new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(w.pts.map((p) => new THREE.Vector3(...p))),
        18,
        0.032,
        8,
        false,
      ),
    }));
  }, []);

  useEffect(() => () => {
    wires.forEach((w) => w.geo.dispose());
  }, [wires]);

  return (
    <group name="prop-breadboard" position={position} rotation={[0, -0.18, 0]}>
      <mesh position={[0, 0.1, 0]} castShadow receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[2.1, 0.2, 3.8]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.62} />
      </mesh>
      {/* Power rail accent stripes */}
      <mesh position={[-0.92, 0.205, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.04, 0.01, 3.4]} />
        <meshStandardMaterial color="#dc2626" roughness={0.5} />
      </mesh>
      <mesh position={[0.92, 0.205, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.04, 0.01, 3.4]} />
        <meshStandardMaterial color="#2563eb" roughness={0.5} />
      </mesh>
      <instancedMesh ref={holeRef} args={[null, null, holes.length]} raycast={NO_RAYCAST}>
        <boxGeometry args={[0.065, 0.02, 0.065]} />
        <meshStandardMaterial color="#0f172a" roughness={0.9} />
      </instancedMesh>
      {wires.map((w, idx) => (
        <mesh key={idx} geometry={w.geo} castShadow raycast={NO_RAYCAST}>
          <meshStandardMaterial color={w.color} roughness={0.45} />
        </mesh>
      ))}
    </group>
  );
}

/** USB-B cable entering the left edge, plus precision tweezers & screwdriver */
export function ToolsAndCableProps({ showCable = true }) {
  const cableGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.2, 0.36, -1.06),
      new THREE.Vector3(-5.1, 0.06, -1.12),
      new THREE.Vector3(-6.4, BENCH_TOP_Y + 0.08, -0.4),
      new THREE.Vector3(-8.2, BENCH_TOP_Y + 0.08, 0.55),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.085, 10, false);
  }, []);

  useEffect(() => () => cableGeo.dispose(), [cableGeo]);

  return (
    <group name="prop-tools-cable">
      {showCable && (
        <group>
          <mesh position={[-3.95, 0.56, -1.06]} castShadow raycast={NO_RAYCAST}>
            <boxGeometry args={[0.62, 0.42, 0.58]} />
            <meshStandardMaterial color="#1e293b" roughness={0.52} />
          </mesh>
          <mesh geometry={cableGeo} castShadow raycast={NO_RAYCAST}>
            <meshStandardMaterial color="#1d4ed8" roughness={0.48} />
          </mesh>
        </group>
      )}

      {/* Precision screwdriver */}
      <group position={[-4.9, BENCH_TOP_Y + 0.11, 2.35]} rotation={[0, 0.42, Math.PI / 2]}>
        <mesh position={[0, -0.45, 0]} castShadow raycast={NO_RAYCAST}>
          <cylinderGeometry args={[0.11, 0.12, 1.35, 14]} />
          <meshStandardMaterial color="#0284c7" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow raycast={NO_RAYCAST}>
          <cylinderGeometry args={[0.038, 0.038, 1.1, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.22} />
        </mesh>
      </group>

      {/* Precision tweezers */}
      <group position={[-4.4, BENCH_TOP_Y + 0.04, 1.45]} rotation={[0, -0.25, 0]}>
        <mesh position={[0, 0, -0.04]} rotation={[0, 0.04, 0]} castShadow raycast={NO_RAYCAST}>
          <boxGeometry args={[1.65, 0.03, 0.05]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0, 0.04]} rotation={[0, -0.04, 0]} castShadow raycast={NO_RAYCAST}>
          <boxGeometry args={[1.65, 0.03, 0.05]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.25} />
        </mesh>
      </group>
    </group>
  );
}

/** Articulated bench lamp with warm practical glow */
export function DeskLampProp({ position = [-7.8, BENCH_TOP_Y, -4.8] }) {
  return (
    <group name="prop-desk-lamp" position={position} rotation={[0, 0.65, 0]}>
      <mesh position={[0, 0.14, 0]} castShadow receiveShadow raycast={NO_RAYCAST}>
        <cylinderGeometry args={[0.92, 1.02, 0.28, 22]} />
        <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.38} />
      </mesh>
      <mesh position={[0, 1.65, -0.22]} rotation={[-0.22, 0, 0]} castShadow raycast={NO_RAYCAST}>
        <cylinderGeometry args={[0.09, 0.1, 3.2, 12]} />
        <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.32} />
      </mesh>
      <mesh position={[0, 3.55, 1.05]} rotation={[1.02, 0, 0]} castShadow raycast={NO_RAYCAST}>
        <cylinderGeometry args={[0.075, 0.085, 2.9, 12]} />
        <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.32} />
      </mesh>
      {/* Lamp shade */}
      <mesh position={[0, 3.82, 2.55]} rotation={[0.55, 0, 0]} castShadow raycast={NO_RAYCAST}>
        <coneGeometry args={[0.88, 0.85, 22, 1, true]} />
        <meshStandardMaterial color="#0f172a" metalness={0.55} roughness={0.42} side={THREE.DoubleSide} />
      </mesh>
      {/* Warm diffuser bulb */}
      <mesh position={[0, 3.58, 2.68]} raycast={NO_RAYCAST}>
        <sphereGeometry args={[0.26, 14, 14]} />
        <meshBasicMaterial color="#fef3c7" />
      </mesh>
      <pointLight position={[0, 3.35, 2.75]} color="#ffedd5" intensity={14} distance={15} decay={2} />
    </group>
  );
}
