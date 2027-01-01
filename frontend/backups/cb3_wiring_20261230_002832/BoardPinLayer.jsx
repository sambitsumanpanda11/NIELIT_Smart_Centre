import { useEffect, useState } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';

const CATEGORY_COLORS = {
  Digital: '#38bdf8',
  Analog: '#a855f7',
  Power: '#ef4444',
  UART: '#f59e0b',
  I2C: '#22c55e',
  SPI: '#14b8a6',
};

const STATE_COLORS = {
  hover: '#f59e0b',
  selected: '#38bdf8',
  correct: '#22c55e',
  incorrect: '#ef4444',
};

/**
 * Reusable, board-agnostic 3D interactive pin hit/highlight layer.
 * Expects each pin to provide: { id, pin, name, position: [x, y, z], categories: [] }.
 * Hit boxes are strictly smaller than standard 2.54 mm (0.254 unit) pitch so neighbors never overlap.
 */
export default function BoardPinLayer({
  pins = [],
  selectedPinId = null,
  correctPinIds = [],
  incorrectPinId = null,
  onSelectPin,
  showTooltips = true,
  hitSize = [0.19, 0.14, 0.21],
}) {
  const [hoveredPinId, setHoveredPinId] = useState(null);

  useEffect(() => {
    if (!hoveredPinId) return undefined;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hoveredPinId]);

  return (
    <group name="board-pin-layer">
      {pins.map((p) => {
        const isHovered = hoveredPinId === p.id;
        const isSelected = selectedPinId === p.id;
        const isCorrect = correctPinIds.includes(p.id);
        const isIncorrect = incorrectPinId === p.id;

        const primaryCat = p.categories?.[0] || 'Digital';
        const baseColor = CATEGORY_COLORS[primaryCat] || '#38bdf8';

        let ringColor = baseColor;
        let showRing = false;
        let ringOpacity = 0.85;
        let markerColor = null;

        if (isCorrect) {
          ringColor = STATE_COLORS.correct;
          markerColor = STATE_COLORS.correct;
          showRing = true;
          ringOpacity = 1;
        } else if (isIncorrect) {
          ringColor = STATE_COLORS.incorrect;
          markerColor = STATE_COLORS.incorrect;
          showRing = true;
          ringOpacity = 1;
        } else if (isSelected) {
          ringColor = STATE_COLORS.selected;
          markerColor = STATE_COLORS.selected;
          showRing = true;
          ringOpacity = 1;
        } else if (isHovered) {
          ringColor = STATE_COLORS.hover;
          markerColor = STATE_COLORS.hover;
          showRing = true;
          ringOpacity = 0.9;
        }

        const [px, py, pz] = p.position;

        return (
          <group key={p.id} position={[px, py, pz]}>
            {/* Non-overlapping hit target strictly inside 0.254 pitch */}
            <mesh
              position={[0, 0.04, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPin?.(p.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredPinId(p.id);
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                setHoveredPinId((prev) => (prev === p.id ? null : prev));
              }}
            >
              <boxGeometry args={hitSize} />
              <meshBasicMaterial
                transparent
                opacity={markerColor ? 0.42 : 0.01}
                color={markerColor || '#ffffff'}
                depthWrite={false}
              />
            </mesh>

            {/* Distinct visual ring/indicator above socket */}
            {showRing && (
              <group position={[0, 0.125, 0]}>
                <mesh rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.075, 0.12, 18]} />
                  <meshBasicMaterial
                    color={ringColor}
                    transparent
                    opacity={ringOpacity}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                {(isSelected || isCorrect || isIncorrect) && (
                  <mesh position={[0, 0.11, 0]}>
                    <sphereGeometry args={[0.045, 12, 12]} />
                    <meshBasicMaterial color={ringColor} />
                  </mesh>
                )}
              </group>
            )}

            {/* Hover tooltip (non-blocking, single active pin at a time) */}
            {showTooltips && isHovered && (
              <Html position={[0, 0.42, 0]} center style={{ pointerEvents: 'none' }}>
                <div className="rlab-pin-tooltip">
                  <span className="rlab-pin-tooltip-name">{p.pin}</span>
                  <span className="rlab-pin-tooltip-sub">
                    {p.categories?.join(' · ') || 'Pin'}
                  </span>
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
