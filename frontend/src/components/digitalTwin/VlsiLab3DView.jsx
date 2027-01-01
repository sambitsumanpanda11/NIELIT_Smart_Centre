import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Billboard, Text } from '@react-three/drei';
import * as THREE from 'three';
import { apiFetch } from '../../utils/apiClient';
import { SharedOrbitRig, AutoFadeWall, CameraControlsBar } from './SharedOrbitRig';
import { renderVlsiModel } from './VlsiSampleModels';
import RealisticRoomShell from './RealisticRoomShell';
import { buildVlsiSceneConfig } from './vlsiSceneConfig';
import { VlsiInstancedChairs, VlsiRoomAddons } from './VlsiLabRealisticAddons';

const CAMERA_PRESETS = {
  overview: { label: 'Overview', pos: [13.2, 11.4, 15.6], target: [0, 0.3, 0] },
  inside: { label: 'Inside View', pos: [-1.8, 1.65, 5.1], target: [-1.95, 1.2, -3.8] },
  workstations: { label: 'Workstations', pos: [-3.0, 6.2, 11.2], target: [-1.4, 0.5, 0.2] },
  fpga: { label: 'FPGA/SoC Bench', pos: [9.0, 4.4, 6.4], target: [5.2, 0.85, 2.3] },
  embedded: { label: 'Embedded & DSP', pos: [2.2, 4.4, 8.6], target: [0.5, 0.85, 4.2] },
  instruments: { label: 'Instruments', pos: [9.0, 4.4, -6.2], target: [5.2, 0.85, -2.3] },
  server: { label: 'Server Corner', pos: [-3.5, 4.6, -0.5], target: [-3.0, 0.9, -4.4] },
  top: { label: 'Top', pos: [0, 20.5, 0.2], target: [0, 0, 0] },
};

// Category options ONLY — never seeded stock. Boards/instruments/backbone MUST NOT use "Computer".
const CATEGORY_OPTIONS = [
  { group: 'FPGA / SoC', category: 'FPGA Board', models: ['Basys 3', 'Nexys', 'Cyclone Kit'] },
  { group: 'FPGA / SoC', category: 'SoC Board', models: ['Zybo'] },
  { group: 'FPGA / SoC', category: 'CPLD Trainer', models: ['CPLD Trainer'] },
  { group: 'Embedded & DSP', category: 'ARM Trainer', models: ['ARM Trainer'] },
  { group: 'Embedded & DSP', category: 'DSP Board', models: ['DSP Board'] },
  { group: 'Embedded & DSP', category: 'ADC/DAC Module', models: ['ADC/DAC Module'] },
  { group: 'Instruments', category: 'Oscilloscope', models: [] },
  { group: 'Instruments', category: 'Logic Analyzer', models: [] },
  { group: 'Instruments', category: 'Function Generator', models: [] },
  { group: 'Instruments', category: 'Spectrum Analyzer', models: [] },
  { group: 'Instruments', category: 'DC Power Supply', models: [] },
  { group: 'Backbone', category: 'LAN Switch', models: [] },
  { group: 'Backbone', category: 'License/File Server', models: [] },
  { group: 'Backbone', category: 'Printer', models: [] },
  { group: 'Backbone', category: 'Online UPS', models: [] },
];

const MODEL_SUGGESTIONS = {
  'FPGA Board': ['Basys 3', 'Nexys', 'Cyclone Kit'],
  'SoC Board': ['Zybo'],
  'CPLD Trainer': ['CPLD Trainer'],
  'ARM Trainer': ['ARM Trainer'],
  'DSP Board': ['DSP Board'],
  'ADC/DAC Module': ['ADC/DAC Module'],
};

const SOFTWARE_TOOL_SUGGESTIONS = [
  'Vivado',
  'Quartus',
  'Cadence',
  'Synopsys',
  'Siemens',
  'Open-source Tool',
];

const BOARD_CATEGORIES = new Set([
  'fpga board',
  'soc board',
  'cpld trainer',
  'arm trainer',
  'dsp board',
  'adc/dac module',
]);

