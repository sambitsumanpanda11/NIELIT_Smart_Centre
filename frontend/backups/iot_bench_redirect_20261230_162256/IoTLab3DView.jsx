import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { apiFetch } from '../../utils/apiClient';
import { SharedOrbitRig, AutoFadeWall, CameraControlsBar } from './SharedOrbitRig';
import IoTLabRealisticScene from './IoTLabRealisticScene';
import '../roboticsLab/RoboticsLabDashboard.css';

const ArduinoUnoExplorer = lazy(() => import('../roboticsLab/ArduinoUnoExplorer'));

const CAMERA_PRESETS = {
  overview: { label: 'Overview', pos: [7.5, 8.2, 11.5], target: [0, 0.3, 0] },
  benches: { label: 'Benches', pos: [-2.0, 4.6, 8.5], target: [-0.8, 0.6, 0.5] },
  soldering: { label: 'Soldering', pos: [6.8, 3.6, 4.2], target: [4.8, 0.8, -1.2] },
  top: { label: 'Top', pos: [0, 14.5, 0.1], target: [0, 0, 0] },
};

/**
 * Splits `capacity` across benches of `seatsPerBench`.
 * If capacity does not divide evenly, the last bench takes the remainder.
 */
export function buildBenchPlan(capacity, seatsPerBench = 5) {
  const cap = Math.max(0, Math.floor(Number(capacity) || 0));
  const spb = Math.max(1, Math.floor(Number(seatsPerBench) || 5));
  if (cap === 0) return [];
  const benches = [];
  let remaining = cap;
  let index = 1;
  while (remaining > 0) {
    const count = Math.min(spb, remaining);
    benches.push({
      id: `BENCH-${String(index).padStart(2, '0')}`,
      number: index,
      label: `Bench ${index}`,
      seatCount: count,
    });
    remaining -= count;
    index += 1;
  }
  return benches;
}

