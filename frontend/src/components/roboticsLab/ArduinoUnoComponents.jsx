import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import {
  createBrushedMetalTexture,
  createFiberglassBumpTexture,
  createMarkingTexture,
  createUnoSilkscreenTextures,
} from '../digitalTwin/boardTextures';
import {
  UNO_ANALOG_SOCKET_POSITIONS,
  UNO_COMPONENTS,
  UNO_DIGITAL_SOCKET_POSITIONS,
  UNO_DIMENSIONS,
  UNO_PINS,
  UNO_POWER_SOCKET_POSITIONS,
} from './ArduinoUnoData';
import BoardPinLayer from './BoardPinLayer';

const METAL_SHIELD = { color: '#d4d9e1', metalness: 0.9, roughness: 0.24 };
const GOLD_PIN = { color: '#e2b857', metalness: 0.92, roughness: 0.22 };
const NYLON_BLACK = { color: '#1b1f27', metalness: 0.08, roughness: 0.72 };
const IC_BLACK = { color: '#181c23', metalness: 0.1, roughness: 0.56 };

/** Rounded beveled PCB extruded with brass-plated mounting holes */
function RoundedPcb({ width, depth, thickness, radius, holes, topTex, bottomTex, bumpTex, edgeColor }) {
  const geometry = useMemo(() => {
    const hw = width / 2;
    const hd = depth / 2;
    const r = Math.min(radius, hw * 0.2, hd * 0.2);
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hd);
    shape.lineTo(hw - r, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    shape.lineTo(hw, hd - r);
    shape.quadraticCurveTo(hw, hd, hw - r, hd);
    shape.lineTo(-hw + r, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    shape.lineTo(-hw, -hd + r);
    shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -thickness / 2, 0);
    return geo;
  }, [width, depth, thickness, radius]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial color={edgeColor} roughness={0.48} metalness={0.05} />
      </mesh>
      <mesh position={[0, thickness / 2 + 0.016, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width - 0.04, depth - 0.04]} />
        <meshStandardMaterial map={topTex} bumpMap={bumpTex} bumpScale={0.004} roughness={0.44} metalness={0.06} />
      </mesh>
      <mesh position={[0, -thickness / 2 - 0.016, 0]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width - 0.04, depth - 0.04]} />
        <meshStandardMaterial map={bottomTex} bumpMap={bumpTex} bumpScale={0.004} roughness={0.46} metalness={0.06} />
      </mesh>
      {holes.map(([hx, hz], idx) => (
        <group key={idx} position={[hx, 0, hz]}>
          <mesh>
            <cylinderGeometry args={[0.19, 0.19, thickness + 0.036, 20]} />
            <meshStandardMaterial color="#d4a942" metalness={0.88} roughness={0.28} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.115, 0.115, thickness + 0.042, 18]} />
            <meshStandardMaterial color="#0b1018" roughness={0.95} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Instanced female socket openings on pin headers */
function InstancedSockets({ positions, size = 0.11, yOffset = 0 }) {
  const ref = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    if (!ref.current) return;
    positions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y + yOffset, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [positions, yOffset, dummy]);

  return (
    <instancedMesh ref={ref} args={[null, null, positions.length]}>
      <boxGeometry args={[size, 0.03, size]} />
      <meshStandardMaterial color="#05070a" roughness={0.95} />
    </instancedMesh>
  );
}

/** Instanced metallic header pins */
function InstancedPins({ positions, height = 0.56, radius = 0.032, material = GOLD_PIN }) {
  const ref = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    if (!ref.current) return;
    positions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [positions, dummy]);

  return (
    <instancedMesh ref={ref} args={[null, null, positions.length]} castShadow>
      <boxGeometry args={[radius * 2, height, radius * 2]} />
      <meshStandardMaterial {...material} />
    </instancedMesh>
  );
}