function isBoardItem(item) {
  return BOARD_CATEGORIES.has(String(item?.category || '').trim().toLowerCase());
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadCsv(filename, headers, rows) {
  const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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

function SlotItemMesh({ item, slotLabel, modelType = 'oscilloscope', position, color = '#0284c7', selected, showSample, onSelect, labelY = 0.52 }) {
  const [hovered, setHovered] = useState(false);

  if (!item) {
    if (!showSample) return null;
    return (
      <group
        position={position}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        {renderVlsiModel(modelType, { isSample: true })}
        {/* Small "Sample" tag; full name shown only on hover */}
        <Billboard position={[0, labelY, 0]}>
          <Text fontSize={hovered ? 0.12 : 0.085} color={hovered ? '#0f172a' : '#475569'} anchorX="center" anchorY="middle" outlineWidth={0.013} outlineColor="#ffffff">
            {hovered ? `${slotLabel} (Sample)` : 'Sample'}
          </Text>
        </Billboard>
      </group>
    );
  }

  const activeColor = item.is_issued ? '#f59e0b' : String(item.status || 'Active').toLowerCase() === 'active' ? color : '#dc2626';
  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(item);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {renderVlsiModel(modelType, { color: activeColor, isSample: false })}
      <Billboard position={[0, labelY, 0]}>
        <Text fontSize={0.11} color="#0f172a" anchorX="center" anchorY="middle" outlineWidth={0.014} outlineColor="#ffffff">
          {hovered || selected ? `${item.asset_code} · ${item.equipment_name}` : item.asset_code}
        </Text>
      </Billboard>
    </group>
  );
}

function BenchWithItems({ title, position, rotationY = 0, items, placeholders, color, selectedId, showSamples, onSelect }) {
  // Match each real item to at most one slot; place extra real items in remaining free spots.
  const { slotItems, extras } = useMemo(() => {
    const usedIds = new Set();
    const mapped = placeholders.map((ph) => {
      const hit = items.find(
        (it) => !usedIds.has(it.id) && ph.match(String(it.category || '').toLowerCase(), String(it.model || '').toLowerCase())
      ) || null;
      if (hit) usedIds.add(hit.id);
      return hit;
    });
    const remaining = items.filter((it) => !usedIds.has(it.id));
    // Fill empty slots with extras first, then append if needed.
    let extraIdx = 0;
    for (let i = 0; i < mapped.length && extraIdx < remaining.length; i += 1) {
      if (!mapped[i]) {
        mapped[i] = remaining[extraIdx];
        extraIdx += 1;
      }
    }
    return { slotItems: mapped, extras: remaining.slice(extraIdx) };
  }, [placeholders, items]);

  const totalSlots = placeholders.length + extras.length;
  const benchLen = Math.max(2.9, totalSlots * 0.88 + 0.48);
  const benchWidth = 1.25;
  const usableSpan = benchLen - 0.86;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Tabletop */}
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[benchWidth, 0.08, benchLen]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.55} />
      </mesh>
      {/* Slim steel corner legs */}
      {[
        [-benchWidth / 2 + 0.1, -benchLen / 2 + 0.12],
        [benchWidth / 2 - 0.1, -benchLen / 2 + 0.12],
        [-benchWidth / 2 + 0.1, benchLen / 2 - 0.12],
        [benchWidth / 2 - 0.1, benchLen / 2 - 0.12],
      ].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.39, lz]} castShadow>
          <boxGeometry args={[0.065, 0.76, 0.065]} />
          <meshStandardMaterial color="#64748b" metalness={0.55} roughness={0.4} />
        </mesh>
      ))}
      <Billboard position={[0.52, 1.54, 0]}>
        <Text fontSize={0.135} color="#1e293b" anchorX="center" anchorY="middle" outlineWidth={0.014} outlineColor="#ffffff">
          {title}
        </Text>
      </Billboard>

      {Array.from({ length: totalSlots }).map((_, idx) => {
        const z = totalSlots === 1 ? 0 : -usableSpan / 2 + (usableSpan * idx) / (totalSlots - 1);
        const ph = placeholders[idx];
        const matched = idx < placeholders.length ? slotItems[idx] : extras[idx - placeholders.length];
        const modelType = ph?.modelType || 'oscilloscope';
        return (
          <SlotItemMesh
            key={ph ? ph.label : `extra-${matched?.id}`}
            item={matched}
            slotLabel={ph ? ph.label : matched?.equipment_name}
            modelType={modelType}
            position={[0, 0.82, z]}
            color={color}
            selected={matched && Number(selectedId) === Number(matched.id)}
            showSample={showSamples}
            onSelect={onSelect}
            labelY={ph?.labelY ?? 0.34}
          />
        );
      })}
    </group>
  );
}

function RoomShell() {
  const w = 15.0;
  const d = 11.0;
  const h = 3.2;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.78} />
      </mesh>
      <gridHelper args={[15, 20, '#cbd5e1', '#cbd5e1']} position={[0, 0.004, 0]} />
      <AutoFadeWall position={[0, h / 2, -d / 2]} args={[w, h, 0.16]} normal={[0, 0, -1]} color="#f1f5f9" />
      <AutoFadeWall position={[0, h / 2, d / 2]} args={[w, h, 0.16]} normal={[0, 0, 1]} color="#f1f5f9" />
      <AutoFadeWall position={[-w / 2, h / 2, 0]} args={[0.16, h, d]} normal={[-1, 0, 0]} color="#f1f5f9" />
      <AutoFadeWall position={[w / 2, h / 2, 0]} args={[0.16, h, d]} normal={[1, 0, 0]} color="#f1f5f9" />
    </group>
  );
}