function PresetAnimator({ controlsRef, presetKey, trigger }) {
  const targetPos = useRef(null);
  const targetLook = useRef(null);
  const lastTrigger = useRef(0);

  useFrame(({ camera }, delta) => {
    if (trigger && trigger !== lastTrigger.current) {
      lastTrigger.current = trigger;
      const p = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.overview;
      targetPos.current = new THREE.Vector3(...p.pos);
      targetLook.current = new THREE.Vector3(...p.target);
    }
    if (!targetPos.current || !targetLook.current) return;
    const step = Math.min(1, delta * 7);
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

function TeamBenchMesh({
  bench,
  position,
  occupiedSlots,
  selected,
  onSelect,
}) {
  const benchLen = Math.max(1.8, bench.seatCount * 0.62 + 0.35);
  const benchDepth = 1.05;

  const seatOffsets = useMemo(() => {
    const list = [];
    const span = benchLen - 0.55;
    for (let i = 0; i < bench.seatCount; i += 1) {
      const x = bench.seatCount === 1 ? 0 : -span / 2 + (span * i) / (bench.seatCount - 1);
      list.push(x);
    }
    return list;
  }, [bench.seatCount, benchLen]);

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(bench);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Tabletop */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[benchLen, 0.08, benchDepth]} />
        <meshStandardMaterial
          color={selected ? '#dbeafe' : '#e2c799'}
          roughness={0.55}
        />
      </mesh>
      {/* Anti-static mat strip */}
      <mesh position={[0, 0.825, 0]}>
        <boxGeometry args={[benchLen - 0.25, 0.012, benchDepth - 0.35]} />
        <meshStandardMaterial color={selected ? '#2563eb' : '#0f766e'} roughness={0.7} />
      </mesh>
      {/* Four steel legs */}
      {[
        [-benchLen / 2 + 0.14, -benchDepth / 2 + 0.14],
        [benchLen / 2 - 0.14, -benchDepth / 2 + 0.14],
        [-benchLen / 2 + 0.14, benchDepth / 2 - 0.14],
        [benchLen / 2 - 0.14, benchDepth / 2 - 0.14],
      ].map(([lx, lz], idx) => (
        <mesh key={idx} position={[lx, 0.38, lz]} castShadow>
          <boxGeometry args={[0.07, 0.76, 0.07]} />
          <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.45} />
        </mesh>
      ))}
      {/* Decorative prototyping board silhouette */}
      <mesh position={[-benchLen * 0.18, 0.845, 0]}>
        <boxGeometry args={[0.24, 0.02, 0.16]} />
        <meshStandardMaterial color="#0284c7" roughness={0.4} />
      </mesh>
      {/* Bench label */}
      <Text
        position={[0, 1.08, 0]}
        fontSize={0.22}
        color={selected ? '#1d4ed8' : '#1e293b'}
        anchorX="center"
        anchorY="middle"
      >
        {`${bench.label} (${bench.seatCount})`}
      </Text>

      {/* Stools/seats matching bench.seatCount */}
      {seatOffsets.map((sx, sIdx) => {
        const occupied = occupiedSlots.has(sIdx);
        const seatColor = occupied ? '#ef4444' : '#22c55e';
        return (
          <group key={sIdx} position={[sx, 0, benchDepth / 2 + 0.38]}>
            {/* Stool cushion */}
            <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.19, 0.19, 0.07, 16]} />
              <meshStandardMaterial color={seatColor} roughness={0.5} />
            </mesh>
            {/* Stool backrest */}
            <mesh position={[0, 0.72, 0.15]} castShadow>
              <boxGeometry args={[0.32, 0.28, 0.05]} />
              <meshStandardMaterial color={seatColor} roughness={0.55} />
            </mesh>
            {/* Pedestal */}
            <mesh position={[0, 0.24, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.05, 0.46, 10]} />
              <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
            </mesh>
            {/* Base */}
            <mesh position={[0, 0.03, 0]} receiveShadow>
              <cylinderGeometry args={[0.22, 0.24, 0.04, 12]} />
              <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.5} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function ComponentRack({ position }) {
  return (
    <group position={position}>
      {/* Frame posts */}
      {[
        [-0.95, -0.28],
        [0.95, -0.28],
        [-0.95, 0.28],
        [0.95, 0.28],
      ].map(([px, pz], i) => (
        <mesh key={i} position={[px, 1.05, pz]} castShadow>
          <boxGeometry args={[0.07, 2.1, 0.07]} />
          <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.45} />
        </mesh>
      ))}
      {/* Shelves */}
      {[0.25, 0.78, 1.32, 1.85].map((y, idx) => (
        <group key={idx}>
          <mesh position={[0, y, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.95, 0.05, 0.6]} />
            <meshStandardMaterial color="#64748b" metalness={0.4} roughness={0.5} />
          </mesh>
          {/* Decorative storage bins (not counted as stock) */}
          {[-0.65, -0.22, 0.22, 0.65].map((bx, bIdx) => (
            <mesh key={bIdx} position={[bx, y + 0.14, 0]} castShadow>
              <boxGeometry args={[0.34, 0.22, 0.42]} />
              <meshStandardMaterial color={idx % 2 === 0 ? '#0284c7' : '#94a3b8'} roughness={0.55} />
            </mesh>
          ))}
        </group>
      ))}
      <Text position={[0, 2.32, 0]} fontSize={0.2} color="#1e293b" anchorX="center">
        Component Rack
      </Text>
    </group>
  );
}

function SolderingStationArea({ position }) {
  return (
    <group position={position}>
      {/* Counter */}
      <mesh position={[0, 0.82, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.15, 0.09, 3.6]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.5} />
      </mesh>
      {/* ESD surface */}
      <mesh position={[0, 0.87, 0]}>
        <boxGeometry args={[0.92, 0.015, 3.3]} />
        <meshStandardMaterial color="#1e40af" roughness={0.75} />
      </mesh>
      {/* Support cabinets */}
      {[-1.1, 1.1].map((z, i) => (
        <mesh key={i} position={[0, 0.4, z]} castShadow receiveShadow>
          <boxGeometry args={[1.05, 0.78, 1.2]} />
          <meshStandardMaterial color="#475569" roughness={0.65} />
        </mesh>
      ))}
      {/* Fume extraction hood above */}
      <mesh position={[0, 2.05, 0]} castShadow>
        <boxGeometry args={[1.0, 0.26, 3.2]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.45} roughness={0.45} />
      </mesh>
      {/* Decorative soldering iron units */}
      {[-1.05, 0, 1.05].map((z, i) => (
        <group key={i} position={[0.1, 0.96, z]}>
          <mesh castShadow>
            <boxGeometry args={[0.26, 0.16, 0.22]} />
            <meshStandardMaterial color="#0f172a" roughness={0.45} />
          </mesh>
          <mesh position={[-0.22, -0.05, 0.06]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.025, 0.02, 0.28, 8]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.4} />
          </mesh>
        </group>
      ))}
      <Text position={[0, 2.42, 0]} fontSize={0.2} color="#1e293b" anchorX="center">
        Soldering Area
      </Text>
    </group>
  );
}

function RoomShell() {
  const width = 13.5;
  const depth = 10.5;
  const height = 3.2;

  return (
    <group>
      {/* Anti-static lab floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.78} />
      </mesh>
      <gridHelper args={[13.5, 18, '#cbd5e1', '#cbd5e1']} position={[0, 0.004, 0]} />

      {/* Back wall (North) */}
      <AutoFadeWall
        position={[0, height / 2, -depth / 2]}
        args={[width, height, 0.16]}
        normal={[0, 0, -1]}
        color="#f1f5f9"
        trim={{ args: [width, 0.1, 0.2], color: '#94a3b8', offsetY: height / 2 }}
      />
      {/* Front wall (South) */}
      <AutoFadeWall
        position={[0, height / 2, depth / 2]}
        args={[width, height, 0.16]}
        normal={[0, 0, 1]}
        color="#f1f5f9"
        trim={{ args: [width, 0.1, 0.2], color: '#94a3b8', offsetY: height / 2 }}
      />
      {/* Left wall (West) with entrance door */}
      <AutoFadeWall
        position={[-width / 2, height / 2, 0]}
        args={[0.16, height, depth]}
        normal={[-1, 0, 0]}
        color="#f1f5f9"
        trim={{ args: [0.2, 0.1, depth], color: '#94a3b8', offsetY: height / 2 }}
      >
        <mesh position={[0.1, -0.45, 0.8]}>
          <boxGeometry args={[0.06, 2.2, 1.3]} />
          <meshStandardMaterial color="#334155" roughness={0.5} />
        </mesh>
        <mesh position={[0.14, 0.9, 0.8]}>
          <boxGeometry args={[0.04, 0.22, 0.56]} />
          <meshStandardMaterial color="#16a34a" emissive="#16a34a" emissiveIntensity={0.45} />
        </mesh>
      </AutoFadeWall>
      {/* Right wall (East) */}
      <AutoFadeWall
        position={[width / 2, height / 2, 0]}
        args={[0.16, height, depth]}
        normal={[1, 0, 0]}
        color="#f1f5f9"
        trim={{ args: [0.2, 0.1, depth], color: '#94a3b8', offsetY: height / 2 }}
      />
    </group>
  );
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default function IoTLab3DView({
  roomId = null,
  roomCode = 'LAB-IoT',
  roomName = 'IoT Innovation Lab',
  capacity = 30,
  seatsPerBench = 5,
  attendance = null,
  equipment = [],
  onEquipmentSummaryChange = null,
}) {
  const controlsRef = useRef();
  const [presetKey, setPresetKey] = useState('overview');
  const [fps, setFps] = useState(null);
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const [selectedBench, setSelectedBench] = useState(null);
  const [activeLabBench, setActiveLabBench] = useState(null);
  const modalCloseRef = useRef(null);
  const lastFocusedRef = useRef(null);

  const handleBenchClick = useCallback((bench) => {
    lastFocusedRef.current = document.activeElement;
    setSelectedBench(bench);
    setActiveLabBench(bench);
  }, []);

  const handleCloseLabModal = useCallback(() => {
    setActiveLabBench(null);
    if (lastFocusedRef.current && typeof lastFocusedRef.current.focus === 'function') {
      lastFocusedRef.current.focus();
    }
  }, []);

  useEffect(() => {
    if (!activeLabBench) return undefined;
    modalCloseRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleCloseLabModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeLabBench, handleCloseLabModal]);

  // Live equipment state (one row = one physical item)
  const [liveEquipment, setLiveEquipment] = useState(Array.isArray(equipment) ? equipment : []);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addError, setAddError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    asset_code: '',
    equipment_name: '',
    category: 'Microcontroller',
    brand: '',
    model: '',
    purchase_date: '',
    status: 'Active',
  });

  useEffect(() => {
    setLiveEquipment(Array.isArray(equipment) ? equipment : []);
  }, [equipment]);

  const refreshEquipment = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await apiFetch(`/equipment?room_id=${encodeURIComponent(roomId)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setLiveEquipment(data);
      }
    } catch {
      // Keep last valid state on transient error
    }
  }, [roomId]);

  useEffect(() => {
    refreshEquipment();
  }, [refreshEquipment]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/auth/me');
        if (!res.ok) return;
        const me = await res.json();
        const role = String(me?.role || '').toLowerCase();
        if (active) setIsAdmin(role.includes('admin'));
      } catch {
        if (active) setIsAdmin(false);
      }
    })();
    return () => { active = false; };
  }, []);

  // Push live summary to parent cards whenever rows change
  useEffect(() => {
    if (!onEquipmentSummaryChange) return;
    const total = liveEquipment.length;
    const active = liveEquipment.filter(
      (item) => String(item.status || 'Active').toLowerCase() === 'active'
    ).length;
    onEquipmentSummaryChange({ total, active });
  }, [liveEquipment, onEquipmentSummaryChange]);

  const filteredEquipment = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return liveEquipment;
    return liveEquipment.filter((item) =>
      [item.asset_code, item.equipment_name, item.category, item.brand, item.model, item.status]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [liveEquipment, searchQuery]);

  const handleExportCsv = () => {
    const headers = ['Asset code', 'Name', 'Category', 'Brand', 'Model', 'Status', 'Purchase date'];
    const rows = filteredEquipment.map((item) => [
      item.asset_code || '',
      item.equipment_name || '',
      item.category || '',
      item.brand || '',
      item.model || '',
      item.status || 'Active',
      item.purchase_date || '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(roomCode || 'LAB-IoT').replace(/[^a-zA-Z0-9_-]/g, '_')}-equipment.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddEquipment = async (e) => {
    e.preventDefault();
    if (!roomId) {
      setAddError('Room database ID is not available yet.');
      return;
    }
    setSaving(true);
    setAddError('');
    try {
      const payload = {
        asset_code: formData.asset_code.trim(),
        equipment_name: formData.equipment_name.trim(),
        category: formData.category.trim(),
        brand: formData.brand.trim() || null,
        model: formData.model.trim() || null,
        room_id: Number(roomId),
        purchase_date: formData.purchase_date || null,
        status: formData.status || 'Active',
      };
      const res = await apiFetch('/equipment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `Save failed (${res.status}).`);
      }
      setShowAddModal(false);
      setFormData({
        asset_code: '',
        equipment_name: '',
        category: 'Microcontroller',
        brand: '',
        model: '',
        purchase_date: '',
        status: 'Active',
      });
      await refreshEquipment();
    } catch (err) {
      setAddError(err.message || 'Could not save equipment.');
    } finally {
      setSaving(false);
    }
  };

  const safeCapacity = Math.max(0, Math.floor(Number(capacity) || 0));
  const safeSpb = Math.max(1, Math.floor(Number(seatsPerBench) || 5));

  const benches = useMemo(
    () => buildBenchPlan(safeCapacity, safeSpb),
    [safeCapacity, safeSpb]
  );

  // Strict attendance source of truth from /biometrics/classes-attendance.
  // Empty lab -> 0 / capacity. Missing / loading / failed -> "unavailable".
  const occupancyUnavailable =
    attendance === null ||
    attendance === undefined ||
    attendance.students_present === null ||
    attendance.students_present === undefined ||
    Number.isNaN(Number(attendance.students_present));

  const presentCount = occupancyUnavailable
    ? null
    : Math.max(0, Math.min(safeCapacity, Number(attendance.students_present)));

  // Position benches in 2 columns cleanly away from rack (back) and soldering area (right).
  const benchLayout = useMemo(() => {
    const cols = 2;
    const rows = Math.ceil(benches.length / cols);
    const colSpacing = 3.85;
    const rowSpacing = rows <= 3 ? 2.6 : Math.max(2.0, 6.8 / rows);
    const startZ = -((rows - 1) * rowSpacing) / 2 + 0.55;

    let seatCursor = 0;
    return benches.map((bench, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = -1.6 + (col - 0.5) * colSpacing;
      const z = startZ + row * rowSpacing;

      const occupiedSlots = new Set();
      if (!occupancyUnavailable && presentCount !== null) {
        for (let s = 0; s < bench.seatCount; s += 1) {
          if (seatCursor < presentCount) {
            occupiedSlots.add(s);
          }
          seatCursor += 1;
        }
      }

      return { bench, position: [x, 0, z], occupiedSlots };
    });
  }, [benches, occupancyUnavailable, presentCount]);

  const selectPreset = (key) => {
    setPresetKey(key);
    setPresetTrigger((n) => n + 1);
    setAutoRotate(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Header bar with live occupancy & camera controls */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          padding: '10px 14px',
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <span style={{ fontWeight: 700, color: '#0f172a', fontSize: 13.5 }}>
            {roomName} — 3D Lab View
          </span>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background: occupancyUnavailable ? '#e2e8f0' : presentCount > 0 ? '#fee2e2' : '#dcfce7',
              color: occupancyUnavailable ? '#475569' : presentCount > 0 ? '#991b1b' : '#166534',
            }}
          >
            {occupancyUnavailable
              ? 'Occupancy: unavailable'
              : `Occupancy: ${presentCount} / ${safeCapacity} (approximate)`}
          </span>
          <span style={{ fontSize: 12, color: '#475569' }}>
            {benches.length} benches · {safeSpb} seats/bench
            {safeCapacity % safeSpb !== 0 ? ` (last bench: ${safeCapacity % safeSpb})` : ''}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          {Object.entries(CAMERA_PRESETS).map(([key, p]) => (
            <button
              key={key}
              type="button"
              onClick={() => selectPreset(key)}
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                border: presetKey === key ? '1px solid #2563eb' : '1px solid #cbd5e1',
                background: presetKey === key ? '#eff6ff' : '#ffffff',
                color: presetKey === key ? '#1d4ed8' : '#334155',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {p.label}
            </button>
          ))}
          <CameraControlsBar
            autoRotate={autoRotate}
            onRotateLeft={() => setRotateSignal({ id: Date.now(), action: 'left' })}
            onRotateRight={() => setRotateSignal({ id: Date.now(), action: 'right' })}
            onToggleAutoRotate={() => setAutoRotate((prev) => !prev)}
            onReset={() => selectPreset('overview')}
          />
        </div>
      </div>

      {/* 3D Canvas */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: 640,
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          background: '#f1f5f9',
        }}
      >
        <Canvas
          shadows
          gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.98 }}
          camera={{ position: CAMERA_PRESETS.overview.pos, fov: 42 }}
          onPointerMissed={() => setSelectedBench(null)}
        >
          <color attach="background" args={['#f1f5f9']} />

          <IoTLabRealisticScene
            benchLayout={benchLayout}
            selectedBench={selectedBench}
            onSelectBench={handleBenchClick}
            showCeiling={presetKey !== 'top'}
            onFps={setFps}
          />

          <SharedOrbitRig
            controlsRef={controlsRef}
            defaultPosition={CAMERA_PRESETS.overview.pos}
            defaultTarget={CAMERA_PRESETS.overview.target}
            minDistance={3.5}
            maxDistance={24}
            autoRotate={autoRotate}
            rotateSignal={rotateSignal}
            onUserInteract={() => setAutoRotate(false)}
          />
          <PresetAnimator
            controlsRef={controlsRef}
            presetKey={presetKey}
            trigger={presetTrigger}
          />
        </Canvas>

        {/* Legend */}
        <div
          style={{
            position: 'absolute',
            left: 12,
            bottom: 12,
            display: 'flex',
            gap: 12,
            padding: '6px 12px',
            borderRadius: 8,
            background: 'rgba(255,255,255,0.92)',
            border: '1px solid #cbd5e1',
            fontSize: 11.5,
            color: '#334155',
          }}
        >
          <span><span style={{ color: '#22c55e', fontWeight: 700 }}>●</span> Vacant</span>
          <span><span style={{ color: '#ef4444', fontWeight: 700 }}>●</span> Occupied (approximate)</span>
          <span>Click any bench to open Robotics Lab</span>
        </div>

        {/* Bench panel */}
        {selectedBench && (
          <div
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              width: 280,
              padding: 14,
              borderRadius: 10,
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              boxShadow: '0 10px 25px rgba(15, 23, 42, 0.12)',
              color: '#0f172a',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 14 }}>{selectedBench.label}</strong>
              <button
                type="button"
                onClick={() => setSelectedBench(null)}
                aria-label="Close bench panel"
                style={{
                  border: 'none',
                  background: 'transparent',
                  fontSize: 18,
                  color: '#64748b',
                  cursor: 'pointer',
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>
            <div style={{ fontSize: 12.5, color: '#475569' }}>
              Seats: <strong>{selectedBench.seatCount}</strong>
              <br />
              Assigned seats:{' '}
              {occupancyUnavailable
                ? <strong>unavailable</strong>
                : (
                  <strong>
                    {benchLayout.find((b) => b.bench.id === selectedBench.id)?.occupiedSlots.size ?? 0} / {selectedBench.seatCount} (approximate)
                  </strong>
                )}
            </div>
          </div>
        )}
      </div>

      {/* In-app Lazy-Loaded Robotics Lab Modal (Phase 1: Arduino Uno R3 Explorer) */}
      {activeLabBench && (
        <div
          className="rlab-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseLabModal();
          }}
        >
          <div
            className="rlab-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rlab-modal-title"
          >
            <div className="rlab-modal-header">
              <div>
                <div className="rlab-eyebrow">NIELIT Smart Centre · Robotics & IoT Virtual Lab</div>
                <h3 id="rlab-modal-title" style={{ margin: 0, fontSize: '1.15rem', color: '#f8fafc' }}>
                  Arduino Uno R3 Explorer — {activeLabBench.label || 'Lab Bench'}
                </h3>
              </div>
              <button
                ref={modalCloseRef}
                type="button"
                className="rlab-modal-close"
                onClick={handleCloseLabModal}
                aria-label="Close Robotics Lab modal"
              >
                Close ×
              </button>
            </div>
            <Suspense
              fallback={
                <div style={{ padding: 48, textAlign: 'center', color: '#94a3b8', fontSize: 13.5 }}>
                  Loading 3D Arduino Uno R3 Explorer...
                </div>
              }
            >
              <ArduinoUnoExplorer />
            </Suspense>
          </div>
        </div>
      )}

      {/* Equipment records table (one row = one physical item) */}
      <div
        style={{
          borderRadius: 10,
          border: '1px solid #cbd5e1',
          background: '#ffffff',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div>
            <strong style={{ fontSize: 13.5, color: '#0f172a' }}>
              Room Equipment Records ({filteredEquipment.length})
            </strong>
            <div style={{ fontSize: 11.5, color: '#64748b' }}>
              Each row is one physical item assigned to {roomName}.
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input
              type="search"
              placeholder="Search code, name, category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                padding: '6px 10px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                fontSize: 12,
                minWidth: 190,
              }}
            />
            <button
              type="button"
              onClick={handleExportCsv}
              style={{
                padding: '6px 11px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Export CSV
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => { setAddError(''); setShowAddModal(true); }}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: '1px solid #0284c7',
                  background: '#0284c7',
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + Add equipment
              </button>
            )}
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#334155' }}>
                <th style={{ padding: '8px 12px' }}>Asset code</th>
                <th style={{ padding: '8px 12px' }}>Name</th>
                <th style={{ padding: '8px 12px' }}>Category</th>
                <th style={{ padding: '8px 12px' }}>Brand</th>
                <th style={{ padding: '8px 12px' }}>Model</th>
                <th style={{ padding: '8px 12px' }}>Status</th>
                <th style={{ padding: '8px 12px' }}>Purchase date</th>
              </tr>
            </thead>
            <tbody>
              {filteredEquipment.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '18px 12px', textAlign: 'center', color: '#64748b' }}>
                    {liveEquipment.length === 0
                      ? 'No equipment added yet.'
                      : 'No equipment matches your search.'}
                  </td>
                </tr>
              ) : (
                filteredEquipment.map((item) => (
                  <tr key={item.id || item.asset_code} style={{ borderTop: '1px solid #e2e8f0', color: '#0f172a' }}>
                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>{item.asset_code}</td>
                    <td style={{ padding: '8px 12px' }}>{item.equipment_name}</td>
                    <td style={{ padding: '8px 12px' }}>{item.category}</td>
                    <td style={{ padding: '8px 12px' }}>{item.brand || '—'}</td>
                    <td style={{ padding: '8px 12px' }}>{item.model || '—'}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          background: String(item.status || '').toLowerCase() === 'active' ? '#dcfce7' : '#fef3c7',
                          color: String(item.status || '').toLowerCase() === 'active' ? '#166534' : '#92400e',
                        }}
                      >
                        {item.status || 'Active'}
                      </span>
                    </td>
                    <td style={{ padding: '8px 12px' }}>{item.purchase_date || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Add Equipment modal (room preselected) */}
      {showAddModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1250,
            background: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowAddModal(false); }}
        >
          <form
            onSubmit={handleAddEquipment}
            style={{
              width: 'min(480px, 100%)',
              background: '#ffffff',
              borderRadius: 12,
              border: '1px solid #cbd5e1',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15, color: '#0f172a' }}>Add Equipment — {roomName}</strong>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                style={{ border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#64748b' }}
              >
                ×
              </button>
            </div>
            <div style={{ fontSize: 12, color: '#475569' }}>
              Assigned room (preselected): <strong>{roomName} ({roomCode})</strong>
            </div>
            {addError && (
              <div style={{ padding: '7px 10px', borderRadius: 6, background: '#fef2f2', border: '1px solid #ef4444', color: '#991b1b', fontSize: 12 }}>
                {addError}
              </div>
            )}
            <label style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 3 }}>
              Asset code *
              <input required value={formData.asset_code} onChange={(e) => setFormData({ ...formData, asset_code: e.target.value })} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
            </label>
            <label style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 3 }}>
              Name *
              <input required value={formData.equipment_name} onChange={(e) => setFormData({ ...formData, equipment_name: e.target.value })} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
            </label>
            <label style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 3 }}>
              Category *
              <input required value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 3 }}>
                Brand
                <input value={formData.brand} onChange={(e) => setFormData({ ...formData, brand: e.target.value })} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
              </label>
              <label style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 3 }}>
                Model
                <input value={formData.model} onChange={(e) => setFormData({ ...formData, model: e.target.value })} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 3 }}>
                Status
                <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }}>
                  <option value="Active">Active</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </label>
              <label style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 3 }}>
                Purchase date
                <input type="date" value={formData.purchase_date} onChange={(e) => setFormData({ ...formData, purchase_date: e.target.value })} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button type="button" onClick={() => setShowAddModal(false)} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer' }}>
                Cancel
              </button>
              <button type="submit" disabled={saving} style={{ padding: '6px 14px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#ffffff', fontWeight: 700, cursor: 'pointer' }}>
                {saving ? 'Saving...' : 'Save equipment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
