import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createBrushedMetalTexture,
  createEsp32SilkscreenTextures,
  createFiberglassBumpTexture,
  createMarkingTexture,
  createRpiSilkscreenTextures,
  createUnoSilkscreenTextures,
} from './boardTextures';

function makeRoundedRectShape(w, d, r = 0.2, holes = []) {
  const hw = w / 2;
  const hd = d / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  holes.forEach(([hx, hz, hr]) => {
    const p = new THREE.Path();
    p.absarc(hx, -hz, hr, 0, Math.PI * 2, true);
    s.holes.push(p);
  });
  return s;
}

function RoundedPcb({ width, depth, thickness = 0.16, radius = 0.22, edgeColor, topTex, bottomTex, bumpTex, holes = [] }) {
  const geom = useMemo(() => {
    const shape = makeRoundedRectShape(width, depth, radius, holes);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -thickness / 2, 0);
    return g;
  }, [width, depth, thickness, radius, holes]);

  useEffect(() => () => geom.dispose(), [geom]);

  return (
    <group>
      <mesh geometry={geom} castShadow receiveShadow>
        <meshStandardMaterial color={edgeColor} roughness={0.45} metalness={0.05} bumpMap={bumpTex} bumpScale={0.008} />
      </mesh>
      {/* Top & bottom silkscreen planes */}
      <mesh position={[0, thickness / 2 + 0.017, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width - 0.06, depth - 0.06]} />
        <meshStandardMaterial map={topTex} roughness={0.42} metalness={0.08} bumpMap={bumpTex} bumpScale={0.005} />
      </mesh>
      <mesh position={[0, -thickness / 2 - 0.017, 0]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width - 0.06, depth - 0.06]} />
        <meshStandardMaterial map={bottomTex} roughness={0.45} metalness={0.06} />
      </mesh>
      {/* Brass annular mounting rings */}
      {holes.map(([hx, hz, hr], i) => (
        <group key={i} position={[hx, 0, hz]}>
          <mesh position={[0, thickness / 2 + 0.019, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[hr, hr + 0.11, 20]} />
            <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.22} />
          </mesh>
          <mesh position={[0, -thickness / 2 - 0.019, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[hr, hr + 0.11, 20]} />
            <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.22} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function SelectablePart({
  partId,
  label,
  position,
  hitArgs,
  selectedPartId,
  onSelect,
  showLabels,
  labelOffsetY = 0.6,
  children,
}) {
  const [hovered, setHovered] = useState(false);
  const isSelected = selectedPartId === partId;

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(partId);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {children}
      {/* Subtle selection / hover highlight envelope */}
      {(isSelected || hovered) && hitArgs && (
        <mesh>
          <boxGeometry args={[hitArgs[0] + 0.06, hitArgs[1] + 0.06, hitArgs[2] + 0.06]} />
          <meshStandardMaterial
            color={isSelected ? '#38bdf8' : '#7dd3fc'}
            emissive={isSelected ? '#0284c7' : '#38bdf8'}
            emissiveIntensity={isSelected ? 0.55 : 0.25}
            transparent
            opacity={isSelected ? 0.26 : 0.12}
            depthWrite={false}
          />
        </mesh>
      )}
      {hitArgs && (
        <mesh>
          <boxGeometry args={hitArgs} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {showLabels && label && (
        <Html position={[0, labelOffsetY, 0]} center distanceFactor={11} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              whiteSpace: 'nowrap',
              padding: '2px 6px',
              borderRadius: 4,
              background: isSelected ? '#0284c7' : hovered ? '#1e293b' : 'rgba(15, 23, 42, 0.85)',
              color: '#ffffff',
              fontSize: 10,
              fontWeight: 600,
              boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
            }}
          >
            {label}
          </div>
        </Html>
      )}
    </group>
  );
}

/** Instanced male gold header pins */
function InstancedPins({ positions, size = [0.055, 0.55, 0.055], color = '#d4af37', metalness = 0.92, roughness = 0.2 }) {
  const ref = useRef();
  const geom = useMemo(() => new THREE.BoxGeometry(size[0], size[1], size[2]), [size[0], size[1], size[2]]);
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => {
    if (!ref.current || !positions.length) return;
    const d = new THREE.Object3D();
    positions.forEach((p, i) => {
      d.position.set(p[0], p[1], p[2]);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      ref.current.setMatrixAt(i, d.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [positions]);
  if (!positions.length) return null;
  return (
    <instancedMesh ref={ref} args={[geom, null, positions.length]} castShadow>
      <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />
    </instancedMesh>
  );
}

/** Instanced recessed square holes on top of female headers */
function InstancedSockets({ positions, size = 0.1 }) {
  const ref = useRef();
  useEffect(() => {
    if (!ref.current || !positions.length) return;
    const d = new THREE.Object3D();
    positions.forEach((p, i) => {
      d.position.set(p[0], p[1], p[2]);
      d.updateMatrix();
      ref.current.setMatrixAt(i, d.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [positions]);
  if (!positions.length) return null;
  return (
    <instancedMesh ref={ref} args={[null, null, positions.length]}>
      <boxGeometry args={[size, 0.025, size]} />
      <meshStandardMaterial color="#05070a" roughness={0.95} />
    </instancedMesh>
  );
}

/** Instanced 0805 SMD passive resistors & ceramic capacitors */
function InstancedSmdPassives({ items }) {
  const bodyRef = useRef();
  const capRef = useRef();
  const count = items.length;
  useEffect(() => {
    if (!count || !bodyRef.current || !capRef.current) return;
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      const rot = it.rot || 0;
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, rot, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      bodyRef.current.setMatrixAt(i, d.matrix);
      col.set(it.kind === 'cap' ? '#b08956' : '#181b20');
      bodyRef.current.setColorAt(i, col);

      [-0.085, 0.085].forEach((off, ci) => {
        const dx = Math.cos(rot) * off;
        const dz = -Math.sin(rot) * off;
        d.position.set(it.x + dx, it.y, it.z + dz);
        d.updateMatrix();
        capRef.current.setMatrixAt(i * 2 + ci, d.matrix);
      });
    });
    bodyRef.current.instanceMatrix.needsUpdate = true;
    if (bodyRef.current.instanceColor) bodyRef.current.instanceColor.needsUpdate = true;
    capRef.current.instanceMatrix.needsUpdate = true;
  }, [items, count]);
  if (!count) return null;
  return (
    <group>
      <instancedMesh ref={bodyRef} args={[null, null, count]}>
        <boxGeometry args={[0.14, 0.055, 0.085]} />
        <meshStandardMaterial roughness={0.5} metalness={0.1} />
      </instancedMesh>
      <instancedMesh ref={capRef} args={[null, null, count * 2]}>
        <boxGeometry args={[0.045, 0.058, 0.088]} />
        <meshStandardMaterial color="#d4d8df" metalness={0.88} roughness={0.22} />
      </instancedMesh>
    </group>
  );
}

/** Hollow rectangular metallic port shield */
function HollowShieldPort({ w, h, d, wall = 0.055, metalTex, tongueColor = null, tongueY = 0, goldPins = 0 }) {
  return (
    <group>
      {/* Top, bottom, left, right, back plates forming real cavity */}
      <mesh position={[0, h / 2 - wall / 2, 0]} castShadow><boxGeometry args={[w, wall, d]} /><meshStandardMaterial map={metalTex} color="#dce1e8" metalness={0.9} roughness={0.24} /></mesh>
      <mesh position={[0, -h / 2 + wall / 2, 0]} castShadow><boxGeometry args={[w, wall, d]} /><meshStandardMaterial map={metalTex} color="#dce1e8" metalness={0.9} roughness={0.24} /></mesh>
      <mesh position={[0, 0, -d / 2 + wall / 2]} castShadow><boxGeometry args={[w, h, wall]} /><meshStandardMaterial map={metalTex} color="#dce1e8" metalness={0.9} roughness={0.24} /></mesh>
      <mesh position={[0, 0, d / 2 - wall / 2]} castShadow><boxGeometry args={[w, h, wall]} /><meshStandardMaterial map={metalTex} color="#dce1e8" metalness={0.9} roughness={0.24} /></mesh>
      <mesh position={[w / 2 - wall / 2, 0, 0]} castShadow><boxGeometry args={[wall, h, d]} /><meshStandardMaterial map={metalTex} color="#cbd5e1" metalness={0.88} roughness={0.26} /></mesh>
      {/* Dark interior recess */}
      <mesh position={[0.05, 0, 0]}><boxGeometry args={[w - 0.16, h - wall * 2.2, d - wall * 2.2]} /><meshStandardMaterial color="#0b0e14" roughness={0.9} /></mesh>
      {/* Internal plastic tongue */}
      {tongueColor && (
        <mesh position={[-w * 0.08, tongueY, 0]}>
          <boxGeometry args={[w * 0.72, h * 0.24, d * 0.62]} />
          <meshStandardMaterial color={tongueColor} roughness={0.48} />
        </mesh>
      )}
      {goldPins > 0 && Array.from({ length: goldPins }).map((_, i) => (
        <mesh key={i} position={[-w * 0.24, tongueY + 0.06, ((i - (goldPins - 1) / 2) * d * 0.16)]}>
          <boxGeometry args={[0.26, 0.03, 0.04]} />
          <meshStandardMaterial color="#d4af37" metalness={0.92} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

/* =========================================================================
   1. ARDUINO UNO REV3 (#00878F teal solder mask, 68.6 mm × 53.4 mm ratio)
   ========================================================================= */
export function ArduinoUnoRealistic({ selectedPartId, onSelect, showLabels }) {
  const assets = useMemo(() => {
    const silk = createUnoSilkscreenTextures();
    return {
      silk,
      bump: createFiberglassBumpTexture(),
      metal: createBrushedMetalTexture(),
      mcuTex: createMarkingTexture([{ text: 'ATMEGA328P-PU', bold: true, size: 22 }, { text: 'MICROCHIP · 16MHz', size: 14 }], { bg: '#14171c', fg: '#cbd5e1', width: 320, height: 96 }),
      crystalTex: createMarkingTexture([{ text: '16.000', bold: true, size: 32 }], { bg: '#d4d8df', fg: '#334155', width: 192, height: 80 }),
      regTex: createMarkingTexture([{ text: 'NCP1117', bold: true, size: 24 }, { text: '5.0V', size: 20 }], { bg: '#15181e', fg: '#cbd5e1' }),
    };
  }, []);

  useEffect(() => () => {
    assets.silk.top.dispose();
    assets.silk.bottom.dispose();
    assets.bump.dispose();
    assets.metal.dispose();
    assets.mcuTex.dispose();
    assets.crystalTex.dispose();
    assets.regTex.dispose();
  }, [assets]);

  const holes = useMemo(() => [
    [-2.03, -2.41, 0.15],
    [-1.9, 2.41, 0.15],
    [3.16, -1.16, 0.15],
    [3.16, 1.58, 0.15],
  ], []);

  const mcuLegs = useMemo(() => {
    const list = [];
    for (let i = 0; i < 14; i += 1) {
      const lx = -1.52 + i * 0.234;
      list.push([lx, -0.02, -0.42]);
      list.push([lx, -0.02, 0.42]);
    }
    return list;
  }, []);

  const digitalSockets = useMemo(() => {
    const list = [];
    for (let i = 0; i < 10; i += 1) list.push([-1.95 + i * 0.23, 0.365, 0]);
    for (let i = 0; i < 8; i += 1) list.push([0.52 + i * 0.23, 0.365, 0]);
    return list;
  }, []);

  const powerSockets = useMemo(() => Array.from({ length: 8 }).map((_, i) => [-0.88 + i * 0.25, 0.365, 0]), []);
  const analogSockets = useMemo(() => Array.from({ length: 6 }).map((_, i) => [-0.62 + i * 0.25, 0.365, 0]), []);
  const icspPins = useMemo(() => {
    const list = [];
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 2; c += 1) list.push([-0.12 + c * 0.24, 0.28, -0.24 + r * 0.24]);
    }
    return list;
  }, []);

  const smds = useMemo(() => [
    { x: -1.4, y: 0.125, z: -0.65, kind: 'cap' },
    { x: -1.1, y: 0.125, z: -0.65, kind: 'res' },
    { x: -0.8, y: 0.125, z: -0.65, kind: 'cap' },
    { x: -0.25, y: 0.125, z: -0.85, kind: 'res', rot: Math.PI / 2 },
    { x: 0.25, y: 0.125, z: -0.85, kind: 'cap' },
    { x: 0.6, y: 0.125, z: -0.85, kind: 'res' },
    { x: 1.85, y: 0.125, z: -0.55, kind: 'cap' },
    { x: 2.15, y: 0.125, z: -0.55, kind: 'res' },
    { x: 2.15, y: 0.125, z: 1.55, kind: 'cap', rot: Math.PI / 2 },
    { x: -0.35, y: 0.125, z: 1.45, kind: 'cap' },
  ], []);

  const crystalGeom = useMemo(() => new RoundedBoxGeometry(0.92, 0.24, 0.36, 4, 0.11), []);
  useEffect(() => () => crystalGeom.dispose(), [crystalGeom]);

  return (
    <group>
      <RoundedPcb width={6.86} depth={5.34} thickness={0.16} edgeColor="#00757c" topTex={assets.silk.top} bottomTex={assets.silk.bottom} bumpTex={assets.bump} holes={holes} />
      <InstancedSmdPassives items={smds} />

      {/* Electrolytic smoothing capacitors near Barrel Jack */}
      {[-0.45, -1.0].map((cz, i) => (
        <group key={i} position={[-1.95 + i * 0.56, 0.34, 0.35]}>
          <mesh castShadow><cylinderGeometry args={[0.21, 0.21, 0.48, 18]} /><meshStandardMaterial color="#cbd5e1" metalness={0.86} roughness={0.22} /></mesh>
          <mesh position={[0, 0.242, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.19, 18]} /><meshStandardMaterial color="#0f172a" roughness={0.5} /></mesh>
        </group>
      ))}
      {/* ATmega16U2 USB interface chip */}
      <mesh position={[-1.25, 0.13, -1.3]} castShadow><boxGeometry args={[0.48, 0.08, 0.48]} /><meshStandardMaterial color="#15181e" roughness={0.42} /></mesh>

      {/* 1. ATmega328P DIP-28 Microcontroller + Socket */}
      <SelectablePart partId="uno-mcu" label="ATmega328P" position={[1.15, 0.22, 0.72]} hitArgs={[3.55, 0.42, 0.96]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.58}>
        <mesh position={[0, -0.04, 0]} castShadow><boxGeometry args={[3.48, 0.14, 0.82]} /><meshStandardMaterial color="#0e1116" roughness={0.72} /></mesh>
        <mesh position={[0, 0.12, 0]} castShadow><boxGeometry args={[3.42, 0.2, 0.7]} /><meshStandardMaterial color="#161920" roughness={0.45} /></mesh>
        <mesh position={[0, 0.222, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[3.15, 0.56]} /><meshStandardMaterial map={assets.mcuTex} roughness={0.5} /></mesh>
        {/* Half-moon notch */}
        <mesh position={[-1.68, 0.223, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.09, 12]} /><meshStandardMaterial color="#0b0d11" /></mesh>
        <InstancedPins positions={mcuLegs} size={[0.06, 0.24, 0.05]} color="#d4d8df" metalness={0.88} roughness={0.22} />
      </SelectablePart>

      {/* 2. USB-B Port (hollow brushed shield + tongue + 4 gold pins) */}
      <SelectablePart partId="uno-usb" label="USB-B" position={[-2.95, 0.62, -1.25]} hitArgs={[1.65, 1.08, 1.2]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.86}>
        <HollowShieldPort w={1.65} h={1.08} d={1.2} metalTex={assets.metal} tongueColor="#e2e8f0" tongueY={0} goldPins={4} />
      </SelectablePart>

      {/* 3. DC Barrel Jack */}
      <SelectablePart partId="uno-barrel" label="Barrel Jack" position={[-2.8, 0.56, 1.72]} hitArgs={[1.45, 0.96, 0.92]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.8}>
        <mesh castShadow receiveShadow><boxGeometry args={[1.45, 0.96, 0.92]} /><meshStandardMaterial color="#111419" roughness={0.72} /></mesh>
        {/* Recessed front circular bore */}
        <mesh position={[-0.73, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.31, 0.31, 0.06, 20]} /><meshStandardMaterial color="#050608" roughness={0.95} /></mesh>
        {/* Center brass pin */}
        <mesh position={[-0.58, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.085, 0.085, 0.42, 14]} /><meshStandardMaterial color="#d4af37" metalness={0.92} roughness={0.2} /></mesh>
        {/* Side solder tabs */}
        <mesh position={[0.1, -0.44, 0.48]}><boxGeometry args={[0.24, 0.16, 0.05]} /><meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.24} /></mesh>
      </SelectablePart>

      {/* 4. 5V Voltage Regulator (NCP1117 SOT-223) */}
      <SelectablePart partId="uno-reg" label="5V Reg (NCP1117)" position={[-1.4, 0.22, 1.35]} hitArgs={[0.85, 0.42, 0.72]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.5}>
        {/* Silver heatsink tab */}
        <mesh position={[0, -0.06, 0.24]}><boxGeometry args={[0.42, 0.05, 0.28]} /><meshStandardMaterial color="#d4d8df" metalness={0.92} roughness={0.2} /></mesh>
        <mesh castShadow><boxGeometry args={[0.68, 0.22, 0.4]} /><meshStandardMaterial color="#161920" roughness={0.45} /></mesh>
        <mesh position={[0, 0.112, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.58, 0.3]} /><meshStandardMaterial map={assets.regTex} /></mesh>
        {[-0.2, 0, 0.2].map((lx) => (
          <mesh key={lx} position={[lx, -0.07, -0.26]}><boxGeometry args={[0.06, 0.05, 0.16]} /><meshStandardMaterial color="#d4d8df" metalness={0.9} roughness={0.22} /></mesh>
        ))}
      </SelectablePart>

      {/* 5. 16 MHz Crystal Oscillator (HC-49S oval can) */}
      <SelectablePart partId="uno-crystal" label="16 MHz" position={[-0.95, 0.22, 0.15]} hitArgs={[1.0, 0.38, 0.5]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.48}>
        <mesh geometry={crystalGeom} castShadow><meshStandardMaterial map={assets.metal} color="#dce1e8" metalness={0.92} roughness={0.2} /></mesh>
        <mesh position={[0, 0.123, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.62, 0.24]} /><meshStandardMaterial map={assets.crystalTex} /></mesh>
      </SelectablePart>

      {/* 6. Reset Tactile Button */}
      <SelectablePart partId="uno-reset" label="RESET" position={[-2.75, 0.2, -2.2]} hitArgs={[0.72, 0.45, 0.72]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.48}>
        <mesh castShadow><boxGeometry args={[0.54, 0.16, 0.54]} /><meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} /></mesh>
        <mesh position={[0, 0.12, 0]} castShadow><cylinderGeometry args={[0.16, 0.16, 0.14, 18]} /><meshStandardMaterial color="#dc2626" roughness={0.42} /></mesh>
        {[[-0.28, -0.22], [0.28, -0.22], [-0.28, 0.22], [0.28, 0.22]].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, -0.06, lz]}><boxGeometry args={[0.08, 0.05, 0.08]} /><meshStandardMaterial color="#d4d8df" metalness={0.9} /></mesh>
        ))}
      </SelectablePart>

      {/* 7. Digital I/O Female Header (1x10 + 1x8) */}
      <SelectablePart partId="uno-digital" label="Digital D0–D13" position={[0.65, 0.44, -2.35]} hitArgs={[4.5, 0.74, 0.4]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.62}>
        <mesh position={[-0.92, 0, 0]} castShadow><boxGeometry args={[2.38, 0.72, 0.32]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <mesh position={[1.34, 0, 0]} castShadow><boxGeometry args={[1.9, 0.72, 0.32]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedSockets positions={digitalSockets} />
      </SelectablePart>

      {/* 8. Power Header (1x8) */}
      <SelectablePart partId="uno-power" label="Power Header" position={[-0.45, 0.44, 2.35]} hitArgs={[2.1, 0.74, 0.4]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.62}>
        <mesh castShadow><boxGeometry args={[2.06, 0.72, 0.32]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedSockets positions={powerSockets} />
      </SelectablePart>

      {/* 9. Analog Input Header (1x6) */}
      <SelectablePart partId="uno-analog" label="Analog A0–A5" position={[1.85, 0.44, 2.35]} hitArgs={[1.7, 0.74, 0.4]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.62}>
        <mesh castShadow><boxGeometry args={[1.64, 0.72, 0.32]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedSockets positions={analogSockets} />
      </SelectablePart>

      {/* 10. ICSP Header (2x3 male pins) */}
      <SelectablePart partId="uno-icsp" label="ICSP" position={[2.95, 0.22, 0.05]} hitArgs={[0.72, 0.65, 0.92]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.64}>
        <mesh position={[0, -0.04, 0]} castShadow><boxGeometry args={[0.56, 0.16, 0.84]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedPins positions={icspPins} size={[0.058, 0.56, 0.058]} />
      </SelectablePart>

      {/* 11. Built-in LED L (D13) */}
      <SelectablePart partId="uno-led-l" label="LED L (D13)" position={[-0.45, 0.15, -1.65]} hitArgs={[0.72, 0.45, 0.5]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.42}>
        <mesh><boxGeometry args={[0.24, 0.1, 0.14]} /><meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.85} transparent opacity={0.9} /></mesh>
        {[-0.14, 0.14].map((x) => (
          <mesh key={x} position={[x, 0, 0]}><boxGeometry args={[0.05, 0.105, 0.145]} /><meshStandardMaterial color="#d4d8df" metalness={0.9} roughness={0.22} /></mesh>
        ))}
      </SelectablePart>

      {/* 12. ON / TX / RX LEDs */}
      <SelectablePart partId="uno-led-pwr" label="ON / TX / RX" position={[1.45, 0.15, -1.45]} hitArgs={[0.98, 0.45, 0.55]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.42}>
        {[
          { x: -0.28, color: '#22c55e', em: '#16a34a' },
          { x: 0, color: '#fbbf24', em: '#d97706' },
          { x: 0.28, color: '#fbbf24', em: '#d97706' },
        ].map((l, i) => (
          <group key={i} position={[l.x, 0, 0]}>
            <mesh><boxGeometry args={[0.16, 0.09, 0.12]} /><meshStandardMaterial color={l.color} emissive={l.em} emissiveIntensity={i === 0 ? 1.0 : 0.4} /></mesh>
          </group>
        ))}
      </SelectablePart>
    </group>
  );
}

/* =========================================================================
   2. ESP32 DEVKIT (30-PIN, Matte Black Solder Mask)
   ========================================================================= */
export function Esp32Realistic({ selectedPartId, onSelect, showLabels }) {
  const assets = useMemo(() => {
    const silk = createEsp32SilkscreenTextures();
    return {
      silk,
      bump: createFiberglassBumpTexture(),
      metal: createBrushedMetalTexture(),
      rfTex: createMarkingTexture([{ text: 'ESP-WROOM-32', bold: true, size: 22 }, { text: 'FCC ID: 2AC7Z', size: 13 }, { text: 'Wi-Fi · BLE', size: 14 }], { bg: '#d4d8df', fg: '#334155', width: 256, height: 192 }),
      uartTex: createMarkingTexture([{ text: 'CP2102', bold: true, size: 28 }], { bg: '#15181e', fg: '#cbd5e1' }),
    };
  }, []);

  useEffect(() => () => {
    assets.silk.top.dispose();
    assets.silk.bottom.dispose();
    assets.bump.dispose();
    assets.metal.dispose();
    assets.rfTex.dispose();
    assets.uartTex.dispose();
  }, [assets]);

  const leftPins = useMemo(() => Array.from({ length: 15 }).map((_, i) => [-1.96 + i * 0.28, -0.34, 0]), []);
  const rightPins = useMemo(() => Array.from({ length: 15 }).map((_, i) => [-1.96 + i * 0.28, -0.34, 0]), []);
  const smds = useMemo(() => [
    { x: -1.1, y: 0.125, z: 0.08, kind: 'cap' },
    { x: -0.9, y: 0.125, z: -0.1, kind: 'res' },
    { x: -1.75, y: 0.125, z: -0.38, kind: 'res' },
    { x: -1.75, y: 0.125, z: 0.38, kind: 'cap' },
    { x: -0.65, y: 0.125, z: 0.65, kind: 'cap' },
  ], []);

  return (
    <group>
      <RoundedPcb width={5.5} depth={2.8} thickness={0.16} radius={0.14} edgeColor="#12151c" topTex={assets.silk.top} bottomTex={assets.silk.bottom} bumpTex={assets.bump} />
      <InstancedSmdPassives items={smds} />

      {/* ESP-WROOM-32 RF Shield */}
      <SelectablePart partId="esp-module" label="ESP32-WROOM-32" position={[0.55, 0.29, 0]} hitArgs={[1.98, 0.5, 1.9]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.62}>
        {/* Sub-PCB */}
        <mesh position={[0, -0.17, 0]}><boxGeometry args={[2.55, 0.06, 1.88]} /><meshStandardMaterial color="#181c24" roughness={0.5} /></mesh>
        {/* Brushed nickel-silver shield can */}
        <mesh castShadow receiveShadow><boxGeometry args={[1.86, 0.34, 1.82]} /><meshStandardMaterial map={assets.metal} color="#dfe4ea" metalness={0.9} roughness={0.24} /></mesh>
        <mesh position={[0, 0.172, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1.66, 1.45]} /><meshStandardMaterial map={assets.rfTex} roughness={0.35} /></mesh>
      </SelectablePart>

      {/* Meandered Gold PCB Wi-Fi Antenna */}
      <SelectablePart partId="esp-antenna" label="PCB Antenna" position={[2.08, 0.13, 0]} hitArgs={[0.96, 0.32, 1.86]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.48}>
        <mesh><boxGeometry args={[0.9, 0.04, 1.82]} /><meshStandardMaterial color="#12151c" roughness={0.52} /></mesh>
        {/* Real meandered copper/gold trace bars */}
        {[-0.65, -0.35, -0.05, 0.25, 0.55].map((z, i) => (
          <mesh key={i} position={[0, 0.028, z]}>
            <boxGeometry args={[0.68, 0.015, 0.08]} />
            <meshStandardMaterial color="#d4af37" metalness={0.92} roughness={0.22} />
          </mesh>
        ))}
        <mesh position={[0.32, 0.028, -0.5]}><boxGeometry args={[0.08, 0.015, 0.38]} /><meshStandardMaterial color="#d4af37" metalness={0.92} roughness={0.22} /></mesh>
        <mesh position={[-0.32, 0.028, -0.2]}><boxGeometry args={[0.08, 0.015, 0.38]} /><meshStandardMaterial color="#d4af37" metalness={0.92} roughness={0.22} /></mesh>
        <mesh position={[0.32, 0.028, 0.1]}><boxGeometry args={[0.08, 0.015, 0.38]} /><meshStandardMaterial color="#d4af37" metalness={0.92} roughness={0.22} /></mesh>
        <mesh position={[-0.32, 0.028, 0.4]}><boxGeometry args={[0.08, 0.015, 0.38]} /><meshStandardMaterial color="#d4af37" metalness={0.92} roughness={0.22} /></mesh>
      </SelectablePart>

      {/* Micro-USB Port */}
      <SelectablePart partId="esp-usb" label="Micro-USB" position={[-2.55, 0.24, 0]} hitArgs={[0.76, 0.42, 0.92]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.54}>
        <HollowShieldPort w={0.68} h={0.3} d={0.82} wall={0.04} metalTex={assets.metal} tongueColor="#1e293b" />
      </SelectablePart>

      {/* AMS1117 3.3V Voltage Regulator */}
      <SelectablePart partId="esp-reg" label="3.3V Reg" position={[-1.4, 0.19, 0.58]} hitArgs={[0.72, 0.42, 0.58]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.46}>
        <mesh position={[0, -0.04, 0.2]}><boxGeometry args={[0.38, 0.04, 0.22]} /><meshStandardMaterial color="#d4d8df" metalness={0.92} roughness={0.2} /></mesh>
        <mesh castShadow><boxGeometry args={[0.58, 0.16, 0.36]} /><meshStandardMaterial color="#15181e" roughness={0.45} /></mesh>
      </SelectablePart>

      {/* CP2102 USB-to-UART Bridge */}
      <SelectablePart partId="esp-uart" label="UART Bridge" position={[-1.25, 0.16, -0.45]} hitArgs={[0.7, 0.4, 0.7]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.44}>
        <mesh castShadow><boxGeometry args={[0.52, 0.09, 0.52]} /><meshStandardMaterial color="#15181e" roughness={0.42} /></mesh>
        <mesh position={[0, 0.048, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.42, 0.28]} /><meshStandardMaterial map={assets.uartTex} /></mesh>
      </SelectablePart>

      {/* EN & BOOT Tactile Switches */}
      {[
        { id: 'esp-en', label: 'EN', z: -0.82 },
        { id: 'esp-boot', label: 'BOOT', z: 0.82 },
      ].map((b) => (
        <SelectablePart key={b.id} partId={b.id} label={b.label} position={[-2.1, 0.18, b.z]} hitArgs={[0.68, 0.45, 0.62]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.48}>
          <mesh castShadow><boxGeometry args={[0.38, 0.14, 0.32]} /><meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} /></mesh>
          <mesh position={[0, 0.09, 0]}><cylinderGeometry args={[0.09, 0.09, 0.08, 12]} /><meshStandardMaterial color="#f8fafc" roughness={0.4} /></mesh>
        </SelectablePart>
      ))}

      {/* Power LED */}
      <SelectablePart partId="esp-led" label="PWR LED" position={[-1.55, 0.14, 0]} hitArgs={[0.58, 0.4, 0.5]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.38}>
        <mesh><boxGeometry args={[0.18, 0.08, 0.12]} /><meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={0.9} /></mesh>
      </SelectablePart>

      {/* Two Parallel 1x15 Male Pin Headers protruding downward */}
      <SelectablePart partId="esp-left" label="Left Header (15)" position={[0.05, 0, -1.16]} hitArgs={[4.15, 0.72, 0.38]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.78}>
        <mesh position={[0, -0.14, 0]}><boxGeometry args={[4.1, 0.14, 0.2]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedPins positions={leftPins} size={[0.05, 0.48, 0.05]} />
      </SelectablePart>
      <SelectablePart partId="esp-right" label="Right Header (15)" position={[0.05, 0, 1.16]} hitArgs={[4.15, 0.72, 0.38]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.78}>
        <mesh position={[0, -0.14, 0]}><boxGeometry args={[4.1, 0.14, 0.2]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedPins positions={rightPins} size={[0.05, 0.48, 0.05]} />
      </SelectablePart>
    </group>
  );
}

/* =========================================================================
   3. RASPBERRY PI 4 MODEL B (Dark Green #0B6B3A, 85 mm × 56 mm)
   ========================================================================= */
export function RaspberryPi4Realistic({ selectedPartId, onSelect, showLabels }) {
  const assets = useMemo(() => {
    const silk = createRpiSilkscreenTextures();
    return {
      silk,
      bump: createFiberglassBumpTexture(),
      metal: createBrushedMetalTexture(),
      socTex: createMarkingTexture([{ text: 'BROADCOM', bold: true, size: 18 }, { text: 'BCM2711', bold: true, size: 28 }], { bg: '#cfd5de', fg: '#334155', width: 224, height: 224 }),
      ramTex: createMarkingTexture([{ text: 'LPDDR4', bold: true, size: 24 }, { text: '4GB', size: 20 }], { bg: '#15181e', fg: '#cbd5e1', width: 192, height: 224 }),
    };
  }, []);

  useEffect(() => () => {
    assets.silk.top.dispose();
    assets.silk.bottom.dispose();
    assets.bump.dispose();
    assets.metal.dispose();
    assets.socTex.dispose();
    assets.ramTex.dispose();
  }, [assets]);

  const holes = useMemo(() => [
    [-3.9, -2.45, 0.15],
    [1.9, -2.45, 0.15],
    [-3.9, 2.45, 0.15],
    [1.9, 2.45, 0.15],
  ], []);

  const gpioPins = useMemo(() => {
    const list = [];
    for (let i = 0; i < 20; i += 1) {
      const px = -2.4 + i * 0.253;
      list.push([px, 0.24, -0.125]);
      list.push([px, 0.24, 0.125]);
    }
    return list;
  }, []);

  const poePins = useMemo(() => [[-0.12, 0.22, -0.12], [0.12, 0.22, -0.12], [-0.12, 0.22, 0.12], [0.12, 0.22, 0.12]], []);
  const smds = useMemo(() => [
    { x: -1.8, y: 0.135, z: 0.9, kind: 'cap' },
    { x: -1.5, y: 0.135, z: 1.15, kind: 'res' },
    { x: -0.4, y: 0.135, z: 1.55, kind: 'cap' },
    { x: 0.9, y: 0.135, z: -1.15, kind: 'res' },
    { x: 1.35, y: 0.135, z: -1.15, kind: 'cap' },
    { x: 1.8, y: 0.135, z: 1.55, kind: 'cap' },
  ], []);

  return (
    <group>
      <RoundedPcb width={8.5} depth={5.6} thickness={0.18} radius={0.28} edgeColor="#08532c" topTex={assets.silk.top} bottomTex={assets.silk.bottom} bumpTex={assets.bump} holes={holes} />
      <InstancedSmdPassives items={smds} />

      {/* PoE 4-pin Header (supporting detail) */}
      <group position={[1.55, 0.18, -1.65]}>
        <mesh><boxGeometry args={[0.48, 0.14, 0.48]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedPins positions={poePins} size={[0.052, 0.42, 0.052]} />
      </group>

      {/* BCM2711 SoC with shiny metallic heat-spreader */}
      <SelectablePart partId="rpi-soc" label="BCM2711 SoC" position={[-0.6, 0.2, 0.2]} hitArgs={[1.52, 0.36, 1.52]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.52}>
        <mesh castShadow><boxGeometry args={[1.45, 0.2, 1.45]} /><meshStandardMaterial map={assets.metal} color="#d4dae3" metalness={0.86} roughness={0.24} /></mesh>
        <mesh position={[0, 0.104, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1.3, 1.3]} /><meshStandardMaterial map={assets.socTex} roughness={0.34} /></mesh>
      </SelectablePart>

      {/* LPDDR4 RAM */}
      <SelectablePart partId="rpi-ram" label="LPDDR4 RAM" position={[1.05, 0.17, 0.2]} hitArgs={[1.22, 0.3, 1.42]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.48}>
        <mesh castShadow><boxGeometry args={[1.15, 0.14, 1.35]} /><meshStandardMaterial color="#15181e" roughness={0.44} /></mesh>
        <mesh position={[0, 0.073, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.98, 1.12]} /><meshStandardMaterial map={assets.ramTex} /></mesh>
      </SelectablePart>

      {/* 40-Pin GPIO Header (2x20 gold pins) */}
      <SelectablePart partId="rpi-gpio" label="40-Pin GPIO (3.3V)" position={[-0.5, 0.2, -2.3]} hitArgs={[5.2, 0.72, 0.6]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.68}>
        <mesh position={[0, -0.02, 0]} castShadow><boxGeometry args={[5.15, 0.2, 0.52]} /><meshStandardMaterial color="#12151a" roughness={0.72} /></mesh>
        <InstancedPins positions={gpioPins} size={[0.052, 0.54, 0.052]} />
      </SelectablePart>

      {/* Wireless Shield */}
      <SelectablePart partId="rpi-rf" label="Wi-Fi / BT" position={[-2.95, 0.22, -0.75]} hitArgs={[1.26, 0.34, 1.5]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.5}>
        <mesh castShadow><boxGeometry args={[1.18, 0.24, 1.42]} /><meshStandardMaterial map={assets.metal} color="#dce1e8" metalness={0.9} roughness={0.24} /></mesh>
      </SelectablePart>

      {/* USB-C Power Port (opening faces +Z edge) */}
      <SelectablePart partId="rpi-usbc" label="USB-C (5V)" position={[-3.1, 0.22, 2.48]} hitArgs={[0.98, 0.36, 0.78]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.5}>
        <group rotation={[0, -Math.PI / 2, 0]}>
          <HollowShieldPort w={0.72} h={0.26} d={0.9} wall={0.04} metalTex={assets.metal} tongueColor="#1e293b" />
        </group>
      </SelectablePart>

      {/* 2x Micro-HDMI (openings face +Z edge) */}
      <SelectablePart partId="rpi-hdmi" label="2× Micro-HDMI" position={[-1.05, 0.22, 2.48]} hitArgs={[1.9, 0.36, 0.76]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.5}>
        <group position={[-0.48, 0, 0]} rotation={[0, -Math.PI / 2, 0]}><HollowShieldPort w={0.68} h={0.22} d={0.68} wall={0.035} metalTex={assets.metal} tongueColor="#1e293b" /></group>
        <group position={[0.48, 0, 0]} rotation={[0, -Math.PI / 2, 0]}><HollowShieldPort w={0.68} h={0.22} d={0.68} wall={0.035} metalTex={assets.metal} tongueColor="#1e293b" /></group>
      </SelectablePart>

      {/* 3.5mm Black Audio Jack */}
      <SelectablePart partId="rpi-av" label="3.5mm AV" position={[1.25, 0.3, 2.38]} hitArgs={[0.74, 0.5, 0.98]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.56}>
        <mesh castShadow><boxGeometry args={[0.66, 0.42, 0.88]} /><meshStandardMaterial color="#12151a" roughness={0.68} /></mesh>
        <mesh position={[0, 0.02, 0.45]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.19, 0.19, 0.1, 16]} /><meshStandardMaterial color="#1f2937" roughness={0.55} /></mesh>
        <mesh position={[0, 0.02, 0.505]} rotation={[Math.PI / 2, 0, 0]}><circleGeometry args={[0.11, 16]} /><meshStandardMaterial color="#050608" /></mesh>
      </SelectablePart>

      {/* CSI & DSI FFC Ribbon Connectors */}
      {[
        { id: 'rpi-csi', label: 'CSI Camera', pos: [0.45, 0.22, 1.68] },
        { id: 'rpi-dsi', label: 'DSI Display', pos: [-3.85, 0.22, 0.35] },
      ].map((c) => (
        <SelectablePart key={c.id} partId={c.id} label={c.label} position={c.pos} hitArgs={[0.38, 0.36, 1.6]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.52}>
          <mesh castShadow><boxGeometry args={[0.26, 0.22, 1.54]} /><meshStandardMaterial color="#e7e5e4" roughness={0.55} /></mesh>
          <mesh position={[0, 0.13, 0]}><boxGeometry args={[0.18, 0.06, 1.48]} /><meshStandardMaterial color="#1e293b" roughness={0.5} /></mesh>
        </SelectablePart>
      ))}

      {/* Gigabit Ethernet Port (hollow brushed shield facing +X) */}
      <SelectablePart partId="rpi-eth" label="Gigabit LAN" position={[3.35, 0.78, 1.72]} hitArgs={[1.95, 1.38, 1.58]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.96}>
        <group rotation={[0, Math.PI, 0]}>
          <HollowShieldPort w={1.95} h={1.38} d={1.58} metalTex={assets.metal} />
        </group>
      </SelectablePart>

      {/* Dual Stacked USB 3.0 (Blue tongues, facing +X) */}
      <SelectablePart partId="rpi-usb3" label="USB 3.0" position={[3.35, 0.8, -0.05]} hitArgs={[1.92, 1.42, 1.4]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.98}>
        <group rotation={[0, Math.PI, 0]}>
          <HollowShieldPort w={1.9} h={1.42} d={1.38} metalTex={assets.metal} />
          <mesh position={[-0.2, 0.32, 0]}><boxGeometry args={[1.45, 0.14, 1.1]} /><meshStandardMaterial color="#1d4ed8" roughness={0.45} /></mesh>
          <mesh position={[-0.2, -0.32, 0]}><boxGeometry args={[1.45, 0.14, 1.1]} /><meshStandardMaterial color="#1d4ed8" roughness={0.45} /></mesh>
        </group>
      </SelectablePart>

      {/* Dual Stacked USB 2.0 (Black tongues, facing +X) */}
      <SelectablePart partId="rpi-usb2" label="USB 2.0" position={[3.35, 0.8, -1.78]} hitArgs={[1.92, 1.42, 1.4]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={0.98}>
        <group rotation={[0, Math.PI, 0]}>
          <HollowShieldPort w={1.9} h={1.42} d={1.38} metalTex={assets.metal} />
          <mesh position={[-0.2, 0.32, 0]}><boxGeometry args={[1.45, 0.14, 1.1]} /><meshStandardMaterial color="#111827" roughness={0.5} /></mesh>
          <mesh position={[-0.2, -0.32, 0]}><boxGeometry args={[1.45, 0.14, 1.1]} /><meshStandardMaterial color="#111827" roughness={0.5} /></mesh>
        </group>
      </SelectablePart>

      {/* Underside microSD Card Slot */}
      <SelectablePart partId="rpi-sd" label="microSD (Bottom)" position={[-3.7, -0.18, 0.25]} hitArgs={[1.25, 0.26, 1.3]} selectedPartId={selectedPartId} onSelect={onSelect} showLabels={showLabels} labelOffsetY={-0.5}>
        <mesh castShadow><boxGeometry args={[1.18, 0.14, 1.24]} /><meshStandardMaterial map={assets.metal} color="#d4dae3" metalness={0.88} roughness={0.28} /></mesh>
        {/* microSD card peeking out */}
        <mesh position={[-0.64, 0, 0]}><boxGeometry args={[0.22, 0.06, 0.92]} /><meshStandardMaterial color="#1f2937" roughness={0.5} /></mesh>
      </SelectablePart>
    </group>
  );
}
