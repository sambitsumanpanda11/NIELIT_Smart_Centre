import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { DESK_DIMENSIONS, STATUS_META } from './roomLayoutAdapter';
import { AutoFadeWall, CameraControlsBar, SharedOrbitRig } from './SharedOrbitRig';
import RealisticRoomScene from './RealisticRoomScene';
import './RoomDigitalTwin3D.css';

const DEG2RAD = Math.PI / 180;

function hasWebGLSupport() {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

class TwinErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || '3D view failed to render.' };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.state.message);
    }
    return this.props.children;
  }
}

function makeFloorTileTexture(width, depth) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f4f5f7';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#dde3ea';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);

  // Subtle inner ceramic highlight
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(8, 8, 240, 240);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, Math.round(width / 1.2)), Math.max(1, Math.round(depth / 1.2)));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLabelTexture(text, bg = '#ffffff', fg = '#0f172a', border = '#1e3a8a', fontSize = 56, w = 128, h = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  if (w === h) {
    // Circular seat badge
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = border;
    ctx.stroke();
  } else {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    }
  }

  ctx.fillStyle = fg;
  ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(text), w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function PottedPlant({ position }) {
  return (
    <group position={position}>
      {/* Pot */}
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.2, 0.14, 0.44, 14]} />
        <meshStandardMaterial color="#b45309" roughness={0.8} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.18, 0.18, 0.04, 12]} />
        <meshStandardMaterial color="#451a03" roughness={1} />
      </mesh>
      {/* Foliage clusters */}
      <mesh position={[0, 0.62, 0]} castShadow>
        <dodecahedronGeometry args={[0.26, 1]} />
        <meshStandardMaterial color="#15803d" roughness={0.75} />
      </mesh>
      <mesh position={[0.14, 0.56, 0.1]} castShadow>
        <dodecahedronGeometry args={[0.18, 1]} />
        <meshStandardMaterial color="#16a34a" roughness={0.75} />
      </mesh>
      <mesh position={[-0.12, 0.58, -0.08]} castShadow>
        <dodecahedronGeometry args={[0.17, 1]} />
        <meshStandardMaterial color="#14532d" roughness={0.75} />
      </mesh>
    </group>
  );
}

