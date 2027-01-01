import { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ArduinoUnoAssembly } from './ArduinoUnoComponents';
import { UNO_CAMERA_PRESETS } from './ArduinoUnoData';

/** Smoothly lerps camera position & OrbitControls target when a preset is triggered */
function CameraRig({ presetKey, presetTrigger }) {
  const { camera } = useThree();
  const controlsRef = useRef(null);
  const desiredPos = useRef(new THREE.Vector3(...UNO_CAMERA_PRESETS.iso.position));
  const desiredTarget = useRef(new THREE.Vector3(...UNO_CAMERA_PRESETS.iso.target));
  const isAnimating = useRef(false);

  useEffect(() => {
    const preset = UNO_CAMERA_PRESETS[presetKey] || UNO_CAMERA_PRESETS.iso;
    desiredPos.current.set(...preset.position);
    desiredTarget.current.set(...preset.target);
    isAnimating.current = true;
  }, [presetKey, presetTrigger]);

  useFrame((_, delta) => {
    if (!isAnimating.current || !controlsRef.current) return;
    const t = Math.min(1, delta * 7);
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
      minDistance={3.2}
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
  showLabels,
  presetKey,
  presetTrigger,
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
          showLabels={showLabels}
        />
        <ContactShadows position={[0, -0.35, 0]} opacity={0.45} scale={14} blur={2.4} far={4} color="#020617" />
      </Suspense>

      <CameraRig presetKey={presetKey} presetTrigger={presetTrigger} />
    </Canvas>
  );
}
