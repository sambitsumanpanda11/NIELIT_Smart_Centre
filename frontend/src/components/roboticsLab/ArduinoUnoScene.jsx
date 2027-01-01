import { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ArduinoUnoAssembly } from './ArduinoUnoComponents';
import { UNO_CAMERA_PRESETS } from './ArduinoUnoData';
import WorkbenchEnvironment from './environment/WorkbenchEnvironment';

/** Smoothly lerps camera position & OrbitControls target for presets OR component focus */
function CameraRig({ presetKey, presetTrigger, focusTarget, focusTrigger }) {
  const { camera } = useThree();
  const controlsRef = useRef(null);
  const desiredPos = useRef(new THREE.Vector3(...UNO_CAMERA_PRESETS.iso.position));
  const desiredTarget = useRef(new THREE.Vector3(...UNO_CAMERA_PRESETS.iso.target));
  const isAnimating = useRef(false);
  const lastPresetTrigger = useRef(presetTrigger);
  const lastFocusTrigger = useRef(focusTrigger);

  // Camera presets always override and cancel any active component focus animation
  useEffect(() => {
    if (presetTrigger === lastPresetTrigger.current && presetTrigger !== 0) return;
    lastPresetTrigger.current = presetTrigger;
    const preset = UNO_CAMERA_PRESETS[presetKey] || UNO_CAMERA_PRESETS.iso;
    desiredPos.current.set(...preset.position);
    desiredTarget.current.set(...preset.target);
    isAnimating.current = true;
  }, [presetKey, presetTrigger]);

  // Focus smoothly onto the selected component from either 3D click or inspector
  useEffect(() => {
    if (!focusTarget || focusTrigger === 0 || focusTrigger === lastFocusTrigger.current) return;
    lastFocusTrigger.current = focusTrigger;
    const [fx, fy, fz] = focusTarget;
    desiredTarget.current.set(fx, fy * 0.5, fz);
    // Offset upward and toward front-right so the part is framed cleanly
    desiredPos.current.set(fx + 1.8, Math.max(fy + 2.4, 2.3), fz + 2.4);
    isAnimating.current = true;
  }, [focusTarget, focusTrigger]);

  useFrame((_, delta) => {
    if (!isAnimating.current || !controlsRef.current) return;
    const t = Math.min(1, delta * 6.5);
    camera.position.lerp(desiredPos.current, t);
    controlsRef.current.target.lerp(desiredTarget.current, t);
    controlsRef.current.update();
    if (
      camera.position.distanceTo(desiredPos.current) < 0.03 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.03
    ) {
      isAnimating.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={2.2}
      maxDistance={15}
      onStart={() => {
        isAnimating.current = false;
      }}
    />
  );
}

export default function ArduinoUnoScene({
  selectedComponentId,
  onSelectComponent,
  selectedPinId = null,
  onSelectPin,
  correctPinIds = [],
  incorrectPinId = null,
  showLabels,
  showPinTooltips = true,
  environmentMode = 'showcase',
  presetKey,
  presetTrigger,
  focusTarget,
  focusTrigger,
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: UNO_CAMERA_PRESETS.iso.position, fov: 38, near: 0.1, far: 100 }}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
      }}
      onPointerMissed={() => onSelectComponent(null)}
    >
      <color attach="background" args={['#0d1526']} />
      <hemisphereLight args={['#e2e8f0', '#1e293b', 0.8]} />
      <directionalLight
        position={[6, 9, 5]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
      />
      <directionalLight position={[-6, 4, -5]} intensity={0.65} color="#93c5fd" />

      <Suspense fallback={null}>
        <Environment files="/textures/small_empty_room_1_1k.hdr" environmentIntensity={0.55} />
        <ArduinoUnoAssembly
          selectedId={selectedComponentId}
          onSelect={onSelectComponent}
          selectedPinId={selectedPinId}
          onSelectPin={onSelectPin}
          correctPinIds={correctPinIds}
          incorrectPinId={incorrectPinId}
          showLabels={showLabels}
          showPinTooltips={showPinTooltips}
        />
        <WorkbenchEnvironment mode={environmentMode} />
        {environmentMode === 'clean' && (
          <ContactShadows position={[0, -0.35, 0]} opacity={0.45} scale={14} blur={2.4} far={4} color="#020617" />
        )}
      </Suspense>

      <CameraRig
        presetKey={presetKey}
        presetTrigger={presetTrigger}
        focusTarget={focusTarget}
        focusTrigger={focusTrigger}
      />
    </Canvas>
  );
}
