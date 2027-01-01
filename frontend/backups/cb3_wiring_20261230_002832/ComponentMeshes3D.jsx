import { useMemo } from 'react';
import * as THREE from 'three';
import { getComponentDef } from './componentCatalog';

const LEAD_MAT = { color: '#cbd5e1', metalness: 0.9, roughness: 0.25 };

/** Renders a thin metallic lead from breadboard hole coordinates up to a target height */
function VerticalLead({ x, y, z, height = 0.28 }) {
  return (
    <mesh position={[x, y + height / 2, z]} castShadow>
      <cylinderGeometry args={[0.022, 0.022, height, 8]} />
      <meshStandardMaterial {...LEAD_MAT} />
    </mesh>
  );
}

/** 5 mm LED with dome, flat cathode side marker, and anode/cathode leads seated in holes */
function LedMesh({ def, positions, isPreview, previewValid }) {
  const aPos = positions.anode;
  const kPos = positions.cathode;
  if (!aPos || !kPos) return null;

  const cx = (aPos[0] + kPos[0]) / 2;
  const cz = (aPos[2] + kPos[2]) / 2;
  const baseY = aPos[1];
  const angle = Math.atan2(kPos[2] - aPos[2], kPos[0] - aPos[0]);

  const bodyColor = isPreview ? (previewValid ? '#22c55e' : '#ef4444') : def.color;
  const opacity = isPreview ? 0.5 : 0.88;

  return (
    <group>
      <VerticalLead x={aPos[0]} y={baseY} z={aPos[2]} height={0.34} />
      <VerticalLead x={kPos[0]} y={baseY} z={kPos[2]} height={0.28} />
      <group position={[cx, baseY + 0.34, cz]} rotation={[0, -angle, 0]}>
        {/* Dome body */}
        <mesh position={[0, 0.16, 0]} castShadow={!isPreview}>
          <cylinderGeometry args={[0.18, 0.18, 0.32, 18]} />
          <meshStandardMaterial
            color={bodyColor}
            transparent
            opacity={opacity}
            roughness={0.22}
            emissive={isPreview ? bodyColor : '#000000'}
            emissiveIntensity={isPreview ? 0.35 : 0}
          />
        </mesh>
        <mesh position={[0, 0.32, 0]} castShadow={!isPreview}>
          <sphereGeometry args={[0.18, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={bodyColor} transparent opacity={opacity} roughness={0.22} />
        </mesh>
        {/* Flat cathode polarity rim marker on -/+ side */}
        <mesh position={[0.13, 0.02, 0]}>
          <boxGeometry args={[0.06, 0.06, 0.24]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

/** 1/4 W axial resistor with color-code bands & bent leads into lead_a / lead_b holes */
function ResistorMesh({ def, positions, isPreview, previewValid }) {
  const aPos = positions.lead_a;
  const bPos = positions.lead_b;
  if (!aPos || !bPos) return null;

  const cx = (aPos[0] + bPos[0]) / 2;
  const cz = (aPos[2] + bPos[2]) / 2;
  const baseY = aPos[1];
  const dist = Math.hypot(bPos[0] - aPos[0], bPos[2] - aPos[2]);
  const angle = Math.atan2(bPos[2] - aPos[2], bPos[0] - aPos[0]);

  const bodyColor = isPreview ? (previewValid ? '#22c55e' : '#ef4444') : '#e5c99f';

  return (
    <group>
      <VerticalLead x={aPos[0]} y={baseY} z={aPos[2]} height={0.2} />
      <VerticalLead x={bPos[0]} y={baseY} z={bPos[2]} height={0.2} />
      <group position={[cx, baseY + 0.2, cz]} rotation={[0, -angle, 0]}>
        {/* Horizontal wire span */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow={!isPreview}>
          <cylinderGeometry args={[0.022, 0.022, dist, 8]} />
          <meshStandardMaterial {...LEAD_MAT} />
        </mesh>
        {/* Ceramic axial body */}
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow={!isPreview}>
          <cylinderGeometry args={[0.105, 0.105, Math.min(dist * 0.62, 0.56), 14]} />
          <meshStandardMaterial color={bodyColor} transparent={isPreview} opacity={isPreview ? 0.5 : 1} roughness={0.55} />
        </mesh>
        {/* Accurate 4-band color code */}
        {!isPreview &&
          (def.bands || []).map((bandColor, idx) => (
            <mesh key={idx} position={[-0.17 + idx * 0.1, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.109, 0.109, 0.045, 14]} />
              <meshStandardMaterial color={bandColor} roughness={0.42} />
            </mesh>
          ))}
      </group>
    </group>
  );
}

/** 6×6 mm tactile SPST push button with 4 corner leads */
function PushButtonMesh({ positions, rotationDeg = 0, isPreview, previewValid }) {
  const pts = Object.values(positions);
  if (pts.length === 0) return null;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  const baseY = pts[0][1];
  const rotY = -((rotationDeg || 0) * Math.PI) / 180;

  const capColor = isPreview ? (previewValid ? '#22c55e' : '#ef4444') : '#1e293b';

  return (
    <group>
      {pts.map((p, i) => (
        <VerticalLead key={i} x={p[0]} y={baseY} z={p[2]} height={0.14} />
      ))}
      <group position={[cx, baseY + 0.14, cz]} rotation={[0, rotY, 0]}>
        <mesh position={[0, 0.12, 0]} castShadow={!isPreview}>
          <boxGeometry args={[0.58, 0.24, 0.58]} />
          <meshStandardMaterial color={capColor} transparent={isPreview} opacity={isPreview ? 0.5 : 1} roughness={0.62} />
        </mesh>
        <mesh position={[0, 0.28, 0]} castShadow={!isPreview}>
          <cylinderGeometry args={[0.16, 0.16, 0.14, 18]} />
          <meshStandardMaterial color={isPreview ? capColor : '#dc2626'} roughness={0.42} />
        </mesh>
      </group>
    </group>
  );
}

/** 10 kΩ Linear Potentiometer with 3 pins & knurled shaft */
function PotentiometerMesh({ positions, rotationDeg = 0, isPreview, previewValid }) {
  const pts = Object.values(positions);
  if (pts.length === 0) return null;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  const baseY = pts[0][1];
  const rotY = -((rotationDeg || 0) * Math.PI) / 180;

  const bodyColor = isPreview ? (previewValid ? '#22c55e' : '#ef4444') : '#0284c7';

  return (
    <group>
      {pts.map((p, i) => (
        <VerticalLead key={i} x={p[0]} y={baseY} z={p[2]} height={0.16} />
      ))}
      <group position={[cx, baseY + 0.16, cz]} rotation={[0, rotY, 0]}>
        <mesh position={[0, 0.26, 0]} castShadow={!isPreview}>
          <boxGeometry args={[0.78, 0.52, 0.62]} />
          <meshStandardMaterial color={bodyColor} transparent={isPreview} opacity={isPreview ? 0.5 : 1} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow={!isPreview}>
          <cylinderGeometry args={[0.16, 0.16, 0.48, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
        {/* Wiper orientation notch */}
        <mesh position={[0, 0.97, -0.09]}>
          <boxGeometry args={[0.04, 0.02, 0.12]} />
          <meshStandardMaterial color="#0f172a" roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
}

/** 12 mm Passive Piezo Buzzer with acoustic port & polarity indicator */
function PiezoBuzzerMesh({ positions, rotationDeg = 0, isPreview, previewValid }) {
  const pts = Object.values(positions);
  if (pts.length === 0) return null;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  const baseY = pts[0][1];
  const rotY = -((rotationDeg || 0) * Math.PI) / 180;

  const bodyColor = isPreview ? (previewValid ? '#22c55e' : '#ef4444') : '#111827';

  return (
    <group>
      {pts.map((p, i) => (
        <VerticalLead key={i} x={p[0]} y={baseY} z={p[2]} height={0.12} />
      ))}
      <group position={[cx, baseY + 0.12, cz]} rotation={[0, rotY, 0]}>
        <mesh position={[0, 0.36, 0]} castShadow={!isPreview}>
          <cylinderGeometry args={[0.48, 0.48, 0.72, 24]} />
          <meshStandardMaterial color={bodyColor} transparent={isPreview} opacity={isPreview ? 0.5 : 1} roughness={0.55} />
        </mesh>
        {!isPreview && (
          <>
            <mesh position={[0, 0.73, 0]}>
              <cylinderGeometry args={[0.11, 0.11, 0.02, 16]} />
              <meshStandardMaterial color="#030712" roughness={0.95} />
            </mesh>
            {/* Positive (+) polarity marker aligned toward pos terminal side (-X) */}
            <mesh position={[-0.28, 0.735, 0]}>
              <boxGeometry args={[0.12, 0.015, 0.035]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
            <mesh position={[-0.28, 0.735, 0]}>
              <boxGeometry args={[0.035, 0.015, 0.12]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
          </>
        )}
      </group>
    </group>
  );
}

/** Dispatches a single catalog component instance to its procedural 3D model */
export function ComponentInstanceMesh({
  def,
  positions,
  rotationDeg = 0,
  isSelected = false,
  isPreview = false,
  previewValid = true,
  onSelect,
}) {
  const center = useMemo(() => {
    const pts = Object.values(positions);
    if (!pts.length) return [0, 0, 0];
    return [
      pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts[0][1],
      pts.reduce((s, p) => s + p[2], 0) / pts.length,
    ];
  }, [positions]);

  if (!def) return null;

  let body = null;
  if (def.id.startsWith('led_')) {
    body = <LedMesh def={def} positions={positions} isPreview={isPreview} previewValid={previewValid} />;
  } else if (def.id.startsWith('resistor_')) {
    body = <ResistorMesh def={def} positions={positions} isPreview={isPreview} previewValid={previewValid} />;
  } else if (def.id === 'push_button') {
    body = <PushButtonMesh positions={positions} rotationDeg={rotationDeg} isPreview={isPreview} previewValid={previewValid} />;
  } else if (def.id === 'potentiometer_10k') {
    body = <PotentiometerMesh positions={positions} rotationDeg={rotationDeg} isPreview={isPreview} previewValid={previewValid} />;
  } else if (def.id === 'piezo_buzzer') {
    body = <PiezoBuzzerMesh positions={positions} rotationDeg={rotationDeg} isPreview={isPreview} previewValid={previewValid} />;
  }

  return (
    <group
      onClick={
        isPreview
          ? undefined
          : (e) => {
              e.stopPropagation();
              onSelect?.();
            }
      }
    >
      {body}
      {isSelected && !isPreview && (
        <mesh position={[center[0], center[1] + 0.036, center[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.26, 0.34, 24]} />
          <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Renders all placed breadboard component instances + optional valid/invalid ghost preview.
 */
export default function ComponentMeshes3D({
  breadboard,
  instances = [],
  selectedInstanceId = null,
  onSelectInstance,
  preview = null, // { componentTypeId, terminalHoles, valid }
}) {
  const resolvePositions = (terminalHoles) => {
    const map = {};
    for (const [termId, holeId] of Object.entries(terminalHoles || {})) {
      const pos = breadboard.getHolePosition(holeId);
      if (pos) map[termId] = pos;
    }
    return map;
  };

  return (
    <group name="breadboard-component-meshes">
      {instances.map((inst) => (
        <ComponentInstanceMesh
          key={inst.instanceId}
          def={getComponentDef(inst.componentTypeId)}
          positions={resolvePositions(inst.terminalHoles)}
          rotationDeg={inst.rotationDeg || 0}
          isSelected={inst.instanceId === selectedInstanceId}
          onSelect={() => onSelectInstance?.(inst.instanceId)}
        />
      ))}

      {preview && preview.terminalHoles && (
        <ComponentInstanceMesh
          def={getComponentDef(preview.componentTypeId)}
          positions={resolvePositions(preview.terminalHoles)}
          rotationDeg={preview.rotationDeg || 0}
          isPreview
          previewValid={Boolean(preview.valid)}
        />
      )}
    </group>
  );
}