function RoomShell({ layout }) {
  const { width, depth } = layout.size;
  const wallH = 1.15; // Low walls so nothing hides seats
  const wallT = 0.18;
  const trimH = 0.08;

  const floorTex = useMemo(() => makeFloorTileTexture(width, depth), [width, depth]);
  const boardTex = useMemo(
    () => makeLabelTexture('WHITEBOARD', '#f8fafc', '#64748b', '#94a3b8', 28, 512, 160),
    []
  );

  useEffect(() => {
    return () => {
      floorTex.dispose();
      boardTex.dispose();
    };
  }, [floorTex, boardTex]);

  return (
    <group>
      {/* Tiled floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial map={floorTex} roughness={0.85} metalness={0.02} />
      </mesh>

      {/* Subtle floor slab underside */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <boxGeometry args={[width + wallT * 2, 0.2, depth + wallT * 2]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.9} />
      </mesh>

      {/* Back wall (-Z) — auto-fades when facing camera */}
      <AutoFadeWall
        position={[0, wallH / 2, -depth / 2 - wallT / 2]}
        args={[width + wallT * 2, wallH, wallT]}
        normal={[0, 0, -1]}
        trim={{ args: [width + wallT * 2, trimH, wallT + 0.04], color: '#1e3a5f', offsetY: wallH / 2 + trimH / 2 }}
      />

      {/* Front wall (+Z) — auto-fades when facing camera */}
      <AutoFadeWall
        position={[0, 0.35 / 2, depth / 2 + wallT / 2]}
        args={[width + wallT * 2, 0.35, wallT]}
        normal={[0, 0, 1]}
        trim={{ args: [width + wallT * 2, trimH, wallT + 0.04], color: '#1e3a5f', offsetY: 0.35 / 2 + trimH / 2 }}
      />

      {/* Left wall (-X) — auto-fades when facing camera */}
      <AutoFadeWall
        position={[-width / 2 - wallT / 2, wallH / 2, 0]}
        args={[wallT, wallH, depth]}
        normal={[-1, 0, 0]}
        trim={{ args: [wallT + 0.04, trimH, depth], color: '#1e3a5f', offsetY: wallH / 2 + trimH / 2 }}
      />

      {/* Right wall (+X) — auto-fades when facing camera */}
      <AutoFadeWall
        position={[width / 2 + wallT / 2, wallH / 2, 0]}
        args={[wallT, wallH, depth]}
        normal={[1, 0, 0]}
        trim={{ args: [wallT + 0.04, trimH, depth], color: '#1e3a5f', offsetY: wallH / 2 + trimH / 2 }}
      />

      {/* Whiteboard on right wall */}
      {layout.hasWhiteboard && (
        <group position={[width / 2 - 0.03, 0.72, 0.35]}>
          <mesh rotation={[0, -Math.PI / 2, 0]} castShadow>
            <boxGeometry args={[3.4, 0.72, 0.05]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.5} />
          </mesh>
          <mesh position={[-0.03, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
            <planeGeometry args={[3.25, 0.58]} />
            <meshStandardMaterial map={boardTex} roughness={0.35} />
          </mesh>
        </group>
      )}

      {/* Door in top-right corner */}
      <group position={[width / 2 - 0.65, 0, -depth / 2 + 0.03]}>
        <mesh position={[0, 0.55, 0]} castShadow>
          <boxGeometry args={[0.92, 1.1, 0.08]} />
          <meshStandardMaterial color="#92400e" roughness={0.7} />
        </mesh>
        <mesh position={[0.32, 0.55, 0.06]}>
          <sphereGeometry args={[0.035, 10, 10]} />
          <meshStandardMaterial color="#f59e0b" metalness={0.6} roughness={0.3} />
        </mesh>
      </group>

      {/* Corner plants matching layout-3d.png */}
      <PottedPlant position={[-width / 2 + 0.52, 0, -depth / 2 + 0.52]} />
      <PottedPlant position={[-width / 2 + 0.52, 0, depth / 2 - 0.52]} />
      <PottedPlant position={[width / 2 - 0.52, 0, -depth / 2 + 1.35]} />
    </group>
  );
}

function InstructorDesk({ instructor }) {
  const labelTex = useMemo(
    () => makeLabelTexture('INSTRUCTOR', '#d6ad78', '#1e293b', null, 44, 512, 160),
    []
  );

  useEffect(() => () => labelTex.dispose(), [labelTex]);

  if (!instructor) return null;
  const rotY = instructor.rotation * DEG2RAD;
  const hasMasterPc = Boolean(instructor.asset);
  const meta = STATUS_META[instructor.status] || STATUS_META.vacant;

  return (
    <group position={[instructor.x, 0, instructor.z]} rotation={[0, rotY, 0]}>
      {/* Desktop */}
      <mesh position={[0, 0.73, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.1, 0.05, 0.85]} />
        <meshStandardMaterial color="#d6ad78" roughness={0.65} />
      </mesh>
      {/* Top label */}
      <mesh position={[0, 0.758, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.65, 0.5]} />
        <meshBasicMaterial map={labelTex} transparent />
      </mesh>
      {/* Metal legs */}
      {[
        [-0.95, 0.36, -0.35],
        [0.95, 0.36, -0.35],
        [-0.95, 0.36, 0.35],
        [0.95, 0.36, 0.35],
      ].map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={[0.06, 0.72, 0.06]} />
          <meshStandardMaterial color="#1f2937" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
      {/* Blue office chair */}
      <group position={[0, 0, 0.68]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[0.48, 0.07, 0.46]} />
          <meshStandardMaterial color="#1e3a5f" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.72, 0.2]} castShadow>
          <boxGeometry args={[0.46, 0.48, 0.07]} />
          <meshStandardMaterial color="#254e7a" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.42, 10]} />
          <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[0.26, 0.26, 0.05, 5]} />
          <meshStandardMaterial color="#1f2937" metalness={0.5} roughness={0.5} />
        </mesh>
      </group>
      {/* Small desk plant */}
      <group position={[-0.78, 0.76, -0.18]} scale={0.35}>
        <PottedPlant position={[0, 0, 0]} />
      </group>
      {/* Master PC monitor if registered */}
      {hasMasterPc && (
        <group position={[0.48, 0.75, -0.12]}>
          <mesh position={[0, 0.19, 0]} castShadow>
            <boxGeometry args={[0.52, 0.32, 0.04]} />
            <meshStandardMaterial color="#111827" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.19, 0.022]}>
            <planeGeometry args={[0.46, 0.26]} />
            <meshStandardMaterial color="#2563eb" emissive="#2563eb" emissiveIntensity={0.45} />
          </mesh>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.14, 0.06, 0.12]} />
            <meshStandardMaterial color="#374151" />
          </mesh>
          {/* Status dot on floor */}
          <mesh position={[0, -0.74, 0.12]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.22, 0.3, 24]} />
            <meshBasicMaterial color={meta.color} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * Instanced student workstations — renders 30, 32, or 60 seats in just a few
 * draw calls and updates live colors without reloading the scene.
 */
