import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

/**
 * Shared 360-degree camera rig used across every 3D Digital Twin room.
 * - Full horizontal (azimuth) rotation with no limits
 * - Vertical clamp keeping the camera above the floor
 * - Sensible zoom limits
 * - Rotate left/right step, Reset view, and Auto-rotate (off by default, stops on interaction)
 */
export function SharedOrbitRig({
  controlsRef,
  defaultPosition = [6, 9, 12],
  defaultTarget = [0, 0.2, 0],
  minDistance = 3,
  maxDistance = 28,
  autoRotate = false,
  rotateSignal = null, // { id: number, action: 'left' | 'right' | 'reset' }
  onUserInteract,
}) {
  const { camera } = useThree();
  const targetPos = useRef(null);
  const targetLook = useRef(null);
  const lastSignalId = useRef(null);

  useEffect(() => {
    if (!rotateSignal || rotateSignal.id === lastSignalId.current) return;
    lastSignalId.current = rotateSignal.id;

    const controls = controlsRef?.current;
    const center = controls ? controls.target.clone() : new THREE.Vector3(...defaultTarget);

    if (rotateSignal.action === 'reset') {
      targetPos.current = new THREE.Vector3(...defaultPosition);
      targetLook.current = new THREE.Vector3(...defaultTarget);
      return;
    }

    const offset = camera.position.clone().sub(center);
    const angle = rotateSignal.action === 'left' ? -Math.PI / 4 : Math.PI / 4; // 45 deg step
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    targetPos.current = center.clone().add(offset);
    targetLook.current = center;
  }, [rotateSignal, camera, controlsRef, defaultPosition, defaultTarget]);

  useFrame((_, delta) => {
    if (!targetPos.current || !targetLook.current) return;
    const step = Math.min(1, delta * 7);
    camera.position.lerp(targetPos.current, step);
    if (controlsRef?.current) {
      controlsRef.current.target.lerp(targetLook.current, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(targetPos.current) < 0.04) {
      targetPos.current = null;
      targetLook.current = null;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minAzimuthAngle={-Infinity}
      maxAzimuthAngle={Infinity}
      minPolarAngle={0.08}
      maxPolarAngle={Math.PI / 2 - 0.08}
      minDistance={minDistance}
      maxDistance={maxDistance}
      autoRotate={autoRotate}
      autoRotateSpeed={1.4}
      onStart={() => {
        targetPos.current = null;
        targetLook.current = null;
        if (onUserInteract) onUserInteract();
      }}
    />
  );
}

/**
 * Wall segment that smoothly fades when positioned between the camera and the room center,
 * so walls never block the view during a 360-degree orbit.
 */
export function AutoFadeWall({
  position,
  args,
  normal, // outward-facing unit vector from room center toward this wall, e.g. [0, 0, -1]
  color = '#e2e8f0',
  roughness = 0.85,
  map = null,
  normalMap = null,
  roughnessMap = null,
  trim = null, // optional cap trim { args, color, offsetY }
  children,
}) {
  const { camera } = useThree();
  const matRef = useRef();
  const trimMatRef = useRef();
  const groupRef = useRef();
  const nVec = useRef(new THREE.Vector3(...normal).normalize());
  const camVec = useRef(new THREE.Vector3());

  useFrame((_, delta) => {
    if (!matRef.current) return;
    // Camera is on the same side of the room as this wall when dot(camDir, outwardNormal) > 0.25
    camVec.current.copy(camera.position).normalize();
    const facingCameraSide = camVec.current.dot(nVec.current) > 0.22;
    const goal = facingCameraSide ? 0.08 : 1.0;
    const next = THREE.MathUtils.lerp(matRef.current.opacity, goal, Math.min(1, delta * 10));
    matRef.current.opacity = next;
    matRef.current.depthWrite = next > 0.5;
    if (groupRef.current) {
      groupRef.current.visible = next > 0.04;
    }
    if (trimMatRef.current) {
      trimMatRef.current.opacity = next;
      trimMatRef.current.depthWrite = next > 0.5;
    }
  });

  return (
    <group ref={groupRef} position={position}>
      <mesh receiveShadow>
        <boxGeometry args={args} />
        <meshStandardMaterial
          ref={matRef}
          color={color}
          map={map || undefined}
          normalMap={normalMap || undefined}
          roughnessMap={roughnessMap || undefined}
          roughness={roughness}
          transparent
          opacity={1}
        />
      </mesh>
      {trim && (
        <mesh position={[0, trim.offsetY, 0]}>
          <boxGeometry args={trim.args} />
          <meshStandardMaterial
            ref={trimMatRef}
            color={trim.color}
            roughness={0.6}
            transparent
            opacity={1}
          />
        </mesh>
      )}
      {children}
    </group>
  );
}

/**
 * Shared toolbar buttons for 360-degree camera control.
 */
export function CameraControlsBar({
  autoRotate,
  onRotateLeft,
  onRotateRight,
  onToggleAutoRotate,
  onReset,
}) {
  return (
    <div className="dt3d-preset-group" role="group" aria-label="360 camera controls">
      <button type="button" className="dt3d-preset-btn" onClick={onRotateLeft} title="Rotate left 45°">
        ↺ Rotate left
      </button>
      <button type="button" className="dt3d-preset-btn" onClick={onRotateRight} title="Rotate right 45°">
        ↻ Rotate right
      </button>
      <button
        type="button"
        className={`dt3d-preset-btn${autoRotate ? ' active' : ''}`}
        onClick={onToggleAutoRotate}
        title="Toggle auto-rotate (stops when you interact)"
      >
        {autoRotate ? 'Auto-rotate: On' : 'Auto-rotate'}
      </button>
      <button type="button" className="dt3d-preset-btn" onClick={onReset} title="Reset camera view">
        Reset view
      </button>
    </div>
  );
}
