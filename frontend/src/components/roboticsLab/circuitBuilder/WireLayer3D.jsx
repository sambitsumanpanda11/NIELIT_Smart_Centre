import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { resolveEndpointPosition } from './wireEngine';

const BOOT_MAT = { color: '#0f172a', roughness: 0.65, metalness: 0.1 };

function buildArchGeometry(start, end) {
  const dist = Math.hypot(end[0] - start[0], end[2] - start[2]);
  const lift = Math.min(2.6, Math.max(0.75, 0.55 + dist * 0.22));
  const peakY = Math.max(start[1], end[1]) + lift;

  const p0 = new THREE.Vector3(start[0], start[1] + 0.08, start[2]);
  const p1 = new THREE.Vector3(
    start[0] + (end[0] - start[0]) * 0.22,
    peakY,
    start[2] + (end[2] - start[2]) * 0.22,
  );
  const p2 = new THREE.Vector3(
    start[0] + (end[0] - start[0]) * 0.78,
    peakY,
    start[2] + (end[2] - start[2]) * 0.78,
  );
  const p3 = new THREE.Vector3(end[0], end[1] + 0.08, end[2]);

  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
  return new THREE.TubeGeometry(curve, 26, 0.036, 10, false);
}

function SingleJumperWire({ start, end, color, isSelected, isPreview = false, onSelect }) {
  const [hovered, setHovered] = useState(false);

  const geo = useMemo(() => buildArchGeometry(start, end), [start, end]);
  useEffect(() => () => geo.dispose(), [geo]);

  useEffect(() => {
    if (!hovered || isPreview) return undefined;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered, isPreview]);

  const activeColor = isSelected ? '#38bdf8' : hovered && !isPreview ? '#f59e0b' : color;

  return (
    <group>
      <mesh
        geometry={geo}
        castShadow={!isPreview}
        onClick={
          isPreview
            ? undefined
            : (e) => {
                e.stopPropagation();
                onSelect?.();
              }
        }
        onPointerOver={
          isPreview
            ? undefined
            : (e) => {
                e.stopPropagation();
                setHovered(true);
              }
        }
        onPointerOut={
          isPreview
            ? undefined
            : (e) => {
                e.stopPropagation();
                setHovered(false);
              }
        }
      >
        <meshStandardMaterial
          color={activeColor}
          roughness={0.42}
          metalness={0.08}
          transparent={isPreview}
          opacity={isPreview ? 0.55 : 1}
          emissive={isSelected ? '#0284c7' : hovered && !isPreview ? '#b45309' : '#000000'}
          emissiveIntensity={isSelected ? 0.45 : hovered ? 0.3 : 0}
        />
      </mesh>
      {/* Dupont male pin boots at each endpoint */}
      {!isPreview &&
        [start, end].map((pt, idx) => (
          <mesh key={idx} position={[pt[0], pt[1] + 0.08, pt[2]]} castShadow>
            <boxGeometry args={[0.11, 0.18, 0.11]} />
            <meshStandardMaterial {...BOOT_MAT} />
          </mesh>
        ))}
    </group>
  );
}

/**
 * Renders all virtual jumper wires + optional live preview wire.
 * Re-computes endpoint curves automatically when connected components move.
 */
export default function WireLayer3D({
  wires = [],
  selectedWireId = null,
  onSelectWire,
  previewWire = null, // { from, to, color }
  context,
}) {
  return (
    <group name="virtual-wire-layer">
      {wires.map((w) => {
        const start = resolveEndpointPosition(w.from, context);
        const end = resolveEndpointPosition(w.to, context);
        if (!start || !end) return null;
        return (
          <SingleJumperWire
            key={w.id}
            start={start}
            end={end}
            color={w.color}
            isSelected={w.id === selectedWireId}
            onSelect={() => onSelectWire?.(w.id)}
          />
        );
      })}

      {previewWire?.from && previewWire?.to && (() => {
        const start = resolveEndpointPosition(previewWire.from, context);
        const end = resolveEndpointPosition(previewWire.to, context);
        if (!start || !end) return null;
        return (
          <SingleJumperWire
            start={start}
            end={end}
            color={previewWire.color || '#38bdf8'}
            isSelected={false}
            isPreview
          />
        );
      })()}
    </group>
  );
}