/** Instanced metallic through-hole solder joints aligned to exact PCB pad coordinates */
function InstancedSolderJoints({ pads }) {
  const ref = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    if (!ref.current) return;
    pads.forEach(([x, z], i) => {
      dummy.position.set(x, -0.106, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [pads, dummy]);

  return (
    <instancedMesh ref={ref} args={[null, null, pads.length]}>
      <cylinderGeometry args={[0.052, 0.088, 0.028, 12]} />
      <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.22} />
    </instancedMesh>
  );
}

/** Instanced SMD resistors & ceramic capacitors for authentic PCB density */
function InstancedSmdPassives({ items, color = '#22262e', size = [0.16, 0.07, 0.09] }) {
  const ref = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    if (!ref.current) return;
    items.forEach(([x, y, z, rot = 0], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [items, dummy]);

  return (
    <instancedMesh ref={ref} args={[null, null, items.length]}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.5} metalness={0.18} />
    </instancedMesh>
  );
}

/** Hollow brushed-metal port shield facing -X (left edge of Uno) */
function HollowUsbShield({ position, metalTex }) {
  const w = 1.24;
  const h = 0.94;
  const d = 1.06;
  const t = 0.06;
  return (
    <group position={position}>
      <mesh position={[0, h / 2 - t / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, t, d]} />
        <meshStandardMaterial {...METAL_SHIELD} map={metalTex} />
      </mesh>
      <mesh position={[0, -h / 2 + t / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, t, d]} />
        <meshStandardMaterial {...METAL_SHIELD} map={metalTex} />
      </mesh>
      <mesh position={[0, 0, -d / 2 + t / 2]} castShadow receiveShadow>
        <boxGeometry args={[w, h, t]} />
        <meshStandardMaterial {...METAL_SHIELD} map={metalTex} />
      </mesh>
      <mesh position={[0, 0, d / 2 - t / 2]} castShadow receiveShadow>
        <boxGeometry args={[w, h, t]} />
        <meshStandardMaterial {...METAL_SHIELD} map={metalTex} />
      </mesh>
      <mesh position={[w / 2 - t / 2, 0, 0]} castShadow>
        <boxGeometry args={[t, h, d]} />
        <meshStandardMaterial {...METAL_SHIELD} map={metalTex} />
      </mesh>
      <mesh position={[-0.08, 0, 0]}>
        <boxGeometry args={[w - 0.18, h - 0.16, d - 0.16]} />
        <meshStandardMaterial color="#0b0e14" roughness={0.95} />
      </mesh>
      {/* Internal white/blue USB-B tongue */}
      <mesh position={[-0.22, -0.02, 0]}>
        <boxGeometry args={[0.62, 0.34, 0.42]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.48} />
      </mesh>
      {/* Gold internal contacts */}
      {[-0.12, 0.12].map((pz) => (
        <mesh key={pz} position={[-0.28, 0.17, pz]}>
          <boxGeometry args={[0.32, 0.04, 0.055]} />
          <meshStandardMaterial {...GOLD_PIN} />
        </mesh>
      ))}
    </group>
  );
}

/** Interactive wrapper with smooth hover & selection emissive highlight + optional label */
function SelectablePart({ id, selectedId, onSelect, showLabels, label, labelPos = [0, 0.75, 0], children }) {
  const [hovered, setHovered] = useState(false);
  const isSelected = selectedId === id;

  useEffect(() => {
    if (!hovered) return undefined;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered]);

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        onSelect(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        setHovered(false);
      }}
    >
      {children}
      {(isSelected || hovered) && (
        <mesh position={[labelPos[0], 0.11, labelPos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.24, 0.32, 24]} />
          <meshBasicMaterial
            color={isSelected ? '#38bdf8' : '#f59e0b'}
            transparent
            opacity={isSelected ? 0.9 : 0.65}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {showLabels && (
        <Html position={labelPos} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              padding: '2px 6px',
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              background: isSelected ? '#0284c7' : 'rgba(11, 18, 32, 0.88)',
              color: '#f8fafc',
              border: isSelected ? '1px solid #7dd3fc' : '1px solid rgba(148, 163, 184, 0.4)',
              boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
            }}
          >
            {label}
          </div>
        </Html>
      )}
    </group>
  );
}