function InstancedSeats({
  seats,
  statusBySeatId,
  selectedSeatId,
  hoveredSeatId,
  matchingSeatIds,
  onSelectSeat,
  onHoverSeat,
}) {
  const deskRef = useRef();
  const legRef = useRef();
  const chairSeatRef = useRef();
  const chairBackRef = useRef();
  const chairStemRef = useRef();
  const markerRef = useRef();
  const monitorFrameRef = useRef();
  const monitorScreenRef = useRef();
  const keyboardRef = useRef();
  const mouseRef = useRef();
  const cpuRef = useRef();

  const pcIndices = useMemo(
    () => seats.map((s, idx) => (s.hasPc ? idx : -1)).filter((i) => i >= 0),
    [seats]
  );

  // Badge textures for seat numbers (disposed cleanly on seat count change)
  const badgeTextures = useMemo(() => {
    return seats.map((s) => {
      const st = statusBySeatId[s.id]?.status || 'vacant';
      const meta = STATUS_META[st] || STATUS_META.vacant;
      return makeLabelTexture(s.number, '#ffffff', '#0f172a', meta.color, 58, 128, 128);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seats.map((s) => `${s.id}:${statusBySeatId[s.id]?.status || 'vacant'}`).join('|')]);

  useEffect(() => {
    return () => badgeTextures.forEach((t) => t.dispose());
  }, [badgeTextures]);

  // Set static transforms whenever seat layout changes
  useEffect(() => {
    if (!seats.length) return;
    const dummy = new THREE.Object3D();
    const child = new THREE.Object3D();
    const mat = new THREE.Matrix4();

    const applyLocal = (ref, index, x, y, z, rx, ry, rz, sx = 1, sy = 1, sz = 1) => {
      if (!ref.current) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      child.position.set(x, y, z);
      child.rotation.set(rx, rz, 0); // unused
      const localObj = new THREE.Object3D();
      localObj.position.set(x, y, z);
      localObj.rotation.set(0, 0, 0);
      localObj.scale.set(sx, sy, sz);
      localObj.updateMatrix();
      mat.multiplyMatrices(dummy.matrix, localObj.matrix);
      ref.current.setMatrixAt(index, mat);
    };

    const legOffsets = [
      [-0.53, 0.36, -0.23],
      [0.53, 0.36, -0.23],
      [-0.53, 0.36, 0.23],
      [0.53, 0.36, 0.23],
    ];

    const seatMat = new THREE.Matrix4();
    const localObj = new THREE.Object3D();

    const setPart = (meshRef, i, seat, lx, ly, lz, rotX = 0) => {
      if (!meshRef.current) return;
      dummy.position.set(seat.x, 0, seat.z);
      dummy.rotation.set(0, seat.rotation * DEG2RAD, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      localObj.position.set(lx, ly, lz);
      localObj.rotation.set(rotX, 0, 0);
      localObj.scale.set(1, 1, 1);
      localObj.updateMatrix();

      seatMat.multiplyMatrices(dummy.matrix, localObj.matrix);
      meshRef.current.setMatrixAt(i, seatMat);
    };

    seats.forEach((seat, idx) => {
      setPart(deskRef, idx, seat, 0, DESK_DIMENSIONS.height - 0.02, 0);
      legOffsets.forEach(([lx, ly, lz], lIdx) => {
        setPart(legRef, idx * 4 + lIdx, seat, lx, ly, lz);
      });
      setPart(chairSeatRef, idx, seat, 0, DESK_DIMENSIONS.seatHeight, 0.56);
      setPart(chairBackRef, idx, seat, 0, 0.72, 0.75);
      setPart(chairStemRef, idx, seat, 0, 0.22, 0.56);
      setPart(markerRef, idx, seat, 0, 0.012, 0.56);
    });

    [deskRef, legRef, chairSeatRef, chairBackRef, chairStemRef, markerRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });

    pcIndices.forEach((seatIdx, pIdx) => {
      const seat = seats[seatIdx];
      setPart(monitorFrameRef, pIdx, seat, 0, DESK_DIMENSIONS.height + 0.2, -0.15);
      setPart(monitorScreenRef, pIdx, seat, 0, DESK_DIMENSIONS.height + 0.2, -0.128);
      setPart(keyboardRef, pIdx, seat, -0.05, DESK_DIMENSIONS.height + 0.012, 0.12);
      setPart(mouseRef, pIdx, seat, 0.3, DESK_DIMENSIONS.height + 0.014, 0.12);
      setPart(cpuRef, pIdx, seat, 0.44, 0.24, -0.05);
    });

    [monitorFrameRef, monitorScreenRef, keyboardRef, mouseRef, cpuRef].forEach((r) => {
      if (r.current) {
        r.current.instanceMatrix.needsUpdate = true;
        r.current.computeBoundingSphere();
      }
    });
    // Suppress unused helper warning
    void applyLocal;
  }, [seats, pcIndices]);

  // Update dynamic status / hover / selection / search highlight colors without remounting
  useEffect(() => {
    const color = new THREE.Color();
    const hasSearchFilter = matchingSeatIds !== null;

    seats.forEach((seat, idx) => {
      const st = statusBySeatId[seat.id]?.status || 'vacant';
      const meta = STATUS_META[st] || STATUS_META.vacant;
      const isSelected = selectedSeatId === seat.id;
      const isHovered = hoveredSeatId === seat.id;
      const isDimmed = hasSearchFilter && !matchingSeatIds.has(seat.id);

      if (markerRef.current) {
        color.set(isSelected ? '#1d4ed8' : isHovered ? '#0284c7' : meta.color);
        if (isDimmed) color.lerp(new THREE.Color('#cbd5e1'), 0.72);
        markerRef.current.setColorAt(idx, color);
      }

      if (deskRef.current) {
        color.set(isSelected ? '#93c5fd' : isHovered ? '#fde68a' : '#d6ad78');
        if (isDimmed) color.lerp(new THREE.Color('#e2e8f0'), 0.6);
        deskRef.current.setColorAt(idx, color);
      }
    });

    pcIndices.forEach((seatIdx, pIdx) => {
      const seat = seats[seatIdx];
      const st = statusBySeatId[seat.id]?.status || 'vacant';
      const meta = STATUS_META[st] || STATUS_META.vacant;
      const isDimmed = hasSearchFilter && !matchingSeatIds.has(seat.id);
      if (monitorScreenRef.current) {
        color.set(meta.emissive);
        if (isDimmed) color.lerp(new THREE.Color('#cbd5e1'), 0.75);
        monitorScreenRef.current.setColorAt(pIdx, color);
      }
    });

    [markerRef, deskRef, monitorScreenRef].forEach((r) => {
      if (r.current?.instanceColor) r.current.instanceColor.needsUpdate = true;
    });
  }, [seats, pcIndices, statusBySeatId, selectedSeatId, hoveredSeatId, matchingSeatIds]);

  const handlePointer = (idx, type, e) => {
    e.stopPropagation();
    const seat = seats[idx];
    if (!seat) return;
    if (type === 'click') onSelectSeat(seat.id);
    if (type === 'over') {
      document.body.style.cursor = 'pointer';
      onHoverSeat(seat.id);
    }
    if (type === 'out') {
      document.body.style.cursor = 'auto';
      onHoverSeat(null);
    }
  };

  if (!seats.length) return null;

  return (
    <group>
      {/* Desks */}
      <instancedMesh
        ref={deskRef}
        args={[null, null, seats.length]}
        castShadow
        receiveShadow
        onClick={(e) => handlePointer(e.instanceId, 'click', e)}
        onPointerOver={(e) => handlePointer(e.instanceId, 'over', e)}
        onPointerOut={(e) => handlePointer(e.instanceId, 'out', e)}
      >
        <boxGeometry args={[DESK_DIMENSIONS.width, 0.04, DESK_DIMENSIONS.depth]} />
        <meshStandardMaterial color="#ffffff" roughness={0.68} />
      </instancedMesh>

      {/* Dark metal legs */}
      <instancedMesh ref={legRef} args={[null, null, seats.length * 4]} castShadow>
        <boxGeometry args={[0.045, 0.72, 0.045]} />
        <meshStandardMaterial color="#1f2937" metalness={0.55} roughness={0.45} />
      </instancedMesh>

      {/* Blue office chairs */}
      <instancedMesh
        ref={chairSeatRef}
        args={[null, null, seats.length]}
        castShadow
        onClick={(e) => handlePointer(e.instanceId, 'click', e)}
        onPointerOver={(e) => handlePointer(e.instanceId, 'over', e)}
        onPointerOut={(e) => handlePointer(e.instanceId, 'out', e)}
      >
        <boxGeometry args={[0.44, 0.06, 0.42]} />
        <meshStandardMaterial color="#1e3a5f" roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={chairBackRef} args={[null, null, seats.length]} castShadow>
        <boxGeometry args={[0.42, 0.44, 0.06]} />
        <meshStandardMaterial color="#254e7a" roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={chairStemRef} args={[null, null, seats.length]}>
        <cylinderGeometry args={[0.03, 0.03, 0.42, 8]} />
        <meshStandardMaterial color="#1f2937" metalness={0.5} roughness={0.5} />
      </instancedMesh>

      {/* Floor status marker rings */}
      <instancedMesh
        ref={markerRef}
        args={[null, null, seats.length]}
        onClick={(e) => handlePointer(e.instanceId, 'click', e)}
      >
        <cylinderGeometry args={[0.38, 0.38, 0.012, 20]} />
        <meshStandardMaterial color="#ffffff" roughness={0.4} transparent opacity={0.75} />
      </instancedMesh>

      {/* PC peripherals (only when room has PCs) */}
      {pcIndices.length > 0 && (
        <>
          <instancedMesh
            ref={monitorFrameRef}
            args={[null, null, pcIndices.length]}
            castShadow
            onClick={(e) => handlePointer(pcIndices[e.instanceId], 'click', e)}
          >
            <boxGeometry args={[0.5, 0.3, 0.035]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} />
          </instancedMesh>
          <instancedMesh
            ref={monitorScreenRef}
            args={[null, null, pcIndices.length]}
            onClick={(e) => handlePointer(pcIndices[e.instanceId], 'click', e)}
          >
            <planeGeometry args={[0.45, 0.24]} />
            <meshStandardMaterial color="#ffffff" emissive="#475569" emissiveIntensity={0.35} roughness={0.25} />
          </instancedMesh>
          <instancedMesh ref={keyboardRef} args={[null, null, pcIndices.length]}>
            <boxGeometry args={[0.42, 0.018, 0.14]} />
            <meshStandardMaterial color="#1e293b" roughness={0.6} />
          </instancedMesh>
          <instancedMesh ref={mouseRef} args={[null, null, pcIndices.length]}>
            <boxGeometry args={[0.06, 0.025, 0.1]} />
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </instancedMesh>
          <instancedMesh ref={cpuRef} args={[null, null, pcIndices.length]} castShadow>
            <boxGeometry args={[0.18, 0.42, 0.4]} />
            <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.3} />
          </instancedMesh>
        </>
      )}

      {/* Flat numbered seat badges resting on each desk surface */}
      {seats.map((seat, idx) => (
        <mesh
          key={seat.id}
          position={[seat.x, DESK_DIMENSIONS.height + 0.008, seat.z + (seat.hasPc ? 0.12 : 0)]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(e) => handlePointer(idx, 'click', e)}
        >
          <planeGeometry args={[0.36, 0.36]} />
          <meshBasicMaterial map={badgeTextures[idx]} transparent />
        </mesh>
      ))}
    </group>
  );
}

function CameraController({ preset, layout, controlsRef }) {
  const { camera } = useThree();
  const targetPos = useRef(null);
  const targetLook = useRef(null);

  useEffect(() => {
    const { width, depth } = layout.size;
    const span = Math.max(width, depth);
    if (preset === 'top') {
      targetPos.current = new THREE.Vector3(0, span * 1.18, 0.01);
      targetLook.current = new THREE.Vector3(0, 0, 0);
    } else if (preset === 'instructor') {
      targetPos.current = new THREE.Vector3(width / 2 - 0.5, 2.9, 1.5);
      targetLook.current = new THREE.Vector3(-width / 4, 0.5, 0);
    } else {
      // isometric / reset
      targetPos.current = new THREE.Vector3(span * 0.42, span * 0.62, span * 0.85);
      targetLook.current = new THREE.Vector3(0, 0.2, 0);
    }
  }, [preset, layout.size, layout.roomId]);

  useFrame((_, delta) => {
    if (!targetPos.current || !targetLook.current) return;
    const step = Math.min(1, delta * 6);
    camera.position.lerp(targetPos.current, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(targetLook.current, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(targetPos.current) < 0.05) {
      targetPos.current = null;
      targetLook.current = null;
    }
  });

  return null;
}

function Fallback2DList({ layout, statusBySeatId, selectedSeatId, onSelectSeat, reason }) {
  return (
    <div style={{ width: '100%' }}>
      {reason && (
        <div
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 8,
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            color: '#92400e',
            fontSize: 12,
          }}
        >
          Showing 2D list fallback: {reason}
        </div>
      )}
      <div className="dt3d-fallback-grid">
        {layout.seats.map((seat) => {
          const info = statusBySeatId[seat.id] || {};
          const meta = STATUS_META[info.status || 'vacant'] || STATUS_META.vacant;
          const isSelected = selectedSeatId === seat.id;
          return (
            <button
              key={seat.id}
              type="button"
              className="dt3d-fallback-card"
              onClick={() => onSelectSeat(seat.id)}
              style={{
                borderColor: isSelected ? '#1d4ed8' : meta.color,
                background: meta.bg,
                color: meta.text,
              }}
            >
              <strong>Seat {seat.number} · {seat.asset}</strong>
              <span>{meta.label}</span>
              {info.studentName && <small>{info.studentName}</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function RoomDigitalTwin3D({
  layout,
  statusBySeatId,
  counts,
  occupancySummary = null,
  formatTimestamp,
  onClearSelection,
}) {
  const controlsRef = useRef();
  const [preset, setPreset] = useState('isometric');
  const [selectedSeatId, setSelectedSeatId] = useState(null);
  const [hoveredSeatId, setHoveredSeatId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [forceFallback, setForceFallback] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const triggerRotate = (action) => setRotateSignal({ id: Date.now() + Math.random(), action });

  const webglAvailable = useMemo(() => hasWebGLSupport(), []);

  useEffect(() => {
    setSelectedSeatId(null);
    setHoveredSeatId(null);
    setSearchQuery('');
    setPreset('isometric');
  }, [layout.roomId]);

  const matchingSeatIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const matched = new Set();
    for (const seat of layout.seats) {
      const info = statusBySeatId[seat.id] || {};
      const hay = [
        seat.id,
        seat.number,
        seat.asset,
        seat.equipmentName,
        info.studentId,
        info.studentName,
        info.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) matched.add(seat.id);
    }
    return matched;
  }, [searchQuery, layout.seats, statusBySeatId]);

  const activeSeat = useMemo(
    () => layout.seats.find((s) => s.id === (selectedSeatId || hoveredSeatId)) || null,
    [layout.seats, selectedSeatId, hoveredSeatId]
  );

  const activeStatus = activeSeat ? statusBySeatId[activeSeat.id] || {} : null;
  const activeMeta = STATUS_META[activeStatus?.status || 'vacant'] || STATUS_META.vacant;

  const occupancyUnavailable = Boolean(occupancySummary?.occupancyUnavailable);
  const reportedPresent = occupancySummary?.reportedPresent;
  const reportedCapacity = occupancySummary?.reportedCapacity ?? layout.seats.length;
  const isApproximate = Boolean(occupancySummary?.isApproximate);
  const occupiedLabel = occupancyUnavailable
    ? 'unavailable'
    : `${reportedPresent ?? counts.occupied} / ${reportedCapacity}`;

  if (layout.isEmptyRoom || layout.seats.length === 0) {
    return (
      <div className="dt3d-empty-state">
        <h4>No Student Seats Configured</h4>
        <div
          className="dt3d-status-chip"
          style={{
            background: occupancyUnavailable ? '#e2e8f0' : (reportedPresent > 0 ? '#fee2e2' : '#dcfce7'),
            color: occupancyUnavailable ? '#334155' : (reportedPresent > 0 ? '#991b1b' : '#166534'),
            borderColor: occupancyUnavailable ? '#cbd5e1' : (reportedPresent > 0 ? '#fca5a5' : '#86efac'),
          }}
        >
          {occupancyUnavailable
            ? 'Occupancy: unavailable'
            : `Occupied: ${occupiedLabel}${isApproximate ? ' (Approximate)' : ''}`}
        </div>
        <p>
          {layout.name} ({layout.roomCode}) currently has no PC workstations or student seating layout
          in the database. Assigned room equipment is listed below.
        </p>
      </div>
    );
  }

  return (
    <div className="dt3d-shell">
      <div className="dt3d-toolbar">
        <div className="dt3d-toolbar-left">
          <input
            type="search"
            className="dt3d-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search seat, asset, or student..."
            aria-label="Search seat, asset, or student"
          />
          {webglAvailable && (
            <button
              type="button"
              className="dt3d-preset-btn"
              onClick={() => setForceFallback((v) => !v)}
              style={{ border: '1px solid #cbd5e1', background: '#f8fafc' }}
            >
              {forceFallback ? 'Switch to 3D' : '2D List'}
            </button>
          )}
        </div>

        <div className="dt3d-toolbar-right">
          <div className="dt3d-legend">
            {occupancyUnavailable ? (
              <span className="dt3d-legend-item" style={{ color: '#64748b' }}>
                Occupancy: unavailable
              </span>
            ) : (
              <>
                <span className="dt3d-legend-item">
                  <i className="dt3d-legend-dot" style={{ background: STATUS_META.occupied.color }} />
                  Occupied: {occupiedLabel}
                </span>
                <span className="dt3d-legend-item">
                  <i className="dt3d-legend-dot" style={{ background: STATUS_META.vacant.color }} />
                  Vacant: {counts.vacant}
                </span>
                <span className="dt3d-legend-item">
                  <i className="dt3d-legend-dot" style={{ background: STATUS_META.offline.color }} />
                  Offline: {counts.offline}
                </span>
                {counts.fault > 0 && (
                  <span className="dt3d-legend-item">
                    <i className="dt3d-legend-dot" style={{ background: STATUS_META.fault.color }} />
                    Fault: {counts.fault}
                  </span>
                )}
                {isApproximate && (
                  <span
                    className="dt3d-status-chip"
                    style={{
                      background: '#fffbeb',
                      color: '#92400e',
                      borderColor: '#fcd34d',
                      fontSize: 10.5,
                    }}
                  >
                    Approximate
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="dt3d-stage-grid">
        {!webglAvailable || forceFallback ? (
          <Fallback2DList
            layout={layout}
            statusBySeatId={statusBySeatId}
            selectedSeatId={selectedSeatId}
            onSelectSeat={setSelectedSeatId}
            reason={!webglAvailable ? 'WebGL is unavailable on this device.' : ''}
          />
        ) : (
          <div className="dt3d-canvas-wrap">
            <TwinErrorBoundary
              fallback={(msg) => (
                <Fallback2DList
                  layout={layout}
                  statusBySeatId={statusBySeatId}
                  selectedSeatId={selectedSeatId}
                  onSelectSeat={setSelectedSeatId}
                  reason={msg}
                />
              )}
            >
              <RealisticRoomScene
                room={{
                  room_number: layout.roomCode,
                  room_name: layout.roomName,
                  room_type: layout.roomType,
                  capacity: layout.capacity || layout.seats?.length || 0,
                }}
                seatList={layout.seats}
                seatStatusMap={statusBySeatId}
                selectedSeatId={selectedSeatId}
                onSelectSeat={(seat) => setSelectedSeatId(seat.seatId)}
              />
            </TwinErrorBoundary>
          </div>
        )}

        <aside className="dt3d-side-panel">
          {activeSeat ? (
            <>
              <div className="dt3d-panel-eyebrow">
                {selectedSeatId ? 'Selected Seat' : 'Hovered Seat'}
              </div>
              <h3 className="dt3d-panel-title">
                Seat {activeSeat.number} ({activeSeat.id})
              </h3>
              <span
                className="dt3d-status-chip"
                style={{
                  background: activeMeta.bg,
                  color: activeMeta.text,
                  borderColor: activeMeta.border,
                }}
              >
                <i className="dt3d-legend-dot" style={{ background: activeMeta.color }} />
                {activeMeta.label}
              </span>

              <div className="dt3d-detail-list">
                <div className="dt3d-detail-row">
                  <span>Asset code</span>
                  <strong>{activeSeat.asset}</strong>
                </div>
                <div className="dt3d-detail-row">
                  <span>Equipment</span>
                  <strong>{activeSeat.equipmentName}</strong>
                </div>
                <div className="dt3d-detail-row">
                  <span>Occupant</span>
                  <strong>
                    {activeStatus?.status === 'occupied'
                      ? activeStatus?.isApproximateSeat
                        ? 'Present (approximate seat assignment)'
                        : `${activeStatus.studentName || 'Student'} (${activeStatus.studentId || '—'})`
                      : 'No student assigned'}
                  </strong>
                </div>
                <div className="dt3d-detail-row">
                  <span>Last update</span>
                  <strong>
                    {activeStatus?.status === 'occupied'
                      ? formatTimestamp(activeStatus.allocatedAt)
                      : activeStatus?.lastReleasedAt
                        ? `Released ${formatTimestamp(activeStatus.lastReleasedAt)}`
                        : '—'}
                  </strong>
                </div>
              </div>

              {activeSeat.noPcAssigned ? (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: '#fffbeb',
                    border: '1px solid #fcd34d',
                    color: '#92400e',
                    fontSize: 11.5,
                    fontWeight: 600,
                  }}
                >
                  No PC assigned to this seat.
                </div>
              ) : activeSeat.hasPc && (
                <>
                  <div className="dt3d-panel-eyebrow" style={{ marginTop: 10 }}>
                    Workstation Specs
                  </div>
                  {activeSeat.specCompliance && activeSeat.specCompliance !== 'no_target' && (
                    <span
                      className="dt3d-status-chip"
                      style={{
                        background:
                          activeSeat.specCompliance === 'compliant'
                            ? '#dcfce7'
                            : activeSeat.specCompliance === 'non_compliant'
                              ? '#fee2e2'
                              : '#fef3c7',
                        color:
                          activeSeat.specCompliance === 'compliant'
                            ? '#166534'
                            : activeSeat.specCompliance === 'non_compliant'
                              ? '#991b1b'
                              : '#92400e',
                        borderColor:
                          activeSeat.specCompliance === 'compliant'
                            ? '#86efac'
                            : activeSeat.specCompliance === 'non_compliant'
                              ? '#fca5a5'
                              : '#fcd34d',
                      }}
                    >
                      {activeSeat.specCompliance === 'compliant'
                        ? 'Meets Room Target'
                        : activeSeat.specCompliance === 'non_compliant'
                          ? 'Below Target'
                          : 'Unknown (Not Recorded)'}
                    </span>
                  )}
                  <div className="dt3d-detail-list">
                    <div className="dt3d-detail-row">
                      <span>CPU</span>
                      <strong>
                        {activeSeat.specs?.cpu_model || 'Not recorded'}
                        {activeSeat.specs?.cpu_cores != null ? ` · ${activeSeat.specs.cpu_cores} cores` : ''}
                        {activeSeat.specs?.cpu_boost_ghz != null ? ` · ${activeSeat.specs.cpu_boost_ghz} GHz` : ''}
                      </strong>
                    </div>
                    <div className="dt3d-detail-row">
                      <span>RAM</span>
                      <strong>
                        {activeSeat.specs?.ram_gb != null ? `${activeSeat.specs.ram_gb} GB` : 'Not recorded'}
                      </strong>
                    </div>
                    <div className="dt3d-detail-row">
                      <span>Storage</span>
                      <strong>
                        {activeSeat.specs?.storage_tb != null || activeSeat.specs?.storage_type
                          ? `${activeSeat.specs?.storage_tb != null ? `${activeSeat.specs.storage_tb} TB ` : ''}${activeSeat.specs?.storage_type || ''}`.trim()
                          : 'Not recorded'}
                      </strong>
                    </div>
                    <div className="dt3d-detail-row">
                      <span>Graphics</span>
                      <strong>{activeSeat.specs?.gpu_spec || 'Not recorded'}</strong>
                    </div>
                    <div className="dt3d-detail-row">
                      <span>OS</span>
                      <strong>{activeSeat.specs?.os_name || 'Not recorded'}</strong>
                    </div>
                  </div>
                  {Array.isArray(activeSeat.specWarnings) && activeSeat.specWarnings.length > 0 && (
                    <div
                      style={{
                        marginTop: 6,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: activeSeat.specCompliance === 'non_compliant' ? '#fff1f2' : '#fffbeb',
                        border: `1px solid ${activeSeat.specCompliance === 'non_compliant' ? '#fecdd3' : '#fcd34d'}`,
                        color: activeSeat.specCompliance === 'non_compliant' ? '#9f1239' : '#92400e',
                        fontSize: 11,
                        lineHeight: 1.45,
                      }}
                    >
                      {activeSeat.specWarnings.map((w, i) => (
                        <div key={i}>• {w}</div>
                      ))}
                    </div>
                  )}
                </>
              )}
              {Array.isArray(occupancySummary?.unassignedPcs) && occupancySummary.unassignedPcs.length > 0 && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: '#fff1f2',
                    border: '1px solid #fecdd3',
                    color: '#9f1239',
                    fontSize: 11,
                  }}
                >
                  <strong>Warning:</strong> {occupancySummary.unassignedPcs.length} PC(s) have no seat:{' '}
                  {occupancySummary.unassignedPcs.map((p) => p.assetCode).join(', ')}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="dt3d-panel-eyebrow">Room Seats</div>
              <h3 className="dt3d-panel-title">{layout.name}</h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Click any desk in the 3D room or select from the list below to inspect live status.
              </p>
              <div className="dt3d-mini-list">
                {layout.seats
                  .filter((seat) => !matchingSeatIds || matchingSeatIds.has(seat.id))
                  .slice(0, 16)
                  .map((seat) => {
                    const info = statusBySeatId[seat.id] || {};
                    const meta = STATUS_META[info.status || 'vacant'] || STATUS_META.vacant;
                    return (
                      <button
                        key={seat.id}
                        type="button"
                        className={`dt3d-mini-seat${selectedSeatId === seat.id ? ' selected' : ''}`}
                        onClick={() => setSelectedSeatId(seat.id)}
                      >
                        <span>
                          <strong>#{seat.number}</strong> · {seat.asset}
                        </span>
                        <span style={{ color: meta.text, fontWeight: 700, fontSize: 11 }}>
                          {meta.label}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