export default function VlsiLab3DView({
  roomId,
  roomCode = 'LAB-VLSI',
  roomName = 'VLSI Lab',
  capacity = 30,
  attendance = null,
}) {
  const controlsRef = useRef();
  const [presetKey, setPresetKey] = useState('overview');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotateSignal, setRotateSignal] = useState(null);
  const [showSamples, setShowSamples] = useState(true);
  const [fps, setFps] = useState(null);

  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedItem, setSelectedItem] = useState(null);

  // Filters
  const [eqSearch, setEqSearch] = useState('');
  const [eqCatFilter, setEqCatFilter] = useState('all');
  const [eqStatusFilter, setEqStatusFilter] = useState('all');
  const [licSearch, setLicSearch] = useState('');

  // Modals (admin-only)
  const [showAddEq, setShowAddEq] = useState(false);
  const [eqFormError, setEqFormError] = useState('');
  const [eqForm, setEqForm] = useState({
    asset_code: '',
    equipment_name: '',
    category: 'FPGA Board',
    brand: '',
    model: 'Basys 3',
    purchase_date: '',
    status: 'Active',
  });

  const [issueTarget, setIssueTarget] = useState(null);
  const [issueForm, setIssueForm] = useState({ issued_to: '', purpose: '', notes: '' });
  const [issueError, setIssueError] = useState('');

  const [showLicModal, setShowLicModal] = useState(false);
  const [editingLic, setEditingLic] = useState(null);
  const [licFormError, setLicFormError] = useState('');
  const [licForm, setLicForm] = useState({
    tool_name: 'Vivado',
    vendor: '',
    license_type: '',
    seats: '',
    expiry_date: '',
    notes: '',
  });

  const fetchOverview = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/vlsi-lab/${roomId}/overview`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Failed to load VLSI Lab data (${res.status})`);
      }
      const data = await res.json();
      setOverview(data);
    } catch (err) {
      setError(err.message || 'Failed to load VLSI Lab overview.');
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const isAdmin = Boolean(overview?.is_admin);
  const allEquipment = overview?.equipment || [];
  const loans = overview?.loans || [];
  const licenses = overview?.licenses || [];
  const roomTarget = overview?.room || {};

  const pcs = useMemo(
    () => allEquipment.filter((e) => String(e.category || '').trim().toLowerCase() === 'computer'),
    [allEquipment]
  );
  const studentPcs = useMemo(
    () => pcs.filter((e) => String(e.equipment_role || 'WORKSTATION').toUpperCase() !== 'MASTER'),
    [pcs]
  );
  const nonPcItems = useMemo(
    () => allEquipment.filter((e) => String(e.category || '').trim().toLowerCase() !== 'computer'),
    [allEquipment]
  );

  const boardItems = useMemo(() => nonPcItems.filter(isBoardItem), [nonPcItems]);
  const instrumentItems = useMemo(
    () =>
      nonPcItems.filter((e) =>
        ['oscilloscope', 'logic analyzer', 'function generator', 'spectrum analyzer', 'dc power supply'].includes(
          String(e.category || '').trim().toLowerCase()
        )
      ),
    [nonPcItems]
  );
  const backboneItems = useMemo(
    () =>
      nonPcItems.filter((e) =>
        ['lan switch', 'license/file server', 'printer', 'online ups'].includes(
          String(e.category || '').trim().toLowerCase()
        )
      ),
    [nonPcItems]
  );

  const safeCapacity = Math.max(0, Math.floor(Number(roomTarget.capacity ?? capacity) || 0));
  const occUnavailable =
    attendance === null ||
    attendance === undefined ||
    attendance.students_present === null ||
    attendance.students_present === undefined ||
    Number.isNaN(Number(attendance.students_present));
  const presentCount = occUnavailable
    ? null
    : Math.max(0, Math.min(safeCapacity, Number(attendance.students_present)));

  const filteredEquipment = useMemo(() => {
    const q = eqSearch.trim().toLowerCase();
    return allEquipment.filter((item) => {
      if (eqCatFilter !== 'all' && String(item.category || '').toLowerCase() !== eqCatFilter.toLowerCase()) {
        return false;
      }
      if (eqStatusFilter !== 'all' && String(item.status || 'Active').toLowerCase() !== eqStatusFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return [item.asset_code, item.equipment_name, item.category, item.brand, item.model, item.status]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [allEquipment, eqSearch, eqCatFilter, eqStatusFilter]);

  const filteredLicenses = useMemo(() => {
    const q = licSearch.trim().toLowerCase();
    if (!q) return licenses;
    return licenses.filter((l) =>
      [l.tool_name, l.vendor, l.license_type, l.status].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [licenses, licSearch]);

  const categoryChoices = useMemo(() => {
    const set = new Set(allEquipment.map((e) => e.category).filter(Boolean));
    return Array.from(set).sort();
  }, [allEquipment]);

  const checkSpec = (pc) => {
    const minRam = Number(roomTarget.target_min_ram_gb) || 0;
    const reqStorage = String(roomTarget.target_storage_type || '').toLowerCase();
    const ramStatus =
      pc.ram_gb === null || pc.ram_gb === undefined
        ? 'Unknown'
        : Number(pc.ram_gb) >= minRam
          ? 'OK'
          : `Below ${minRam} GB`;
    const storageStatus = !pc.storage_type
      ? 'Unknown'
      : reqStorage && !String(pc.storage_type).toLowerCase().includes('nvme')
        ? `Not ${roomTarget.target_storage_type}`
        : 'OK';
    return { ramStatus, storageStatus };
  };

  const handleSaveEquipment = async (e) => {
    e.preventDefault();
    setEqFormError('');
    try {
      const res = await apiFetch('/equipment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset_code: eqForm.asset_code.trim(),
          equipment_name: eqForm.equipment_name.trim(),
          category: eqForm.category,
          brand: eqForm.brand.trim() || null,
          model: eqForm.model.trim() || null,
          room_id: Number(roomId),
          purchase_date: eqForm.purchase_date || null,
          status: eqForm.status || 'Active',
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Save failed (${res.status})`);
      }
      setShowAddEq(false);
      await fetchOverview();
    } catch (err) {
      setEqFormError(err.message || 'Could not save equipment.');
    }
  };

  const handleIssueBoard = async (e) => {
    e.preventDefault();
    if (!issueTarget) return;
    setIssueError('');
    try {
      const res = await apiFetch(`/vlsi-lab/${roomId}/boards/${issueTarget.id}/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(issueForm),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Issue failed (${res.status})`);
      }
      setIssueTarget(null);
      setIssueForm({ issued_to: '', purpose: '', notes: '' });
      await fetchOverview();
    } catch (err) {
      setIssueError(err.message || 'Could not issue board.');
    }
  };

  const handleReturnBoard = async (item) => {
    try {
      const res = await apiFetch(`/vlsi-lab/${roomId}/boards/${item.id}/return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: '' }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert(body.detail || `Return failed (${res.status})`);
        return;
      }
      await fetchOverview();
    } catch (err) {
      alert(err.message || 'Could not return board.');
    }
  };

  const handleSaveLicense = async (e) => {
    e.preventDefault();
    setLicFormError('');
    const rawSeats = String(licForm.seats ?? '').trim();
    const parsedSeats = rawSeats === '' ? null : Number(rawSeats);
    if (parsedSeats !== null && (Number.isNaN(parsedSeats) || parsedSeats < 0)) {
      setLicFormError('Seats must be empty or 0 or more.');
      return;
    }
    try {
      const url = editingLic
        ? `/vlsi-lab/${roomId}/licenses/${editingLic.id}`
        : `/vlsi-lab/${roomId}/licenses`;
      const res = await apiFetch(url, {
        method: editingLic ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool_name: licForm.tool_name.trim(),
          vendor: licForm.vendor.trim() || null,
          license_type: licForm.license_type.trim() || null,
          seats: parsedSeats,
          expiry_date: licForm.expiry_date || null,
          notes: licForm.notes.trim() || null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `Save failed (${res.status})`);
      }
      setShowLicModal(false);
      setEditingLic(null);
      await fetchOverview();
    } catch (err) {
      setLicFormError(err.message || 'Could not save licence.');
    }
  };

  const selectPreset = (key) => {
    setPresetKey(key);
    setPresetTrigger((n) => n + 1);
    setAutoRotate(false);
  };

  if (loading && !overview) {
    return <div style={{ padding: 16, color: '#475569' }}>Loading {roomName} inventory...</div>;
  }
  if (error && !overview) {
    return (
      <div style={{ padding: 16, color: '#991b1b', background: '#fef2f2', borderRadius: 8, border: '1px solid #ef4444' }}>
        {error}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header / Target bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '10px 14px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <strong style={{ fontSize: 13.5, color: '#0f172a' }}>{roomName} — 3D Equipment View</strong>
          <span style={{ fontSize: 12, padding: '3px 9px', borderRadius: 999, fontWeight: 600, background: occUnavailable ? '#e2e8f0' : presentCount > 0 ? '#fee2e2' : '#dcfce7', color: occUnavailable ? '#475569' : presentCount > 0 ? '#991b1b' : '#166534' }}>
            {occUnavailable ? 'Occupancy: unavailable' : `Occupancy: ${presentCount} / ${safeCapacity} (approximate)`}
          </span>
          <span style={{ fontSize: 11.5, color: '#334155' }}>
            Workstation target: <strong>{roomTarget.target_min_ram_gb ?? '—'} GB RAM</strong> · <strong>{roomTarget.target_storage_type || '—'}</strong> · {roomTarget.target_min_cpu_cores ?? '—'}+ cores
          </span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {Object.entries(CAMERA_PRESETS).map(([k, p]) => (
            <button key={k} type="button" onClick={() => selectPreset(k)} style={{ padding: '5px 9px', borderRadius: 6, border: presetKey === k ? '1px solid #2563eb' : '1px solid #cbd5e1', background: presetKey === k ? '#eff6ff' : '#ffffff', color: presetKey === k ? '#1d4ed8' : '#334155', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>
              {p.label}
            </button>
          ))}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#334155', padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer' }}>
            <input type="checkbox" checked={showSamples} onChange={(e) => setShowSamples(e.target.checked)} />
            Show samples
          </label>
          <CameraControlsBar
            autoRotate={autoRotate}
            onRotateLeft={() => setRotateSignal({ id: Date.now(), action: 'left' })}
            onRotateRight={() => setRotateSignal({ id: Date.now(), action: 'right' })}
            onToggleAutoRotate={() => setAutoRotate((v) => !v)}
            onReset={() => selectPreset('overview')}
          />
        </div>
      </div>

      {/* 3D Canvas */}
      <div style={{ position: 'relative', height: 640, borderRadius: 12, overflow: 'hidden', border: '1px solid #cbd5e1', background: '#f1f5f9' }}>
        <Canvas
          shadows
          gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.98 }}
          camera={{ position: CAMERA_PRESETS.overview.pos, fov: 42 }}
          onPointerMissed={() => setSelectedItem(null)}
        >
          <color attach="background" args={['#f1f5f9']} />
          <directionalLight position={[10, 14, 10]} color="#fff2dc" intensity={0.95} castShadow />
          <directionalLight position={[-8, 8, -8]} intensity={0.35} />
          <RealisticRoomShell width={15.0} depth={12.0} height={3.4} floorStyle="wood" showCeiling={presetKey !== 'top'} showFans={false} onFps={setFps} />
          <VlsiRoomAddons config={buildVlsiSceneConfig(safeCapacity)} showCeiling={presetKey !== 'top'} />
          <VlsiInstancedChairs workstations={buildVlsiSceneConfig(safeCapacity).workstations} />

          {/* 30 student workstations grid (5 rows x 6 cols) with steel legs, ESD mat, PC tower & status monitor */}
          {Array.from({ length: safeCapacity }).map((_, idx) => {
            const col = idx % 6;
            const row = Math.floor(idx / 6);
            const x = -5.4 + col * 1.38;
            const z = -2.8 + row * 1.48;
            const pc = studentPcs[idx] || null;
            const pcSt = String(pc?.status || '').trim().toLowerCase();
            const occ = !occUnavailable && presentCount !== null && idx < presentCount;
            const color = !pc
              ? '#94a3b8'
              : pcSt.includes('fault')
                ? '#d97706'
                : pcSt === 'inactive' || pcSt.includes('maint') || pcSt.includes('offline')
                  ? '#64748b'
                  : occ
                    ? '#ef4444'
                    : '#22c55e';
            return (
              <group key={idx} position={[x, 0, z]}>
                {/* Steel legs */}
                <mesh position={[-0.44, 0.36, 0]}><boxGeometry args={[0.045, 0.72, 0.56]} /><meshStandardMaterial color="#334155" metalness={0.55} /></mesh>
                <mesh position={[0.44, 0.36, 0]}><boxGeometry args={[0.045, 0.72, 0.56]} /><meshStandardMaterial color="#334155" metalness={0.55} /></mesh>
                {/* Oak tabletop */}
                <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.05, 0.06, 0.7]} />
                  <meshStandardMaterial color="#d4a872" roughness={0.48} />
                </mesh>
                {/* ESD anti-static mat */}
                <mesh position={[-0.08, 0.754, 0.05]}>
                  <boxGeometry args={[0.68, 0.008, 0.44]} />
                  <meshStandardMaterial color="#0f766e" roughness={0.8} />
                </mesh>
                {/* PC tower */}
                <mesh position={[0.38, 0.91, -0.05]} castShadow>
                  <boxGeometry args={[0.18, 0.32, 0.34]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.42} />
                </mesh>
                {/* Keyboard */}
                <mesh position={[-0.08, 0.766, 0.14]}>
                  <boxGeometry args={[0.36, 0.015, 0.12]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.45} />
                </mesh>
                {/* Status-coloured monitor (clickable) */}
                <mesh
                  position={[-0.08, 0.96, -0.14]}
                  onClick={(e) => { if (pc) { e.stopPropagation(); setSelectedItem(pc); } }}
                >
                  <boxGeometry args={[0.56, 0.36, 0.04]} />
                  <meshStandardMaterial
                    color={color}
                    emissive={selectedItem && pc && selectedItem.id === pc.id ? '#38bdf8' : '#000000'}
                    emissiveIntensity={0.5}
                  />
                </mesh>
              </group>
            );
          })}

          {/* FPGA / SoC Bench (5 distinct sample models) */}
          <BenchWithItems
            title="FPGA / SoC Bench"
            position={[5.35, 0, 2.35]}
            items={boardItems.filter((b) => ['fpga board', 'soc board', 'cpld trainer'].includes(String(b.category || '').toLowerCase()))}
            color="#0284c7"
            selectedId={selectedItem?.id}
            showSamples={showSamples}
            onSelect={setSelectedItem}
            placeholders={[
              { label: 'Basys 3', modelType: 'basys3', labelY: 0.28, match: (c, m) => m.includes('basys') },
              { label: 'Nexys', modelType: 'nexys', labelY: 0.28, match: (c, m) => m.includes('nexys') },
              { label: 'Zybo', modelType: 'zybo', labelY: 0.3, match: (c, m) => m.includes('zybo') || c.includes('soc') },
              { label: 'Cyclone Kit', modelType: 'cyclone', labelY: 0.28, match: (c, m) => m.includes('cyclone') },
              { label: 'CPLD Trainer', modelType: 'cpld', labelY: 0.3, match: (c) => c.includes('cpld') },
            ]}
          />

          {/* Embedded & DSP Bench (3 distinct sample models) */}
          <BenchWithItems
            title="Embedded & DSP Bench"
            position={[0.6, 0, 4.35]}
            rotationY={Math.PI / 2}
            items={boardItems.filter((b) => ['arm trainer', 'dsp board', 'adc/dac module'].includes(String(b.category || '').toLowerCase()))}
            color="#7c3aed"
            selectedId={selectedItem?.id}
            showSamples={showSamples}
            onSelect={setSelectedItem}
            placeholders={[
              { label: 'ARM Trainer', modelType: 'arm', labelY: 0.3, match: (c) => c.includes('arm') },
              { label: 'DSP Board', modelType: 'dsp', labelY: 0.3, match: (c) => c.includes('dsp') },
              { label: 'ADC/DAC Module', modelType: 'adcdac', labelY: 0.28, match: (c) => c.includes('adc') || c.includes('dac') },
            ]}
          />

          {/* Instrument Bench (5 distinct sample models) */}
          <BenchWithItems
            title="Instrument Bench"
            position={[5.35, 0, -2.35]}
            items={instrumentItems}
            color="#0f766e"
            selectedId={selectedItem?.id}
            showSamples={showSamples}
            onSelect={setSelectedItem}
            placeholders={[
              { label: 'Oscilloscope', modelType: 'oscilloscope', labelY: 0.56, match: (c) => c.includes('oscilloscope') },
              { label: 'Logic Analyzer', modelType: 'logic', labelY: 0.38, match: (c) => c.includes('logic analyzer') },
              { label: 'Function Generator', modelType: 'funcgen', labelY: 0.56, match: (c) => c.includes('function generator') },
              { label: 'Spectrum Analyzer', modelType: 'spectrum', labelY: 0.56, match: (c) => c.includes('spectrum') },
              { label: 'DC Power Supply', modelType: 'dcsupply', labelY: 0.56, match: (c) => c.includes('power supply') },
            ]}
          />

          {/* Server Corner: LAN Switch & Printer on console, Server Rack & Online UPS on the floor */}
          <BenchWithItems
            title="Server Corner (Table)"
            position={[-4.2, 0, -4.4]}
            rotationY={Math.PI / 2}
            items={backboneItems.filter((b) => ['lan switch', 'printer'].includes(String(b.category || '').toLowerCase()))}
            color="#4f46e5"
            selectedId={selectedItem?.id}
            showSamples={showSamples}
            onSelect={setSelectedItem}
            placeholders={[
              { label: 'LAN Switch', modelType: 'switch', labelY: 0.36, match: (c) => c.includes('switch') },
              { label: 'Printer', modelType: 'printer', labelY: 0.56, match: (c) => c.includes('printer') },
            ]}
          />
          <SlotItemMesh
            item={backboneItems.find((b) => String(b.category || '').toLowerCase().includes('server')) || null}
            slotLabel="License / File Server"
            modelType="server"
            position={[-1.4, 0, -4.45]}
            color="#1e293b"
            selected={selectedItem && String(selectedItem.category || '').toLowerCase().includes('server')}
            showSample={showSamples}
            onSelect={setSelectedItem}
            labelY={2.08}
          />
          <SlotItemMesh
            item={backboneItems.find((b) => String(b.category || '').toLowerCase().includes('ups')) || null}
            slotLabel="Online UPS"
            modelType="ups"
            position={[-0.25, 0, -4.45]}
            color="#0f172a"
            selected={selectedItem && String(selectedItem.category || '').toLowerCase().includes('ups')}
            showSample={showSamples}
            onSelect={setSelectedItem}
            labelY={1.36}
          />

          <SharedOrbitRig
            controlsRef={controlsRef}
            defaultPosition={CAMERA_PRESETS.overview.pos}
            defaultTarget={CAMERA_PRESETS.overview.target}
            minDistance={6.8}
            maxDistance={28}
            autoRotate={autoRotate}
            rotateSignal={rotateSignal}
            onUserInteract={() => setAutoRotate(false)}
          />
          <PresetAnimator controlsRef={controlsRef} presetKey={presetKey} trigger={presetTrigger} />
        </Canvas>

        {/* Clicked Item Detail Card */}
        {selectedItem && (
          <div style={{ position: 'absolute', top: 12, right: 12, width: 290, padding: 14, borderRadius: 10, background: '#ffffff', border: '1px solid #cbd5e1', boxShadow: '0 10px 25px rgba(15,23,42,0.14)', fontSize: 12.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong>{selectedItem.equipment_name}</strong>
              <button type="button" onClick={() => setSelectedItem(null)} style={{ border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#64748b' }}>×</button>
            </div>
            <div>Asset code: <strong>{selectedItem.asset_code}</strong></div>
            <div>Category: {selectedItem.category}</div>
            <div>Brand / Model: {selectedItem.brand || '—'} / {selectedItem.model || '—'}</div>
            <div>Status: <strong>{selectedItem.status}</strong>{selectedItem.is_issued ? ' (On loan)' : ''}</div>
            {String(selectedItem.category || '').toLowerCase() === 'computer' && (() => {
              const sp = checkSpec(selectedItem);
              return (
                <div style={{ marginTop: 6, padding: 6, borderRadius: 6, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 11.5 }}>
                  RAM ({roomTarget.target_min_ram_gb} GB target): <strong>{sp.ramStatus}</strong>
                  <br />
                  Storage ({roomTarget.target_storage_type} target): <strong>{sp.storageStatus}</strong>
                </div>
              );
            })()}
            {isAdmin && isBoardItem(selectedItem) && (
              <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                {selectedItem.is_issued ? (
                  <button type="button" onClick={() => handleReturnBoard(selectedItem)} style={{ flex: 1, padding: '6px 10px', borderRadius: 6, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                    Return Board
                  </button>
                ) : (
                  <button type="button" onClick={() => { setIssueTarget(selectedItem); setIssueError(''); }} style={{ flex: 1, padding: '6px 10px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                    Issue Board
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Physical Equipment Table */}
      <div style={{ border: '1px solid #cbd5e1', borderRadius: 10, background: '#ffffff', overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          <strong style={{ fontSize: 13.5, color: '#0f172a' }}>Physical Equipment ({filteredEquipment.length})</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <input type="search" placeholder="Search..." value={eqSearch} onChange={(e) => setEqSearch(e.target.value)} style={{ padding: '5px 9px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }} />
            <select value={eqCatFilter} onChange={(e) => setEqCatFilter(e.target.value)} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}>
              <option value="all">All categories</option>
              {categoryChoices.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={eqStatusFilter} onChange={(e) => setEqStatusFilter(e.target.value)} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}>
              <option value="all">All statuses</option>
              <option value="Active">Active</option>
              <option value="Maintenance">Maintenance</option>
              <option value="Faulty">Faulty</option>
              <option value="Inactive">Inactive</option>
            </select>
            <button type="button" onClick={() => downloadCsv(`${roomCode}-equipment.csv`, ['Asset code', 'Name', 'Category', 'Brand', 'Model', 'Status', 'On loan'], filteredEquipment.map((i) => [i.asset_code, i.equipment_name, i.category, i.brand || '', i.model || '', i.status, i.is_issued ? 'Yes' : 'No']))} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              Export CSV
            </button>
            {isAdmin && (
              <button type="button" onClick={() => { setEqFormError(''); setShowAddEq(true); }} style={{ padding: '5px 11px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                + Add equipment
              </button>
            )}
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#334155' }}>
                <th style={{ padding: '7px 10px' }}>Asset code</th>
                <th style={{ padding: '7px 10px' }}>Name</th>
                <th style={{ padding: '7px 10px' }}>Category</th>
                <th style={{ padding: '7px 10px' }}>Brand</th>
                <th style={{ padding: '7px 10px' }}>Model</th>
                <th style={{ padding: '7px 10px' }}>Status</th>
                {isAdmin && <th style={{ padding: '7px 10px' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filteredEquipment.map((item) => (
                <tr key={item.id} style={{ borderTop: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '7px 10px', fontWeight: 600 }}>{item.asset_code}</td>
                  <td style={{ padding: '7px 10px' }}>{item.equipment_name}</td>
                  <td style={{ padding: '7px 10px' }}>{item.category}</td>
                  <td style={{ padding: '7px 10px' }}>{item.brand || '—'}</td>
                  <td style={{ padding: '7px 10px' }}>{item.model || '—'}</td>
                  <td style={{ padding: '7px 10px' }}>{item.status}{item.is_issued ? ' (Issued)' : ''}</td>
                  {isAdmin && (
                    <td style={{ padding: '7px 10px' }}>
                      {isBoardItem(item) ? (
                        item.is_issued ? (
                          <button type="button" onClick={() => handleReturnBoard(item)} style={{ padding: '3px 8px', borderRadius: 5, border: 'none', background: '#16a34a', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>Return</button>
                        ) : (
                          <button type="button" onClick={() => { setIssueTarget(item); setIssueError(''); }} style={{ padding: '3px 8px', borderRadius: 5, border: 'none', background: '#0284c7', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>Issue</button>
                        )
                      ) : '—'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Software Licences Table */}
      <div style={{ border: '1px solid #cbd5e1', borderRadius: 10, background: '#ffffff', overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          <strong style={{ fontSize: 13.5, color: '#0f172a' }}>EDA Software Licences ({filteredLicenses.length})</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <input type="search" placeholder="Search tools..." value={licSearch} onChange={(e) => setLicSearch(e.target.value)} style={{ padding: '5px 9px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }} />
            <button type="button" onClick={() => downloadCsv(`${roomCode}-licenses.csv`, ['Tool', 'Vendor', 'Type', 'Seats', 'Expiry date', 'Status (IST)'], filteredLicenses.map((l) => [l.tool_name, l.vendor || '', l.license_type || '', l.seats ?? '', l.expiry_date || '', l.status]))} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              Export CSV
            </button>
            {isAdmin && (
              <button type="button" onClick={() => { setEditingLic(null); setLicFormError(''); setLicForm({ tool_name: 'Vivado', vendor: '', license_type: '', seats: '', expiry_date: '', notes: '' }); setShowLicModal(true); }} style={{ padding: '5px 11px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                + Add licence
              </button>
            )}
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#334155' }}>
                <th style={{ padding: '7px 10px' }}>Tool</th>
                <th style={{ padding: '7px 10px' }}>Vendor</th>
                <th style={{ padding: '7px 10px' }}>Seats</th>
                <th style={{ padding: '7px 10px' }}>Expiry date</th>
                <th style={{ padding: '7px 10px' }}>Status (IST)</th>
                {isAdmin && <th style={{ padding: '7px 10px' }}>Edit</th>}
              </tr>
            </thead>
            <tbody>
              {filteredLicenses.length === 0 ? (
                <tr><td colSpan={isAdmin ? 6 : 5} style={{ padding: 14, textAlign: 'center', color: '#64748b' }}>No software licences recorded yet.</td></tr>
              ) : filteredLicenses.map((l) => (
                <tr key={l.id} style={{ borderTop: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '7px 10px', fontWeight: 600 }}>{l.tool_name}</td>
                  <td style={{ padding: '7px 10px' }}>{l.vendor || '—'}</td>
                  <td style={{ padding: '7px 10px' }}>{l.seats === null || l.seats === undefined ? 'Not recorded' : l.seats}</td>
                  <td style={{ padding: '7px 10px' }}>{l.expiry_date || 'Not recorded'}</td>
                  <td style={{ padding: '7px 10px', fontWeight: 600, color: l.status === 'Active' ? '#166534' : l.status === 'Expired' ? '#991b1b' : '#64748b' }}>{l.status}</td>
                  {isAdmin && (
                    <td style={{ padding: '7px 10px' }}>
                      <button type="button" onClick={() => { setEditingLic(l); setLicFormError(''); setLicForm({ tool_name: l.tool_name, vendor: l.vendor || '', license_type: l.license_type || '', seats: l.seats === null ? '' : String(l.seats), expiry_date: l.expiry_date || '', notes: l.notes || '' }); setShowLicModal(true); }} style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #cbd5e1', background: '#fff', fontSize: 11, cursor: 'pointer' }}>Edit</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin-only Loan History */}
      {isAdmin && (
        <div style={{ border: '1px solid #cbd5e1', borderRadius: 10, background: '#ffffff', overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
            <strong style={{ fontSize: 13.5, color: '#0f172a' }}>Board Loan History — Admin Only ({loans.length})</strong>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#334155' }}>
                  <th style={{ padding: '7px 10px' }}>Asset</th>
                  <th style={{ padding: '7px 10px' }}>Borrower</th>
                  <th style={{ padding: '7px 10px' }}>Issued at</th>
                  <th style={{ padding: '7px 10px' }}>Returned at</th>
                  <th style={{ padding: '7px 10px' }}>Status</th>
                  <th style={{ padding: '7px 10px' }}>By</th>
                </tr>
              </thead>
              <tbody>
                {loans.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: 14, textAlign: 'center', color: '#64748b' }}>No loan history recorded yet.</td></tr>
                ) : loans.map((ln) => (
                  <tr key={ln.id} style={{ borderTop: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '7px 10px', fontWeight: 600 }}>{ln.asset_code}</td>
                    <td style={{ padding: '7px 10px' }}>{ln.issued_to}</td>
                    <td style={{ padding: '7px 10px' }}>{ln.issued_at || '—'}</td>
                    <td style={{ padding: '7px 10px' }}>{ln.returned_at || '—'}</td>
                    <td style={{ padding: '7px 10px' }}>{ln.status}</td>
                    <td style={{ padding: '7px 10px' }}>{ln.performed_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Equipment Modal (room preselected; category excludes Computer) */}
      {showAddEq && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1250, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleSaveEquipment} style={{ width: 'min(480px, 100%)', background: '#fff', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>Add VLSI Equipment — {roomName}</strong>
            {eqFormError && <div style={{ color: '#991b1b', background: '#fef2f2', padding: 7, borderRadius: 6, fontSize: 12 }}>{eqFormError}</div>}
            <input required placeholder="Asset code *" value={eqForm.asset_code} onChange={(e) => setEqForm({ ...eqForm, asset_code: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <input required placeholder="Equipment name *" value={eqForm.equipment_name} onChange={(e) => setEqForm({ ...eqForm, equipment_name: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <select value={eqForm.category} onChange={(e) => { const c = e.target.value; setEqForm({ ...eqForm, category: c, model: (MODEL_SUGGESTIONS[c] || [])[0] || '' }); }} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }}>
              {CATEGORY_OPTIONS.map((o) => <option key={o.category} value={o.category}>{o.group} — {o.category}</option>)}
            </select>
            <input placeholder="Brand" value={eqForm.brand} onChange={(e) => setEqForm({ ...eqForm, brand: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <input list="vlsi-model-opts" placeholder="Model (e.g. Basys 3, Nexys, Zybo)" value={eqForm.model} onChange={(e) => setEqForm({ ...eqForm, model: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <datalist id="vlsi-model-opts">{(MODEL_SUGGESTIONS[eqForm.category] || []).map((m) => <option key={m} value={m} />)}</datalist>
            <select value={eqForm.status} onChange={(e) => setEqForm({ ...eqForm, status: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }}>
              <option value="Active">Active</option>
              <option value="Maintenance">Maintenance</option>
              <option value="Faulty">Faulty</option>
              <option value="Inactive">Inactive</option>
            </select>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setShowAddEq(false)} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff' }}>Cancel</button>
              <button type="submit" style={{ padding: '6px 12px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700 }}>Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Issue Board Modal */}
      {issueTarget && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1250, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleIssueBoard} style={{ width: 'min(420px, 100%)', background: '#fff', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>Issue Board — {issueTarget.asset_code}</strong>
            {issueError && <div style={{ color: '#991b1b', background: '#fef2f2', padding: 7, borderRadius: 6, fontSize: 12 }}>{issueError}</div>}
            <input required placeholder="Borrower name / ID *" value={issueForm.issued_to} onChange={(e) => setIssueForm({ ...issueForm, issued_to: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <input placeholder="Purpose" value={issueForm.purpose} onChange={(e) => setIssueForm({ ...issueForm, purpose: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setIssueTarget(null)} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff' }}>Cancel</button>
              <button type="submit" style={{ padding: '6px 12px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700 }}>Issue</button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Software Licence Modal (no stored status field) */}
      {showLicModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1250, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleSaveLicense} style={{ width: 'min(440px, 100%)', background: '#fff', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>{editingLic ? 'Edit Software Licence' : 'Add Software Licence'}</strong>
            {licFormError && <div style={{ color: '#991b1b', background: '#fef2f2', padding: 7, borderRadius: 6, fontSize: 12 }}>{licFormError}</div>}
            <input required list="vlsi-tool-opts" placeholder="Tool name *" value={licForm.tool_name} onChange={(e) => setLicForm({ ...licForm, tool_name: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <datalist id="vlsi-tool-opts">{SOFTWARE_TOOL_SUGGESTIONS.map((t) => <option key={t} value={t} />)}</datalist>
            <input placeholder="Vendor" value={licForm.vendor} onChange={(e) => setLicForm({ ...licForm, vendor: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <input type="number" min="0" placeholder="Seats (leave empty if not recorded)" value={licForm.seats} onChange={(e) => setLicForm({ ...licForm, seats: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <input type="date" value={licForm.expiry_date} onChange={(e) => setLicForm({ ...licForm, expiry_date: e.target.value })} style={{ padding: 7, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setShowLicModal(false)} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff' }}>Cancel</button>
              <button type="submit" style={{ padding: '6px 12px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700 }}>Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