/** Complete physically accurate Arduino Uno Rev3 3D hardware assembly */
export function ArduinoUnoAssembly({
  selectedId,
  onSelect,
  showLabels,
  selectedPinId = null,
  onSelectPin,
  correctPinIds = [],
  incorrectPinId = null,
  showPinTooltips = true,
}) {
  const textures = useMemo(() => {
    const uno = createUnoSilkscreenTextures();
    return {
      top: uno.top,
      bottom: uno.bottom,
      bump: createFiberglassBumpTexture(),
      metal: createBrushedMetalTexture(),
      atmega328p: createMarkingTexture([
        { text: 'ATMEGA328P-PU', bold: true, size: 22 },
        { text: 'ATMEL · 16MHz', size: 15 },
      ]),
      atmega16u2: createMarkingTexture([
        { text: 'MEGA16U2', bold: true, size: 22 },
        { text: 'USB', size: 16 },
      ]),
      crystal: createMarkingTexture([{ text: '16.000', bold: true, size: 28 }], {
        bg: '#d4d9e1',
        fg: '#334155',
        width: 192,
        height: 96,
      }),
    };
  }, []);

  // Clean up GPU textures on unmount
  useEffect(() => () => {
    Object.values(textures).forEach((tex) => tex?.dispose?.());
  }, [textures]);

  // Single source of truth: exact header socket positions imported from ArduinoUnoData.js
  const digitalSockets = UNO_DIGITAL_SOCKET_POSITIONS;
  const powerSockets = UNO_POWER_SOCKET_POSITIONS;
  const analogSockets = UNO_ANALOG_SOCKET_POSITIONS;
  const dipLegs = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 14; i += 1) {
      const lx = -0.82 + i * 0.254;
      arr.push([lx, 0.28, 0.14], [lx, 0.28, 1.1]);
    }
    return arr;
  }, []);
  const icsp328Pins = useMemo(() => {
    const arr = [];
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 2; c += 1) {
        arr.push([2.85 + c * 0.254, 0.42, -0.15 + r * 0.254]);
      }
    }
    return arr;
  }, []);
  const icsp16u2Pins = useMemo(() => {
    const arr = [];
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        arr.push([-1.44 + c * 0.254, 0.42, -1.78 + r * 0.254]);
      }
    }
    return arr;
  }, []);
  const smdResistors = useMemo(
    () => [
      [-1.1, 0.13, -1.1], [-0.88, 0.13, -1.1], [-0.66, 0.13, -1.1],
      [-0.38, 0.13, -1.1], [0.42, 0.13, -1.45, Math.PI / 2], [0.7, 0.13, -1.45, Math.PI / 2],
      [1.05, 0.13, -0.92], [1.35, 0.13, -0.92], [1.75, 0.13, -0.92],
      [-0.25, 0.13, 1.56], [0.05, 0.13, 1.56], [-1.72, 0.13, 0.92, Math.PI / 2],
    ],
    [],
  );
  const smdCaps = useMemo(
    () => [
      [-0.86, 0.13, -0.45], [-0.66, 0.13, -0.45], [0.15, 0.13, -1.42],
      [0.85, 0.13, -0.58], [1.45, 0.13, -0.52], [-1.78, 0.13, -0.15],
      [0.2, 0.13, 1.56], [0.55, 0.13, 1.56],
    ],
    [],
  );

  const labelMap = useMemo(
    () => Object.fromEntries(UNO_COMPONENTS.map((c) => [c.id, `${c.designator} · ${c.name.split(' ')[0]}`])),
    [],
  );

  // Underside through-hole solder joints derived 1:1 from actual top-side pad arrays (72 pads total)
  const solderPads = useMemo(
    () => [
      ...digitalSockets.map(([x, , z]) => [x, z]),
      ...powerSockets.map(([x, , z]) => [x, z]),
      ...analogSockets.map(([x, , z]) => [x, z]),
      ...dipLegs.map(([x, , z]) => [x, z]),
      ...icsp328Pins.map(([x, , z]) => [x, z]),
      ...icsp16u2Pins.map(([x, , z]) => [x, z]),
    ],
    [digitalSockets, powerSockets, analogSockets, dipLegs, icsp328Pins, icsp16u2Pins],
  );

  return (
    <group>
      <RoundedPcb
        width={UNO_DIMENSIONS.length}
        depth={UNO_DIMENSIONS.width}
        thickness={UNO_DIMENSIONS.thickness}
        radius={UNO_DIMENSIONS.cornerRadius}
        holes={UNO_DIMENSIONS.mountingHoles}
        topTex={textures.top}
        bottomTex={textures.bottom}
        bumpTex={textures.bump}
        edgeColor="#006e75"
      />

      {/* Verified underside through-hole solder joints */}
      <InstancedSolderJoints pads={solderPads} />

      {/* Board-agnostic individual interactive pin layer (takes priority over header click) */}
      <BoardPinLayer
        pins={UNO_PINS}
        selectedPinId={selectedPinId}
        correctPinIds={correctPinIds}
        incorrectPinId={incorrectPinId}
        onSelectPin={onSelectPin}
        showTooltips={showPinTooltips}
      />

      {/* Supporting SMD passives */}
      <InstancedSmdPassives items={smdResistors} color="#1f242d" />
      <InstancedSmdPassives items={smdCaps} color="#b48a5a" size={[0.14, 0.08, 0.09]} />

      {/* 1. ATmega328P DIP-28 */}
      <SelectablePart id="atmega328p" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="U1 · ATmega328P" labelPos={[0.85, 0.95, 0.62]}>
        <mesh position={[0.85, 0.2, 0.62]} castShadow>
          <boxGeometry args={[3.55, 0.22, 0.98]} />
          <meshStandardMaterial {...NYLON_BLACK} />
        </mesh>
        <mesh position={[0.85, 0.36, 0.62]} castShadow>
          <boxGeometry args={[3.42, 0.18, 0.72]} />
          <meshStandardMaterial map={textures.atmega328p} roughness={0.52} metalness={0.08} />
        </mesh>
        <InstancedPins positions={dipLegs} height={0.28} radius={0.025} material={METAL_SHIELD} />
      </SelectablePart>

      {/* 2. ATmega16U2 USB Interface IC */}
      <SelectablePart id="atmega16u2" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="U3 · ATmega16U2" labelPos={[-1.42, 0.72, -0.58]}>
        <mesh position={[-1.42, 0.15, -0.58]} castShadow>
          <boxGeometry args={[0.56, 0.11, 0.56]} />
          <meshStandardMaterial map={textures.atmega16u2} roughness={0.52} metalness={0.1} />
        </mesh>
      </SelectablePart>

      {/* 3. USB Type-B Port */}
      <SelectablePart id="usb_b" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="USB-B" labelPos={[-3.08, 1.4, -1.06]}>
        <HollowUsbShield position={[-3.08, 0.62, -1.06]} metalTex={textures.metal} />
      </SelectablePart>

      {/* 4. DC Barrel Jack */}
      <SelectablePart id="barrel_jack" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="DC Jack" labelPos={[-2.88, 1.38, 1.56]}>
        <group position={[-2.88, 0.62, 1.56]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.38, 1.02, 0.9]} />
            <meshStandardMaterial {...NYLON_BLACK} />
          </mesh>
          <mesh position={[-0.64, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.31, 0.31, 0.18, 22]} />
            <meshStandardMaterial color="#05070a" roughness={0.95} />
          </mesh>
          <mesh position={[-0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.09, 0.09, 0.36, 16]} />
            <meshStandardMaterial {...GOLD_PIN} />
          </mesh>
        </group>
      </SelectablePart>

      {/* 5. NCP1117 5V Voltage Regulator */}
      <SelectablePart id="voltage_reg" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="5V Reg" labelPos={[-1.42, 0.72, 1.54]}>
        <group position={[-1.42, 0.16, 1.54]}>
          <mesh castShadow>
            <boxGeometry args={[0.64, 0.18, 0.36]} />
            <meshStandardMaterial {...IC_BLACK} />
          </mesh>
          <mesh position={[0, -0.04, 0.25]} castShadow>
            <boxGeometry args={[0.34, 0.06, 0.22]} />
            <meshStandardMaterial {...METAL_SHIELD} />
          </mesh>
          {[-0.2, 0, 0.2].map((lx) => (
            <mesh key={lx} position={[lx, -0.06, -0.22]}>
              <boxGeometry args={[0.08, 0.04, 0.18]} />
              <meshStandardMaterial {...METAL_SHIELD} />
            </mesh>
          ))}
        </group>
      </SelectablePart>

      {/* 6. 16 MHz Crystal Oscillator */}
      <SelectablePart id="crystal" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="16 MHz" labelPos={[-0.95, 0.76, 0.08]}>
        <mesh position={[-0.95, 0.22, 0.08]} scale={[1.45, 0.55, 0.78]} castShadow>
          <cylinderGeometry args={[0.26, 0.26, 0.42, 22]} />
          <meshStandardMaterial {...METAL_SHIELD} map={textures.crystal} />
        </mesh>
      </SelectablePart>

      {/* 7. Reset Push Button */}
      <SelectablePart id="reset_btn" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="Reset" labelPos={[-2.68, 0.85, -2.06]}>
        <group position={[-2.68, 0.2, -2.06]}>
          <mesh castShadow>
            <boxGeometry args={[0.6, 0.18, 0.6]} />
            <meshStandardMaterial {...METAL_SHIELD} />
          </mesh>
          <mesh position={[0, 0.14, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.17, 0.14, 20]} />
            <meshStandardMaterial color="#dc2626" roughness={0.42} />
          </mesh>
        </group>
      </SelectablePart>

      {/* 8. Digital I/O Headers */}
      <SelectablePart id="digital_header" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="Digital D0–D13" labelPos={[0.68, 1.12, -2.32]}>
        <mesh position={[-0.27, 0.44, -2.32]} castShadow receiveShadow>
          <boxGeometry args={[2.56, 0.56, 0.27]} />
          <meshStandardMaterial {...NYLON_BLACK} />
        </mesh>
        <mesh position={[2.13, 0.44, -2.32]} castShadow receiveShadow>
          <boxGeometry args={[2.06, 0.56, 0.27]} />
          <meshStandardMaterial {...NYLON_BLACK} />
        </mesh>
        <InstancedSockets positions={digitalSockets} />
      </SelectablePart>

      {/* 9. Power Header */}
      <SelectablePart id="power_header" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="Power" labelPos={[0.22, 1.12, 2.32]}>
        <mesh position={[0.22, 0.44, 2.32]} castShadow receiveShadow>
          <boxGeometry args={[2.06, 0.56, 0.27]} />
          <meshStandardMaterial {...NYLON_BLACK} />
        </mesh>
        <InstancedSockets positions={powerSockets} />
      </SelectablePart>

      {/* 10. Analog Input Header */}
      <SelectablePart id="analog_header" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="Analog A0–A5" labelPos={[2.22, 1.12, 2.32]}>
        <mesh position={[2.22, 0.44, 2.32]} castShadow receiveShadow>
          <boxGeometry args={[1.55, 0.56, 0.27]} />
          <meshStandardMaterial {...NYLON_BLACK} />
        </mesh>
        <InstancedSockets positions={analogSockets} />
      </SelectablePart>

      {/* 11. ICSP Header (ATmega328P) */}
      <SelectablePart id="icsp_328" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="ICSP (328P)" labelPos={[2.98, 0.98, 0.1]}>
        <mesh position={[2.98, 0.2, 0.1]} castShadow>
          <boxGeometry args={[0.54, 0.18, 0.78]} />
          <meshStandardMaterial {...NYLON_BLACK} />
        </mesh>
        <InstancedPins positions={icsp328Pins} height={0.5} />
      </SelectablePart>

      {/* 12. ICSP Header (ATmega16U2) */}
      <SelectablePart id="icsp_16u2" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="ICSP (16U2)" labelPos={[-1.18, 0.95, -1.64]}>
        <mesh position={[-1.18, 0.2, -1.64]} castShadow>
          <boxGeometry args={[0.78, 0.18, 0.54]} />
          <meshStandardMaterial {...NYLON_BLACK} />
        </mesh>
        <InstancedPins positions={icsp16u2Pins} height={0.5} />
      </SelectablePart>

      {/* 13. Built-in LED (L) */}
      <SelectablePart id="led_l" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="LED L" labelPos={[-0.35, 0.65, -1.52]}>
        <mesh position={[-0.35, 0.14, -1.52]}>
          <boxGeometry args={[0.2, 0.09, 0.11]} />
          <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={1.6} roughness={0.28} />
        </mesh>
      </SelectablePart>

      {/* 14. ON / TX / RX LEDs */}
      <SelectablePart id="leds_status" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="ON/TX/RX" labelPos={[1.35, 0.65, -1.32]}>
        {[
          { x: 1.05, color: '#22c55e' },
          { x: 1.35, color: '#f59e0b' },
          { x: 1.65, color: '#f59e0b' },
        ].map(({ x, color }) => (
          <mesh key={x} position={[x, 0.14, -1.32]}>
            <boxGeometry args={[0.2, 0.09, 0.11]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4} roughness={0.28} />
          </mesh>
        ))}
      </SelectablePart>

      {/* 15. LMV358 Op-Amp */}
      <SelectablePart id="opamp" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label={labelMap.opamp} labelPos={[-0.45, 0.65, 0.72]}>
        <mesh position={[-0.45, 0.14, 0.72]} castShadow>
          <boxGeometry args={[0.42, 0.12, 0.34]} />
          <meshStandardMaterial {...IC_BLACK} />
        </mesh>
      </SelectablePart>

      {/* 16. Bulk Electrolytic Capacitors & Polyfuse */}
      <SelectablePart id="passives_caps" selectedId={selectedId} onSelect={onSelect} showLabels={showLabels} label="Caps & F1" labelPos={[-2.12, 0.92, 0.42]}>
        <group position={[-2.12, 0.3, 0.42]}>
          {[-0.26, 0.32].map((cz) => (
            <group key={cz} position={[0, 0, cz]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.23, 0.23, 0.42, 20]} />
                <meshStandardMaterial {...METAL_SHIELD} />
              </mesh>
              <mesh position={[0, 0.22, 0]}>
                <cylinderGeometry args={[0.21, 0.21, 0.02, 20]} />
                <meshStandardMaterial color="#1e293b" roughness={0.6} />
              </mesh>
            </group>
          ))}
          {/* Green 500mA resettable polyfuse */}
          <mesh position={[-0.22, -0.14, -0.82]} castShadow>
            <boxGeometry args={[0.44, 0.1, 0.34]} />
            <meshStandardMaterial color="#166534" roughness={0.45} metalness={0.15} />
          </mesh>
        </group>
      </SelectablePart>
    </group>
  );
}
