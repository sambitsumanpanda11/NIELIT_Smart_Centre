import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { BREADBOARD_400 } from './breadboardModel';

const NO_RAYCAST = () => null;

/**
 * Reusable 3D 400-Tie-Point Half-Size Virtual Breadboard.
 * - Uses a single InstancedMesh for all 400 holes (1 draw call).
 * - Resolves hole IDs directly via e.instanceId.
 * - Decorative body, DIP channel, and power-rail markings ignore raycasts.
 */
export default function VirtualBreadboard3D({
  model = BREADBOARD_400,
  selectedHoleId = null,
  onSelectHole,
  onHoverHole,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}) {
  const holesMeshRef = useRef(null);
  const [hoveredHoleId, setHoveredHoleId] = useState(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const { config, holes } = model;

  // Populate all 400 instanced tie-point hole transforms
  useEffect(() => {
    if (!holesMeshRef.current) return;
    holes.forEach((h, i) => {
      dummy.position.set(h.position[0], h.position[1] + 0.008, h.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      holesMeshRef.current.setMatrixAt(i, dummy.matrix);
    });
    holesMeshRef.current.instanceMatrix.needsUpdate = true;
  }, [holes, dummy]);

  useEffect(() => {
    if (!hoveredHoleId) return undefined;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hoveredHoleId]);

  const hoveredHole = hoveredHoleId ? model.getHole(hoveredHoleId) : null;
  const selectedHole = selectedHoleId ? model.getHole(selectedHoleId) : null;

  const railStripeLen = config.bodyWidth - 0.72;
  const topRailNegZ = -(config.railOffsetFromCenter + config.railSpacing) - 0.19;
  const topRailPosZ = -config.railOffsetFromCenter + 0.19;
  const botRailPosZ = config.railOffsetFromCenter - 0.19;
  const botRailNegZ = config.railOffsetFromCenter + config.railSpacing + 0.19;

  return (
    <group name="virtual-breadboard-400" position={position} rotation={rotation}>
      {/* Main ABS matte-white breadboard body (decorative — no raycast) */}
      <mesh position={[0, 0, 0]} castShadow receiveShadow raycast={NO_RAYCAST}>
        <boxGeometry args={[config.bodyWidth, config.bodyHeight, config.bodyDepth]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.62} metalness={0.03} />
      </mesh>

      {/* Recessed central DIP isolation channel */}
      <mesh position={[0, config.topSurfaceY - 0.012, 0]} raycast={NO_RAYCAST}>
        <boxGeometry args={[config.bodyWidth - 0.36, 0.04, 0.36]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
      </mesh>

      {/* Power-rail polarity stripes: Red (+), Blue (−) */}
      {[
        { z: topRailNegZ, color: '#2563eb' },
        { z: topRailPosZ, color: '#dc2626' },
        { z: botRailPosZ, color: '#dc2626' },
        { z: botRailNegZ, color: '#2563eb' },
      ].map(({ z, color }, idx) => (
        <mesh key={idx} position={[0, config.topSurfaceY + 0.004, z]} raycast={NO_RAYCAST}>
          <boxGeometry args={[railStripeLen, 0.008, 0.042]} />
          <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
      ))}

      {/* Single InstancedMesh for all 400 interactive tie-point holes */}
      <instancedMesh
        ref={holesMeshRef}
        args={[null, null, holes.length]}
        onPointerMove={(e) => {
          e.stopPropagation();
          const hole = holes[e.instanceId];
          if (!hole) return;
          if (hoveredHoleId !== hole.id) {
            setHoveredHoleId(hole.id);
            onHoverHole?.(hole);
          }
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredHoleId(null);
          onHoverHole?.(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          const hole = holes[e.instanceId];
          if (hole) onSelectHole?.(hole);
        }}
      >
        <boxGeometry args={[0.135, 0.026, 0.135]} />
        <meshStandardMaterial color="#111827" roughness={0.92} />
      </instancedMesh>

      {/* Hover highlight ring */}
      {hoveredHole && hoveredHole.id !== selectedHoleId && (
        <mesh
          position={[hoveredHole.position[0], hoveredHole.position[1] + 0.03, hoveredHole.position[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={NO_RAYCAST}
        >
          <ringGeometry args={[0.075, 0.115, 16]} />
          <meshBasicMaterial color="#f59e0b" side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Selected highlight ring */}
      {selectedHole && (
        <mesh
          position={[selectedHole.position[0], selectedHole.position[1] + 0.034, selectedHole.position[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={NO_RAYCAST}
        >
          <ringGeometry args={[0.08, 0.125, 18]} />
          <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
