import { Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ArduinoUnoAssembly } from '../ArduinoUnoComponents';
import { UNO_PINS } from '../ArduinoUnoData';
import { BREADBOARD_400 } from './breadboardModel';
import VirtualBreadboard3D from './VirtualBreadboard3D';
import ComponentMeshes3D from './ComponentMeshes3D';
import WireLayer3D from './WireLayer3D';
import { BREADBOARD_WORLD_POS, UNO_WORLD_POS } from './wireEngine';

/**
 * CB-3 Side-by-Side Arduino Uno Rev3 + 400-pt Breadboard + Components + Jumper Wires Scene.
 * - Reuses ArduinoUnoAssembly & VirtualBreadboard3D directly (zero model duplication).
 * - Clear 1.42-unit (14.2 mm) gap between Arduino Uno and Breadboard with zero overlap.
 */
export default function CircuitBuilderScene({
  breadboard = BREADBOARD_400,
  placementState,
  wireState,
  placementPreview = null,
  wirePreview = null,
  selectedUnoPinId = null,
  selectedHoleId = null,
  onSelectUnoPin,
  onSelectHole,
  onHoverHole,
  onSelectComponentInstance,
  onSelectWire,
  onBackgroundClick,
  showUnoLabels = false,
}) {
  const wireContext = useMemo(
    () => ({
      unoPins: UNO_PINS,
      unoOffset: UNO_WORLD_POS,
      breadboard,
      breadboardOffset: BREADBOARD_WORLD_POS,
      placementState,
    }),
    [breadboard, placementState],
  );

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, 10.5, 13.5], fov: 40, near: 0.1, far: 120 }}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.04,
      }}
      onPointerMissed={() => onBackgroundClick?.()}
    >
      <color attach="background" args={['#0d1526']} />
      <hemisphereLight args={['#e2e8f0', '#1e293b', 0.85]} />
      <directionalLight
        position={[8, 12, 7]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      <directionalLight position={[-8, 6, -6]} intensity={0.6} color="#93c5fd" />

      <Suspense fallback={null}>
        <Environment files="/textures/small_empty_room_1_1k.hdr" environmentIntensity={0.5} />

        {/* Arduino Uno Rev3 (left side) */}
        <group position={UNO_WORLD_POS}>
          <ArduinoUnoAssembly
            selectedId={null}
            onSelect={() => {}}
            selectedPinId={selectedUnoPinId}
            onSelectPin={onSelectUnoPin}
            showLabels={showUnoLabels}
            showPinTooltips
          />
        </group>

        {/* Virtual 400-pt Breadboard + Placed Components (right side) */}
        <group position={BREADBOARD_WORLD_POS}>
          <VirtualBreadboard3D
            model={breadboard}
            selectedHoleId={selectedHoleId}
            onSelectHole={onSelectHole}
            onHoverHole={onHoverHole}
          />
          {placementState && (
            <ComponentMeshes3D
              breadboard={breadboard}
              instances={placementState.instances}
              selectedInstanceId={placementState.selectedInstanceId}
              onSelectInstance={onSelectComponentInstance}
              preview={placementPreview}
            />
          )}
        </group>

        {/* Jumper Wire Layer */}
        {wireState && (
          <WireLayer3D
            wires={wireState.wires}
            selectedWireId={wireState.selectedWireId}
            onSelectWire={onSelectWire}
            previewWire={wirePreview}
            context={wireContext}
          />
        )}

        <ContactShadows position={[0, -0.46, 0]} opacity={0.45} scale={24} blur={2.4} far={5} color="#020617" />
      </Suspense>

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={3.2}
        maxDistance={26}
      />
    </Canvas>
  );
}
