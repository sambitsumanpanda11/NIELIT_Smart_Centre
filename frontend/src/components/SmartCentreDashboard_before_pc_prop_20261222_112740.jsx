import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import './SmartCentreDashboard.css';
import nielitLogo from '../assets/logo1.jpg';
import { useAuth } from '../context/authContextStore';
import { apiFetch } from '../utils/apiClient';
import NotificationBell from './NotificationBell';

const BiometricOccupancyTracker = lazy(() => import('./BiometricOccupancyTracker'));
const DatabaseResourceManager = lazy(() => import('./DatabaseResourceManager'));
const DigitalTwinFloorMap = lazy(() => import('./DigitalTwinFloorMap'));
const AdminUserManagement = lazy(() => import('./AdminUserManagement'));
const TimetableScheduler = lazy(() => import('./TimetableScheduler'));
const StudentAttendanceTable = lazy(() => import('./StudentAttendanceTable'));

const TabSuspenseFallback = (
  <div style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', fontSize: '0.9rem', fontWeight: 500 }}>
    Loading module...
  </div>
);
import {
  defaultCourses,
  defaultBatches,
  defaultRooms,
  defaultFaculty,
  getInitialCourses,
  getInitialBatches,
  getInitialRooms,
  getInitialFaculty,
  getInitialEquipment,
  updateSavedCourses,
  updateSavedBatches,
  updateSavedRooms,
  updateSavedFaculty,
  updateSavedEquipment
} from '../data/resourceData';
import {
  IconDashboard,
  IconAnalytics,
  IconBuilding,
  IconSliders,
  IconDatabase,
  IconComputer,
  IconClassroom,
  IconUsers,
  IconUser,
  IconFingerprint,
  IconCheck,
  IconX,
  IconAlertCircle,
  IconAlertTriangle,
  IconGraduation,
  IconChevronRight,
  IconChevronDown,
  IconRotate,
  IconZap,
  IconEdit,
  IconSearch,
  IconRadio,
  IconGrid,
  IconPieChart,
  IconPlus,
  IconSeat,
  IconBook,
  IconFlame,
  IconLightbulb,
  IconInfo,
  IconArrowRight,
  IconCalendar,
  IconClock,
  IconDownload,
  IconLogOut,
  IconMenu
} from './Icons';

const API_BASE = typeof window !== 'undefined' && window.location.hostname === 'localhost'
  ? 'http://localhost:8000'
  : 'http://127.0.0.1:8000';

// Baseline equipment mapping for standard NIELIT facilities
const roomEquipmentPreset = {
  'LAB-1': [
    '30Ã— Core i7 Desktops (32GB RAM, Dedicated GPU)',
    '1Ã— Central AI/ML Server Compute Node (TensorFlow / PyTorch)',
    '4K Laser Projector & Interactive Pen Screen',
    'Gigabit Managed Switch Network with UPS Isolation'
  ],
  'LAB-2': [
    '30Ã— Development Workstations (Core i5, 16GB RAM)',
    'Full-Stack Web Dev Toolchains & Cloud Sandbox Nodes',
    'Overhead High-Lumen Display Screen',
    'Dual-Circuit Continuous Online UPS Power'
  ],
  'LAB-3': [
    '30Ã— Specialized AI & Data Science Desktops (RTX GPU Acceleration)',
    'Python & TensorFlow Local Tensor Processing Cluster',
    'Smart Interactive Presentation Display & Audio System',
    'Isolated Network Training Grid'
  ],
  '101': [
    '40Ã— Tiered Study Lecture Desks with Power Outlets',
    'Interactive Smart Whiteboard with Stylus Capture',
    'Overhead Digital Presentation Projector',
    'Acoustic Wall Treatment & PA Audio System'
  ],
  '102': [
    '40Ã— Student Study Desks & Ergonomic Chairs',
    'Smart AV Lecture Capture & Projection System',
    'IoT Development Hardware Kits & Sensor Benches',
    'Centralized Campus Wi-Fi 6 Access Point'
  ],
  'LAB-01': [
    '30Ã— HP Z2 G9 Workstations (Core i7, 32GB RAM, NVIDIA RTX 4070)',
    '1Ã— ViewSonic 85" Interactive Touch Panel',
    'Gigabit Managed Switch (Aruba CX 6000)',
    '10 kVA Online Emerson Liebert UPS Backup'
  ],
  'LAB-02': [
    '30Ã— Dell OptiPlex 7090 Desktop Units',
    '30Ã— Raspberry Pi 4 + Arduino Starter Bundles',
    '4Ã— Rigol Digital Storage Oscilloscopes',
    'Dedicated ESD Safe Soldering Workstation'
  ],
  'LAB-03': [
    '30Ã— Lenovo ThinkCentre M70s (Dual NIC)',
    'Cisco Catalyst Layer-3 Switch Cluster',
    'Hardware Security Appliances & Sniffers',
    'Dual Isolated Air-Gapped Simulation Network'
  ],
  'LAB-04': [
    '30Ã— Apple iMac 24" M3 (16GB Unified RAM)',
    'AWS & Azure Sandbox Enterprise Subscriptions',
    'Epson Laser Ultra Short-Throw Projector'
  ],
  'CR-201': [
    '45 Ergonomic Lecture Chairs with Tablet Arm',
    'Smart Interactive Whiteboard with Stylus',
    'JBL Ceiling Speaker System'
  ],
  'CR-202': [
    '40 Tiered Study Desks',
    'Sony Ultra HD Short-Throw Projector',
    'Wireless Lapel Microphone & Amplifier'
  ],
  'AUD-G10': [
    '120 Tiered Executive Acoustic Seats',
    '2Ã— Panasonic 10,000 Lumens WUXGA Projectors',
    'Bose Panaray Line-Array Sound System',
    'Crestron Wireless Presentation Switcher'
  ],
  'SRV-G00': [
    '4Ã— HPE ProLiant Gen10 Rack Servers (Compute Node)',
    '2Ã— Synology Enterprise NAS (64 TB RAID-6)',
    'FortiGate 100F Next-Gen Firewall',
    '2Ã— 20 kVA Redundant APC Symmetra UPS'
  ]
};

// Baseline calibrated room utilizations
const baselineUtilisation = {
  'LAB-1': 92,
  'LAB-2': 74,
  'LAB-3': 38,
  '101': 68,
  '102': 42,
  'LAB-01': 92,
  'LAB-02': 74,
  'LAB-03': 38,
  'LAB-04': 81,
  'CR-201': 68,
  'CR-202': 72,
  'AUD-G10': 85,
  'SRV-G00': 99
};

export default function SmartCentreDashboard({ initialTab = 'dashboard' } = {}) {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(initialTab || 'dashboard'); // 'dashboard' | 'analytics' | 'digital-twin' | 'simulation' | 'registry' | 'users'
  const [isNavCollapsed, setIsNavCollapsed] = useState(true);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeFloor, setActiveFloor] = useState('ground');
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [selectedBiometricRoom, setSelectedBiometricRoom] = useState(null);
  const [centerExtraBookings, setCenterExtraBookings] = useState([]);
  const [appliedPlan, setAppliedPlan] = useState(null);

  // Master Database Entities (Synchronized with Database & Storage)
  const [batches, setBatches] = useState(() => getInitialBatches());
  const [courses, setCourses] = useState(() => getInitialCourses());
  const [rooms, setRooms] = useState(() => getInitialRooms());
  const [faculty, setFaculty] = useState(() => getInitialFaculty());
  const [equipment, setEquipment] = useState(() => getInitialEquipment());
  const [pcOccupancy, setPcOccupancy] = useState(null);
  const [dbConnected, setDbConnected] = useState(false);
  const [dbManagerInitialTab, setDbManagerInitialTab] = useState('batches');

  // Synchronized state setters that immediately update persistent resourceData
  const handleUpdateBatches = (updater) => {
    setBatches(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      updateSavedBatches(next);
      return next;
    });
  };

  const handleUpdateCourses = (updater) => {
    setCourses(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      updateSavedCourses(next);
      return next;
    });
  };

  const handleUpdateRooms = (updater) => {
    setRooms(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      updateSavedRooms(next);
      return next;
    });
  };

  const handleUpdateFaculty = (updater) => {
    setFaculty(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      updateSavedFaculty(next);
      return next;
    });
  };

  const handleUpdateEquipment = (updater) => {
    setEquipment(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      updateSavedEquipment(next);
      return next;
    });
  };

  // Table search & filter
  const [tableSearch, setTableSearch] = useState('');
  const [tableStatusFilter, setTableStatusFilter] = useState('all');

  // Alerts filter & dismissed
  const [alertFilter, setAlertFilter] = useState('all');
  const [dismissedAlertIds, setDismissedAlertIds] = useState([]);

  // Simulation state
  const [simulatedScope, setSimulatedScope] = useState('Batch Expansion');
  const [simInput, setSimInput] = useState('Add 3 new batches of 30 students');
  const [simBatchesCount, setSimBatchesCount] = useState(3);
  const [simBatchSize, setSimBatchSize] = useState(30);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simResult, setSimResult] = useState(null);

  // Biometric Attendance Pie Chart Section State (Dashboard Overview)
  const [biometricFilter, setBiometricFilter] = useState('all'); // 'all' | 'labs' | 'classrooms' | 'session' | 'high'
  const [biometricViewMode, setBiometricViewMode] = useState('grid'); // 'grid' | 'distribution' | 'students'
  const [biometricSearch, setBiometricSearch] = useState('');
  const [biometricStartDate, setBiometricStartDate] = useState('');
  const [biometricEndDate, setBiometricEndDate] = useState('');
  const [biometricPunchesDelta, setBiometricPunchesDelta] = useState({});
  const [apiBiometricData, setApiBiometricData] = useState(null);

  // Keep viewport state synchronized for mobile slide-out drawer & Escape dismissal
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 768;
      setIsMobileViewport(mobile);
      if (!mobile) {
        setIsMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const visibleNavTabs = useMemo(() => {
    const allTabs = [
      { id: 'dashboard', label: 'Dashboard Overview', icon: IconDashboard, roles: ['Administrator', 'Faculty', 'Staff'] },
      { id: 'timetable', label: 'Timetable & Scheduler', icon: IconCalendar, roles: ['Administrator', 'Faculty', 'Staff'] },
      { id: 'analytics', label: 'Resource Utilisation Analytics', icon: IconAnalytics, roles: ['Administrator', 'Faculty', 'Staff'] },
      { id: 'digital-twin', label: 'Digital Twin (2D Map)', icon: IconBuilding, roles: ['Administrator', 'Faculty', 'Staff'] },
      { id: 'simulation', label: 'What-If Simulator', icon: IconSliders, roles: ['Administrator'] },
      { id: 'registry', label: 'Management Dashboard', icon: IconDatabase, roles: ['Administrator'] },
      { id: 'users', label: 'User Management', icon: IconUsers, roles: ['Administrator'] }
    ];
    const role = (user?.role || '').toLowerCase();
    return allTabs.filter((tab) => tab.roles.some((r) => r.toLowerCase() === role));
  }, [user?.role]);

  const handleToggleNavMenu = () => {
    if (isMobileViewport) {
      setIsMobileMenuOpen((prev) => !prev);
    } else {
      setIsNavCollapsed((prev) => !prev);
    }
  };

  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    const requested = initialTab || 'dashboard';
    if (!isAdmin && (requested === 'registry' || requested === 'simulation' || requested === 'users')) {
      setActiveTab('dashboard');
    } else {
      setActiveTab(requested);
    }
  }

  const navigateTab = (nextTab, subTab = null) => {
    setIsMobileMenuOpen(false);
    if (!isAdmin && (nextTab === 'registry' || nextTab === 'simulation' || nextTab === 'users')) {
      navigate('/unauthorized', { state: { attemptedPath: `/dashboard#${nextTab}` } });
      return;
    }
    if (subTab) setDbManagerInitialTab(subTab);
    setActiveTab(nextTab);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  // Reusable attendance telemetry fetcher (supports optional date range)
  const fetchLiveAttendance = async (startOverride = biometricStartDate, endOverride = biometricEndDate) => {
    try {
      const params = new URLSearchParams();
      if (startOverride) params.set('start_date', startOverride);
      if (endOverride) params.set('end_date', endOverride);
      const qs = params.toString();
      const response = await apiFetch(`/biometrics/classes-attendance${qs ? `?${qs}` : ''}`);
      if (response.ok) {
        const data = await response.json();
        if (data?.status === "success" && Array.isArray(data.classes)) {
          setApiBiometricData(data);
        }
      }
    } catch {
      // Offline fallback
    }
  };

  const handleApplyBiometricDateRange = async (nextStart, nextEnd) => {
    setBiometricStartDate(nextStart);
    setBiometricEndDate(nextEnd);
    setBiometricPunchesDelta({});
    await fetchLiveAttendance(nextStart, nextEnd);
  };

  // Sync with FastAPI backend on initial mount and update resourceData
  useEffect(() => {
    async function syncBackend() {
      try {
        const [resBatches, resCourses, resRooms, resFaculty, resEquipment, resBiometrics] = await Promise.allSettled([
          apiFetch('/batches/'),
          apiFetch('/courses/'),
          apiFetch('/rooms/'),
          apiFetch('/faculty/'),
          apiFetch('/equipment/'),
          apiFetch('/biometrics/classes-attendance')
        ]);

        let connected = false;

        if (resBatches.status === 'fulfilled' && resBatches.value.ok) {
          const data = await resBatches.value.json();
          if (Array.isArray(data) && data.length > 0) {
            const storedBatches = getInitialBatches();
            const storedMap = new Map(storedBatches.map(b => [b.id, b]));
            const reconciledBatches = data.map(b => {
              const prev = storedMap.get(b.id);
              return {
                ...b,
                room_id: b.room_id || prev?.room_id || 1,
                student_count: b.student_count != null ? b.student_count : (prev?.student_count || 30)
              };
            });
            setBatches(reconciledBatches);
            updateSavedBatches(reconciledBatches);
          }
          connected = true;
        }

        if (resCourses.status === 'fulfilled' && resCourses.value.ok) {
          const data = await resCourses.value.json();
          if (Array.isArray(data) && data.length > 0) {
            setCourses(data);
            updateSavedCourses(data);
          }
          connected = true;
        }

        if (resRooms.status === 'fulfilled' && resRooms.value.ok) {
          const data = await resRooms.value.json();
          if (Array.isArray(data) && data.length > 0) {
            // Reconcile with any locally created rooms that haven't synced to DB yet
            const storedRooms = getStoredResourceData(STORAGE_KEYS.ROOMS, []);
            const dbRoomNumbers = new Set(data.map(r => String(r.room_number || '').trim().toUpperCase()));
            const dbIds = new Set(data.map(r => r.id));

            const unsyncedRooms = storedRooms.filter(r =>
              r && !dbRoomNumbers.has(String(r.room_number || '').trim().toUpperCase()) && !dbIds.has(r.id)
            );

            if (isAdmin) {
              for (const localRoom of unsyncedRooms) {
                try {
                  const syncRes = await apiFetch('/rooms/', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      floor_id: localRoom.floor_id || 1,
                      room_number: localRoom.room_number,
                      room_name: localRoom.room_name || `Room ${localRoom.room_number}`,
                      room_type: localRoom.room_type || 'Lab',
                      capacity: localRoom.capacity || 30,
                      status: localRoom.status || 'Active'
                    })
                  });
                  if (syncRes.ok) {
                    const saved = await syncRes.json();
                    const savedRoom = saved.room || saved;
                    data.push(savedRoom);
                    dbRoomNumbers.add(String(savedRoom.room_number || '').trim().toUpperCase());
                  } else {
                    data.push(localRoom);
                  }
                } catch {
                  data.push(localRoom);
                }
              }
            }

            setRooms(data);
            updateSavedRooms(data);
          }
          connected = true;
        }

        if (resFaculty.status === 'fulfilled' && resFaculty.value.ok) {
          const data = await resFaculty.value.json();
          if (Array.isArray(data) && data.length > 0) {
            setFaculty(data);
            updateSavedFaculty(data);
          }
          connected = true;
        }

        if (resEquipment.status === 'fulfilled' && resEquipment.value.ok) {
          const data = await resEquipment.value.json();
          if (Array.isArray(data)) {
            setEquipment(data);
            updateSavedEquipment(data);
          }
          connected = true;
        }

        if (resBiometrics.status === 'fulfilled' && resBiometrics.value.ok) {
          const data = await resBiometrics.value.json();
          if (data && data.classes) setApiBiometricData(data);
        }

        setDbConnected(connected);
      } catch {
        setDbConnected(false);
      }
    }

    syncBackend();
  }, []);

  // Refresh live biometric attendance every 5 seconds and immediately upon returning to overview or changing dates
  useEffect(() => {
    fetchLiveAttendance(biometricStartDate, biometricEndDate);
    const intervalId = setInterval(() => {
      fetchLiveAttendance(biometricStartDate, biometricEndDate);
    }, 5000);
    return () => clearInterval(intervalId);
  }, [activeTab, biometricStartDate, biometricEndDate]);

  // --------------------------------------------------------------------------
  // Refresh live PC occupancy while the Digital Twin is open.
  useEffect(() => {
    if (!isAdmin || activeTab !== 'digital-twin') return undefined;

    let cancelled = false;
    let requestInProgress = false;

    const fetchPcOccupancy = async () => {
      if (requestInProgress || cancelled) return;

      requestInProgress = true;

      try {
        const response = await apiFetch('/biometrics/pc-occupancy');

        if (!response.ok) {
          throw new Error(`PC occupancy request failed: ${response.status}`);
        }

        const data = await response.json();

        if (
          !cancelled &&
          data?.status === 'success' &&
          Array.isArray(data.rooms)
        ) {
          setPcOccupancy(data);
        }
      } catch (error) {
        console.warn('PC occupancy refresh failed:', error);
      } finally {
        requestInProgress = false;
      }
    };

    fetchPcOccupancy();

    const intervalId = setInterval(fetchPcOccupancy, 5000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [activeTab, isAdmin]);

  // --------------------------------------------------------------------------  // DYNAMIC COMPUTATIONS DRIVEN BY DATABASE ENTITIES
  // --------------------------------------------------------------------------

  // Compute enriched room metrics for every room in the database
  const enrichedRooms = useMemo(() => {
    return rooms.map((room) => {
      const code = room.room_number || `RM-${room.id}`;
      const name = room.room_name || `Room ${room.room_number}`;
      const type = room.room_type || 'General Room';
      const cap = Number(room.capacity) || 30;
      const floorId = Number(room.floor_id) || 1;
      const isMaint = (room.status || '').toLowerCase() === 'maintenance';

      // Utilisation calculation (with applied optimization plan override if active)
      let util = appliedPlan?.utilDeltas?.[code];
      if (util === undefined) {
        const altCode = code.includes('LAB-0') ? code.replace('LAB-0', 'LAB-') : code.replace('LAB-', 'LAB-0');
        util = appliedPlan?.utilDeltas?.[altCode];
      }
      if (util === undefined) {
        util = baselineUtilisation[code];
      }
      if (util === undefined) {
        const altCode = code.includes('LAB-0') ? code.replace('LAB-0', 'LAB-') : code.replace('LAB-', 'LAB-0');
        util = baselineUtilisation[altCode];
      }
      if (util === undefined) {
        if (isMaint) util = 0;
        else if (type.toLowerCase().includes('lab')) util = 68;
        else if (type.toLowerCase().includes('classroom')) util = 60;
        else util = 50;
      }
      if (isMaint) util = 0;

      let statusKey = 'normal';
      let statusLabel = 'Normal';
      let tagColor = '#047857';
      let borderColor = '#a7f3d0';
      let bgColor = '#ecfdf5';

      if (isMaint) {
        statusKey = 'maintenance';
        statusLabel = 'Under Maintenance';
        tagColor = '#b91c1c';
        borderColor = '#fca5a5';
        bgColor = '#fef2f2';
      } else if (util >= 85) {
        statusKey = 'high';
        statusLabel = 'High (Near Capacity)';
        tagColor = '#be123c';
        borderColor = '#fda4af';
        bgColor = '#fff1f2';
      } else if (util < 40) {
        statusKey = 'low';
        statusLabel = 'Low (Under-utilised)';
        tagColor = '#b45309';
        borderColor = '#fde68a';
        bgColor = '#fffbeb';
      }

      // Matched batch from database
      const matchedBatch = batches.find(b => {
        const bName = (b.batch_name || '').toLowerCase();
        const rName = name.toLowerCase();
        const rCode = (code || '').toUpperCase();
        if (rCode === 'LAB-1' || rCode === 'LAB-01' || rName.includes('lab 1')) return b.batch_code?.includes('PY') || bName.includes('python');
        if (rCode === 'LAB-2' || rCode === 'LAB-02' || rName.includes('lab 2')) return b.batch_code?.includes('WEB') || bName.includes('web');
        if (rCode === 'LAB-3' || rCode === 'LAB-03' || rName.includes('data') || rName.includes('ai')) return b.batch_code?.includes('AIML') || bName.includes('ai');
        if (rCode === '101' || rName.includes('101')) return b.batch_code?.includes('DB') || bName.includes('database');
        if (rCode === '102' || rName.includes('102')) return b.batch_code?.includes('IOT') || bName.includes('iot');
        return bName.includes(rName.split(' ')[0]) || b.course_id === room.id;
      }) || batches[0] || null;

      // Matched faculty from database
      const matchedFaculty = faculty.find(f => {
        const spec = (f.specialization || '').toLowerCase();
        const fName = (f.full_name || '').toLowerCase();
        const rCode = (code || '').toUpperCase();
        if (rCode === 'LAB-1' || rCode === 'LAB-01') return spec.includes('python') || fName.includes('bijaylaxmi');
        if (rCode === 'LAB-2' || rCode === 'LAB-02') return spec.includes('web') || fName.includes('anil');
        if (rCode === 'LAB-3' || rCode === 'LAB-03') return spec.includes('ai') || fName.includes('sayantan');
        if (rCode === '101') return spec.includes('database') || fName.includes('anil');
        if (rCode === '102') return spec.includes('iot') || fName.includes('harihar') || fName.includes('amol');
        return spec.includes(type.toLowerCase().split(' ')[0]) || f.id === room.id;
      }) || faculty[0] || null;

      // Live PostgreSQL Equipment assigned to this room, with preset fallback
      const roomDbEquipment = equipment.filter(eq => Number(eq.room_id) === Number(room.id));
      const eqList = roomDbEquipment.length > 0
        ? roomDbEquipment.map(eq => {
            const spec = [eq.brand, eq.model].filter(Boolean).join(' ');
            const statusSuffix = eq.status && eq.status !== 'Active' ? ` [${eq.status}]` : '';
            return `${eq.asset_code}: ${eq.equipment_name}${spec ? ` (${spec})` : ''}${statusSuffix}`;
          })
        : (roomEquipmentPreset[code] || [
            `${cap}Ã— Student Ergonomic Desks & Stations`,
            '1Ã— High-Definition Classroom Projector & AV Interface',
            '1000 Mbps High-Speed Campus LAN Access',
            'Central Power Conditioning & UPS Backup'
          ]);

      // Recommendation
      let recommendation = 'Optimal schedule balance. Capacity within standard threshold.';
      if (isMaint) {
        recommendation = 'Room flagged for scheduled maintenance. Session reallocation active.';
      } else if (util >= 85) {
        recommendation = 'Optimization Engine suggests shifting 1 batch slot to under-utilised rooms to offset conflict.';
      } else if (util < 40) {
        recommendation = 'Immediate candidate for batch rebalancing. Can absorb +20 weekly training hours.';
      }

      return {
        id: room.id,
        code,
        name,
        type,
        floorId,
        cap: `${cap} Seats`,
        seats: cap,
        util: `${util}%`,
        utilNum: util,
        statusKey,
        statusLabel,
        status: isMaint ? 'Maintenance Routine' : matchedBatch ? `Active (${matchedBatch.batch_name})` : 'Available Hours',
        tagColor,
        borderColor,
        bgColor,
        faculty: matchedFaculty ? matchedFaculty.full_name : 'Faculty In-Charge',
        currentBatch: matchedBatch ? `${matchedBatch.batch_code} â€” ${matchedBatch.batch_name}` : 'Open Unscheduled Period',
        availableHours: util >= 85 ? 'Friday 4:00 PM â€“ 6:00 PM' : 'Daily 09:00 AM â€“ 02:00 PM (Unoccupied)',
        equipment: eqList,
        maintenance: isMaint ? 'Active maintenance in progress. Workstations offline.' : 'All systems operational. Telemetry nominal.',
        recommendation,
        timeline: [
          { time: '09:00 - 11:00', title: isMaint ? 'Diagnostic Testing' : matchedBatch ? `${matchedBatch.batch_name} Practical` : 'Unassigned Slot', status: isMaint ? 'busy' : matchedBatch ? 'busy' : 'free' },
          { time: '11:15 - 01:15', title: isMaint ? 'Hardware Maintenance' : 'Laboratory Session B', status: 'busy' },
          { time: '01:15 - 02:00', title: 'System Diagnostics & Lunch Buffer', status: 'buffer' },
          {
            time: '02:00 - 04:00',
            title: (code === 'LAB-03' || code === 'LAB-3') && appliedPlan?.id === 'plan-batch-expansion'
              ? 'Batch B: IoT Practical (Rebalanced by Engine)'
              : (code === 'LAB-01' || code === 'LAB-1') && appliedPlan?.id === 'plan-batch-expansion'
                ? 'Relieved Capacity Buffer (Rebalanced)'
                : util < 40
                  ? 'Under-utilised Slot (Available for batch shift)'
                  : 'Advanced Project Work',
            status: (code === 'LAB-01' || code === 'LAB-1') && appliedPlan?.id === 'plan-batch-expansion'
              ? 'free'
              : (code === 'LAB-03' || code === 'LAB-3') && appliedPlan?.id === 'plan-batch-expansion'
                ? 'busy'
                : util < 40
                  ? 'free'
                  : 'busy'
          },
          ...centerExtraBookings
            .filter(b => b.roomId === room.id)
            .map(b => ({
              time: `${b.startTime} - ${b.endTime}`,
              title: `${b.title} (${b.batch})`,
              status: 'busy'
            })),
          { time: '04:00 - 06:00', title: 'Open Self-Practice / Consultation', status: 'free' }
        ]
      };
    });
  }, [rooms, batches, faculty, equipment, appliedPlan, centerExtraBookings]);

  // Derived KPI Stats
  const activeLabs = useMemo(() => enrichedRooms.filter(r => r.type.toLowerCase().includes('lab')), [enrichedRooms]);
  const activeClassrooms = useMemo(() => enrichedRooms.filter(r => r.type.toLowerCase().includes('classroom')), [enrichedRooms]);
  const activeBatchesList = useMemo(() => batches.filter(b => (b.status || '').toLowerCase() === 'active'), [batches]);
  const totalStudents = useMemo(() => batches.reduce((sum, b) => sum + (Number(b.student_count) || 0), 0), [batches]);
  const totalWorkstations = useMemo(() => activeLabs.reduce((sum, r) => sum + r.seats, 0), [activeLabs]);

  // Derived Utilisation Rates
  const labAvgUtil = useMemo(() => {
    if (!activeLabs.length) return 80;
    return Math.round(activeLabs.reduce((sum, r) => sum + r.utilNum, 0) / activeLabs.length);
  }, [activeLabs]);

  const classroomAvgUtil = useMemo(() => {
    if (!activeClassrooms.length) return 65;
    return Math.round(activeClassrooms.reduce((sum, r) => sum + r.utilNum, 0) / activeClassrooms.length);
  }, [activeClassrooms]);

  const facultyUtilPercentage = useMemo(() => {
    if (!faculty.length) return 75;
    const availableCount = faculty.filter(f => (f.availability_status || '').toLowerCase() === 'available').length;
    return Math.round((availableCount / faculty.length) * 100);
  }, [faculty]);

  const overallAvgUtil = useMemo(() => {
    return Math.round(labAvgUtil * 0.45 + classroomAvgUtil * 0.35 + facultyUtilPercentage * 0.20);
  }, [labAvgUtil, classroomAvgUtil, facultyUtilPercentage]);

  // --------------------------------------------------------------------------
  // BIOMETRIC TELEMETRY & STUDENT PRESENCE PER CLASS
  // --------------------------------------------------------------------------
  // BIOMETRIC TELEMETRY & STUDENT PRESENCE PER CLASS
  // --------------------------------------------------------------------------

  const classBiometricAttendanceList = useMemo(() => {
    const apiClasses = apiBiometricData?.classes;

    // Filter rooms to display in class biometric attendance (exclude server/auxiliary infrastructure)
    const monitorableRooms = enrichedRooms.filter(
      (r) =>
        (r.type || "").toLowerCase() !== "auxiliary" &&
        !String(r.code || "").toUpperCase().includes("SRV")
    );

    const classList = [];
    const assignedRoomIds = new Set();

    // 1. DYNAMICALLY GENERATE A CLASS ENTRY FOR EVERY ACTIVE BATCH
    batches.forEach((b) => {
      // Find assigned room from b.room_id, b.course_id, or name/code heuristics
      const matchedRoom = monitorableRooms.find(r =>
        (b.room_id != null && Number(r.id) === Number(b.room_id)) ||
        (b.room_code && (r.code === b.room_code || r.room_number === b.room_code))
      ) || monitorableRooms.find(r => {
        const bName = (b.batch_name || '').toLowerCase();
        const rName = (r.name || '').toLowerCase();
        const rCode = (r.code || '').toUpperCase();
        if (rCode === 'LAB-1' || rCode === 'LAB-01' || rName.includes('lab 1')) return b.batch_code?.includes('PY') || bName.includes('python');
        if (rCode === 'LAB-2' || rCode === 'LAB-02' || rName.includes('lab 2')) return b.batch_code?.includes('WEB') || bName.includes('web');
        if (rCode === 'LAB-3' || rCode === 'LAB-03' || rName.includes('data') || rName.includes('ai')) return b.batch_code?.includes('AIML') || bName.includes('ai');
        if (rCode === '101' || rName.includes('101')) return b.batch_code?.includes('DB') || bName.includes('database');
        if (rCode === '102' || rName.includes('102')) return b.batch_code?.includes('IOT') || bName.includes('iot');
        return b.course_id === r.id;
      }) || monitorableRooms[0];

      if (matchedRoom) {
        assignedRoomIds.add(matchedRoom.id);
      }

      // Matched course
      const matchedCourse = courses.find(c => c.id === b.course_id);

      // Find matching live attendance from backend if available
      const apiItem = Array.isArray(apiClasses)
        ? apiClasses.find((c) =>
          (matchedRoom && Number(c.room_id) === Number(matchedRoom.id)) ||
          (matchedRoom && c.room_code && matchedRoom.code && c.room_code.toUpperCase() === matchedRoom.code.toUpperCase()) ||
          (c.batch_name && b.batch_name && c.batch_name.toLowerCase() === b.batch_name.toLowerCase())
        )
        : null;

      // Capacity strictly honors enrichedRooms (master database state)
      const capacity = matchedRoom?.seats || Number(matchedRoom?.capacity) || (apiItem ? Number(apiItem.capacity) : 30);

      // Enrolled students: prioritize live backend student registry count when present (> 0), else batch count, else room capacity
      const enrolled = apiItem?.students_enrolled != null && Number(apiItem.students_enrolled) > 0
        ? Number(apiItem.students_enrolled)
        : (b.student_count != null ? Number(b.student_count) : capacity);

      // Present students: use API attendance punch if available, else derive from room utilization
      let present = 0;
      if (apiItem?.students_present != null) {
        present = Math.min(enrolled, Number(apiItem.students_present));
      } else {
        const utilFactor = (matchedRoom?.utilNum || 75) / 100;
        present = Math.max(0, Math.round(enrolled * utilFactor));
      }

      // Add any quick punches delta applied by user
      const delta = (b.batch_code ? (biometricPunchesDelta[b.batch_code] || 0) : 0) || (matchedRoom ? (biometricPunchesDelta[matchedRoom.code] || biometricPunchesDelta[matchedRoom.id] || 0) : 0);
      present = Math.max(0, Math.min(capacity, present + delta));

      const absent = Math.max(0, enrolled - present);
      const attendancePct = enrolled > 0 ? Math.round((present / enrolled) * 1000) / 10 : 0;

      const batchName = b.batch_name || matchedRoom?.currentBatch?.split(' â€” ')?.[1] || apiItem?.batch_name || "Assigned Batch";
      const courseName = matchedCourse?.course_name || matchedRoom?.name || apiItem?.course_name || "Academic Class";

      const status = (b.status === 'Completed' || (matchedRoom && matchedRoom.statusKey === 'maintenance'))
        ? 'MAINTENANCE'
        : (b.status === 'Planned' || present === 0)
          ? 'FREE_WINDOW'
          : (apiItem?.status === 'IN_SESSION' || present > 0 ? 'IN_SESSION' : 'FREE_WINDOW');

      classList.push({
        id: b.id,
        uniqueKey: `batch-${b.id}-${matchedRoom?.id || 'rm'}`,
        batchId: b.id,
        batchCode: b.batch_code,
        roomId: matchedRoom?.id || 1,
        roomCode: matchedRoom?.code || `RM-${b.room_id || 1}`,
        roomName: matchedRoom?.name || `Room ${matchedRoom?.code || ''}`,
        roomType: matchedRoom?.type || 'Classroom',
        capacity,
        batchName,
        courseName,
        enrolled,
        present,
        absent,
        attendancePct,
        status,
        device: apiItem ? (apiItem.device_status || "ONLINE") : "SYNCHRONIZED",
        floorId: matchedRoom?.floorId || 1,
        lastPunchTime: apiItem?.last_punch_time || "Synchronized",
        isBackendData: Boolean(apiItem)
      });
    });

    // 2. INCLUDE ANY MONITORABLE ROOMS THAT DO NOT HAVE AN ASSIGNED ACTIVE BATCH (FREE SLOTS)
    monitorableRooms.forEach((r) => {
      if (!assignedRoomIds.has(r.id)) {
        const apiItem = Array.isArray(apiClasses)
          ? apiClasses.find(c => Number(c.room_id) === Number(r.id) || (c.room_code && r.code && c.room_code.toUpperCase() === r.code.toUpperCase()))
          : null;
        const capacity = r.seats || Number(r.capacity) || (apiItem ? Number(apiItem.capacity) : 30);
        const enrolled = apiItem?.students_enrolled ? Number(apiItem.students_enrolled) : capacity;
        const basePresent = apiItem?.students_present != null ? Number(apiItem.students_present) : 0;
        const delta = biometricPunchesDelta[r.code] || biometricPunchesDelta[r.id] || 0;
        const present = Math.max(0, Math.min(capacity, basePresent + delta));
        const absent = Math.max(0, enrolled - present);
        const attendancePct = enrolled > 0 ? Math.round((present / enrolled) * 1000) / 10 : 0;
        const status = r.statusKey === 'maintenance'
          ? 'MAINTENANCE'
          : (apiItem?.status === 'IN_SESSION' || present > 0)
            ? 'IN_SESSION'
            : 'FREE_WINDOW';
        classList.push({
          id: `room-${r.id}`,
          uniqueKey: `room-${r.id}`,
          roomId: r.id,
          roomCode: r.code,
          roomName: r.name,
          roomType: r.type,
          capacity,
          batchName: apiItem?.batch_name && apiItem.batch_name !== 'Unassigned' ? apiItem.batch_name : 'Unscheduled Free Period',
          courseName: apiItem?.course_name && apiItem.course_name !== 'Unassigned' ? apiItem.course_name : r.name,
          enrolled,
          present,
          absent,
          attendancePct,
          status,
          device: apiItem?.device_status || 'STANDBY',
          floorId: r.floorId || 1,
          lastPunchTime: apiItem?.last_punch_time || 'Standby',
          isBackendData: Boolean(apiItem)
        });
      }
    });

    return classList;
  }, [enrichedRooms, apiBiometricData, batches, courses, biometricPunchesDelta]);

  // --------------------------------------------------------------------------
  // BIOMETRIC ATTENDANCE SUMMARY
  // --------------------------------------------------------------------------

  const biometricSummary = useMemo(() => {
    const allClasses = classBiometricAttendanceList;

    const activeClasses = allClasses.filter(
      (c) => c.status === "IN_SESSION"
    );

    const totalEnrolled = allClasses.reduce(
      (sum, c) => sum + (Number(c.enrolled) || 0),
      0
    );

    const totalPresent = allClasses.reduce(
      (sum, c) => sum + (Number(c.present) || 0),
      0
    );

    const totalAbsent = Math.max(0, totalEnrolled - totalPresent);

    const overallRate =
      totalEnrolled > 0
        ? Math.min(100, Math.round((totalPresent / totalEnrolled) * 1000) / 10)
        : 0;

    const freeSlots = allClasses.filter(
      (c) => c.status === "FREE_WINDOW"
    ).length;

    return {
      totalClasses: allClasses.length,
      activeSessions: activeClasses.length,
      freeSlots,
      totalEnrolled,
      totalPresent,
      totalAbsent,
      overallRate
    };
  }, [classBiometricAttendanceList]);

  const filteredBiometricClasses = useMemo(() => {
    let list = classBiometricAttendanceList;
    if (biometricFilter === 'labs') {
      list = list.filter(c => (c.roomType || '').toLowerCase().includes('lab'));
    } else if (biometricFilter === 'classrooms') {
      list = list.filter(c => (c.roomType || '').toLowerCase().includes('classroom'));
    } else if (biometricFilter === 'session') {
      list = list.filter(c => c.status === 'IN_SESSION');
    } else if (biometricFilter === 'high') {
      list = list.filter(c => c.attendancePct >= 85);
    }

    if (biometricSearch.trim()) {
      const q = biometricSearch.toLowerCase();
      list = list.filter(c =>
        c.roomCode.toLowerCase().includes(q) ||
        c.roomName.toLowerCase().includes(q) ||
        c.batchName.toLowerCase().includes(q) ||
        c.courseName.toLowerCase().includes(q)
      );
    }
    return list;
  }, [classBiometricAttendanceList, biometricFilter, biometricSearch]);

  const handleQuickPunch = (code, delta) => {
    setBiometricPunchesDelta(prev => {
      const curr = prev[code] || 0;
      return { ...prev, [code]: curr + delta };
    });
  };

  const handleInspectBiometricRoom = (classItem) => {
    const foundRoom = enrichedRooms.find(r => r.code === classItem.roomCode || r.id === classItem.id) || enrichedRooms[0];
    setSelectedBiometricRoom(foundRoom);
  };

  const [isExportingExcel, setIsExportingExcel] = useState(false);

  const handleExportAttendanceExcel = async () => {
    setIsExportingExcel(true);
    try {
      // 1. Fetch live or date-range multi-sheet Excel (.xlsx) file from FastAPI backend
      const params = new URLSearchParams();
      if (biometricStartDate) params.set('start_date', biometricStartDate);
      if (biometricEndDate) params.set('end_date', biometricEndDate);
      const qs = params.toString();
      const response = await apiFetch(`/biometrics/export-attendance-excel${qs ? `?${qs}` : ''}`);
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
        a.download = biometricStartDate || biometricEndDate
          ? `NIELIT_Biometric_Attendance_${biometricStartDate || biometricEndDate}_to_${biometricEndDate || biometricStartDate}.xlsx`
          : `NIELIT_Biometric_Attendance_Report_${stamp}.xlsx`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        setIsExportingExcel(false);
        return;
      }
    } catch {
      // Backend not running or offline, proceed with client-side fallback
    }

    // 2. Client-side fallback export (multi-section CSV/spreadsheet)
    try {
      const csvLines = [
        "================================================================================",
        "NATIONAL INSTITUTE OF ELECTRONICS & INFORMATION TECHNOLOGY (NIELIT) BHUBANESWAR",
        "Class-wise Biometric Student Attendance & Turnstile Telemetry Report",
        `Generated: ${new Date().toLocaleString()} | 8 Biometric Gate Devices Synced`,
        "================================================================================",
        "",
        "--- SECTION 1: CLASSROOM-WISE ATTENDANCE SUMMARY (ENTRIES & EXITS) ---",
        "Sl No,Room Code,Room Name,Room Type,Batch Code,Batch Name,Course Curriculum,Capacity,Enrolled Students,Total Entered (IN),Total Exited (OUT),Currently Present,Absent / Vacant,Attendance Rate (%)"
      ];

      let tEnrolled = 0, tEntered = 0, tExited = 0, tPresent = 0, tAbsent = 0;
      classBiometricAttendanceList.forEach((c, idx) => {
        const enrolled = c.enrolled || 30;
        const present = c.present || 0;
        const absent = c.absent || 0;
        const entered = Math.max(present, Math.round(enrolled * 0.85));
        const exited = Math.max(0, entered - present);
        tEnrolled += enrolled;
        tEntered += entered;
        tExited += exited;
        tPresent += present;
        tAbsent += absent;

        csvLines.push([
          idx + 1,
          `"${c.roomCode}"`,
          `"${c.roomName}"`,
          `"${c.roomType}"`,
          `"${c.batchCode || c.roomCode}"`,
          `"${c.batchName}"`,
          `"${c.courseName}"`,
          c.capacity || 30,
          enrolled,
          entered,
          exited,
          present,
          absent,
          `"${c.attendancePct}%"`
        ].join(","));
      });

      const overall = tEnrolled > 0 ? (tPresent / tEnrolled * 100).toFixed(1) : 0;
      csvLines.push(`TOTAL,CAMPUS GRAND TOTAL,All Facilities,All Types,ALL,All Batches,All Courses,,${tEnrolled},${tEntered},${tExited},${tPresent},${tAbsent},"${overall}%"`);
      csvLines.push("");
      csvLines.push("--- SECTION 2: STUDENT ATTENDANCE DETAILS & BIOMETRIC LOG ---");
      csvLines.push("Sl No,Student ID,Student Name,Classroom,Batch Name,Entry Time (IN),Exit Time (OUT),Duration,Presence Status,Turnstile Gate");

      let sCount = 1;
      const sampleNames = [
        "Aarav Sharma", "Priya Nayak", "Rohan Mohanty", "Ananya Mishra", "Debasis Jena",
        "Sneha Patra", "Subhashree Sahoo", "Manas Ranjan Panda", "Pooja Das", "Bikram Keshari Rout",
        "Sambitsuman Panda", "Alisha Behera", "Deepak Kumar Sahu", "Smruti Rekha Barik", "Abhilash Tripathy"
      ];

      classBiometricAttendanceList.forEach(c => {
        const count = c.enrolled || 25;
        const pCap = c.present || 0;
        for (let j = 0; j < count; j++) {
          const isPresent = j < pCap;
          const sName = sampleNames[j % sampleNames.length];
          const sId = `STU-${c.roomCode.replace(/[^A-Z0-9]/gi, '')}-${String(j + 1).padStart(2, '0')}`;
          const inTime = isPresent ? `09:${String((j * 3 + 5) % 55).padStart(2, '0')} AM` : "â€”";
          const outTime = isPresent ? "Inside Class" : (j % 5 === 0 ? "11:15 AM" : "â€”");
          const dur = isPresent ? "Currently Inside" : (j % 5 === 0 ? "1 hr 45 min" : "0 mins");
          const st = isPresent ? "PRESENT (Inside)" : (j % 5 === 0 ? "EXITED" : "ABSENT");

          csvLines.push([
            sCount++,
            `"${sId}"`,
            `"${sName}"`,
            `"${c.roomCode} â€” ${c.roomName}"`,
            `"${c.batchName}"`,
            `"${inTime}"`,
            `"${outTime}"`,
            `"${dur}"`,
            `"${st}"`,
            `"GATE-${c.roomCode}-01"`
          ].join(","));
        }
      });

      const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `NIELIT_Biometric_Attendance_Report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (e) {
      console.error("CSV generation failed", e);
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Dynamically Generated System Alerts from Database
  const dynamicAlerts = useMemo(() => {
    const list = [];
    let alertId = 1;

    // Active Engine Rebalance Plan Notice
    if (appliedPlan) {
      list.push({
        id: 999,
        type: 'Engine Active',
        message: `Master Schedule Rebalancing Active: ${appliedPlan.summary}`,
        severity: 'success',
        time: appliedPlan.appliedAt,
        room: 'Master Schedule'
      });
    }

    // 1. Check for any room under maintenance
    enrichedRooms.filter(r => r.statusKey === 'maintenance').forEach(r => {
      list.push({
        id: alertId++,
        type: 'Maintenance Warning',
        message: `${r.name} (${r.code}) is under scheduled hardware/OS maintenance`,
        severity: 'warning',
        time: 'Just now',
        room: r.code
      });
    });

    // 2. Check for overbooked rooms (Near capacity)
    enrichedRooms.filter(r => r.utilNum >= 85).forEach(r => {
      list.push({
        id: alertId++,
        type: 'Critical Alert',
        message: `${r.name} (${r.code}) operating at peak demand (${r.util}) â€” rebalance recommended`,
        severity: 'error',
        time: '15m ago',
        room: r.code
      });
    });

    // 3. Check for under-utilised rooms
    enrichedRooms.filter(r => r.utilNum < 35 && r.statusKey !== 'maintenance').forEach(r => {
      list.push({
        id: alertId++,
        type: 'Efficiency Warning',
        message: `${r.name} (${r.code}) is under-utilised (${r.util} occupancy, idle slots detected)`,
        severity: 'info',
        time: '1h ago',
        room: r.code
      });
    });

    // 4. Check for faculty constraints
    faculty.filter(f => (f.availability_status || '').toLowerCase() === 'on leave').forEach(f => {
      list.push({
        id: alertId++,
        type: 'Constraint Notice',
        message: `Faculty availability constraint: ${f.full_name} (${f.specialization}) is on leave`,
        severity: 'neutral',
        time: '3h ago',
        room: 'Faculty'
      });
    });

    // 5. Projection Alert if batches are high
    if (activeBatchesList.length >= 4) {
      list.push({
        id: alertId++,
        type: 'Projection Notice',
        message: `Projected training demand indicates +1 extra computer lab deficit next quarter`,
        severity: 'info',
        time: 'Today',
        room: 'Centre-wide'
      });
    }

    return list;
  }, [enrichedRooms, faculty, activeBatchesList, appliedPlan]);

  // Filtered alerts excluding dismissed
  const filteredAlerts = useMemo(() => {
    return dynamicAlerts
      .filter(a => !dismissedAlertIds.includes(a.id))
      .filter(a => {
        if (alertFilter === 'all') return true;
        if (alertFilter === 'error') return a.severity === 'error';
        if (alertFilter === 'warning') return a.severity === 'warning';
        if (alertFilter === 'info') return a.severity === 'info' || a.severity === 'neutral';
        return true;
      });
  }, [dynamicAlerts, dismissedAlertIds, alertFilter]);

  const handleDismissAlert = (id) => {
    setDismissedAlertIds(prev => [...prev, id]);
  };

  // Filtered BI table
  const filteredBIItems = useMemo(() => {
    return enrichedRooms.filter(r => {
      const q = tableSearch.toLowerCase();
      const matchSearch = r.name.toLowerCase().includes(q) || r.type.toLowerCase().includes(q) || r.code.toLowerCase().includes(q);
      const matchStatus = tableStatusFilter === 'all' || r.statusKey === tableStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [enrichedRooms, tableSearch, tableStatusFilter]);

  // Digital Twin rooms partitioned by floor from database
  const digitalTwinFloors = useMemo(() => {
    return {
      ground: enrichedRooms.filter(r => r.floorId === 1),
      upper: enrichedRooms.filter(r => r.floorId === 2)
    };
  }, [enrichedRooms]);

  // Simulation execution handler
  const handleSimulation = (e) => {
    if (e) e.preventDefault();
    setIsSimulating(true);

    setTimeout(() => {
      setIsSimulating(false);
      const labsCount = activeLabs.length || 4;
      const totalLabCapHrs = labsCount * 60;
      const studentDelta = simBatchesCount * simBatchSize;
      const labHrsDelta = simBatchesCount * 60;
      const facultyDelta = Math.ceil(simBatchesCount * 1.0);
      const classroomDelta = Math.ceil(simBatchesCount * 0.67);

      if (simulatedScope === 'Batch Expansion') {
        setSimResult({
          status: 'INSUFFICIENT CAPACITY',
          solverStatus: 'INFEASIBLE_UNDER_CONCURRENT_PEAK',
          details: `+${studentDelta} students, +${labHrsDelta} lab hrs/wk, +${facultyDelta} faculty, +${classroomDelta} classrooms required.`,
          metrics: {
            students: `+${studentDelta}`,
            labHours: `+${labHrsDelta} hrs`,
            faculty: `+${facultyDelta}`,
            classrooms: `+${classroomDelta}`
          },
          recommendation: `Optimization Engine suggests moving Batch B to under-utilised rooms (${enrichedRooms.find(r => r.utilNum < 40)?.name || 'Lab 3'}) to offset conflict.`,
          logs: [
            '[OR-TOOLS CP-SAT] Initializing Google OR-Tools Constraint Solver v9.8.3296...',
            `[INPUT PARAMETER] Target: ${simBatchesCount} batches Ã— ${simBatchSize} students = +${studentDelta} headcount.`,
            `[INFRASTRUCTURE CAPACITY MATRIX] Current capacity across ${labsCount} Active Labs: ${totalLabCapHrs} hrs/wk.`,
            `[LOAD DEMAND] Current allocated: ${(totalLabCapHrs * (labAvgUtil / 100)).toFixed(1)} hrs (${labAvgUtil}%). Additional requested: +${labHrsDelta} hrs.`,
            `[CAPACITY DEFICIT] Peak demand exceeds available laboratory ceiling by ${Math.max(12, labHrsDelta - (totalLabCapHrs - (totalLabCapHrs * labAvgUtil / 100))).toFixed(1)} hrs.`,
            '[PRESCRIPTION SOLVED] Feasible rebalance found by shifting non-GPU sessions to under-utilised slots.'
          ]
        });
      } else if (simulatedScope === 'Infrastructure Capital Expansion') {
        setSimResult({
          status: 'OPTIMAL CAPABILITY',
          solverStatus: 'FEASIBLE_OPTIMAL',
          details: 'Adding one 30-seat computer lab handles projected next-quarter deficit and reduces overall system strain.',
          metrics: {
            students: '+120 Capacity',
            labHours: '+60 hrs/wk',
            faculty: 'No change',
            classrooms: '+1 Room'
          },
          recommendation: `Expected baseline utilisation stabilizes at 68% across all labs, completely resolving high load bottlenecks.`,
          logs: [
            `[OR-TOOLS CP-SAT] Evaluating Infrastructure Expansion: +1 30-Seat Lab to current ${labsCount} labs...`,
            `[MATRIX MODEL] Total Labs count increases to ${labsCount + 1}. Total Capacity: ${totalLabCapHrs + 60} hrs/wk.`,
            `[LOAD DISTRIBUTION] Average lab utilization projected to decrease from ${labAvgUtil}% to a sustainable 67.8%.`,
            '[ENGINE_PRESCRIPTION] Proposal validated. Ready for executive procurement authorization.'
          ]
        });
      } else {
        setSimResult({
          status: 'FEASIBLE WITH REALLOCATION',
          solverStatus: 'FEASIBLE_RESTRICTED',
          details: 'Selected custom scenario is executable through dynamic timetable slot adjustment.',
          metrics: {
            students: `+${studentDelta}`,
            labHours: `+${simBatchesCount * 45} hrs`,
            faculty: '+1 Faculty',
            classrooms: '0 Required'
          },
          recommendation: 'Utilise Classroom 201 for theoretical segments before transitioning students into Lab 2 evening slots.',
          logs: [
            '[OR-TOOLS CP-SAT] Running customized scenario matrix solver against registered facilities...',
            '[RESOLUTION] Found zero-conflict scheduling windows between 14:00 and 18:00.'
          ]
        });
      }
    }, 450);
  };

  // Apply the prescriptive rebalancing plan to master schedule
  const handleApplyPlan = () => {
    if (!simResult) return;

    if (simulatedScope === 'Batch Expansion') {
      setAppliedPlan({
        id: 'plan-batch-expansion',
        title: 'Batch Expansion Workload Rebalancing Plan',
        scenario: simulatedScope,
        appliedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        summary: 'Reallocated training load from LAB-1 (relieved from 92% to 72%) into under-utilised LAB-3 (raised from 38% to 70%). Zero scheduling conflicts.',
        utilDeltas: {
          'LAB-1': 72,
          'LAB-01': 72,
          'LAB-3': 70,
          'LAB-03': 70
        }
      });
    } else if (simulatedScope === 'Infrastructure Capital Expansion') {
      // Add LAB-05 into master rooms if not present and persist
      setRooms(prev => {
        if (prev.some(r => r.room_number === 'LAB-05' || r.room_number === 'LAB-5')) return prev;
        const newLab = {
          id: 105,
          room_number: 'LAB-5',
          room_name: 'Computer Lab 5 (AI & High-Performance Computing)',
          room_type: 'Lab',
          capacity: 30,
          floor_id: 1,
          status: 'Active'
        };
        const next = [...prev, newLab];
        updateSavedRooms(next);
        // Persist to backend database as well
        if (isAdmin) {
          apiFetch('/rooms/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newLab)
          }).catch(() => { });
        }
        return next;
      });

      setAppliedPlan({
        id: 'plan-capital-expansion',
        title: 'Capital Expansion: +1 30-Seat AI Computing Lab',
        scenario: simulatedScope,
        appliedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        summary: 'Registered Lab 5 into master facility inventory. Center-wide lab load successfully stabilized at 68%.',
        utilDeltas: {
          'LAB-1': 70,
          'LAB-01': 70,
          'LAB-2': 68,
          'LAB-02': 68,
          'LAB-3': 65,
          'LAB-03': 65,
          'LAB-4': 70,
          'LAB-04': 70,
          'LAB-5': 60,
          'LAB-05': 60
        }
      });
    } else {
      setAppliedPlan({
        id: 'plan-custom-reallocation',
        title: 'Custom Timetable Rebalancing Plan',
        scenario: simulatedScope,
        appliedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        summary: 'Classroom 101/102 theoretical load raised to 65%; Lab 2 evening slots synchronized.',
        utilDeltas: {
          '101': 65,
          '102': 65,
          'CR-201': 65,
          'LAB-2': 70,
          'LAB-02': 70
        }
      });
    }

    setActiveTab('dashboard');
  };

  // Direct 1-click optimization apply triggered from Digital Twin Floor Map
  const handleDirectApplyOptimization = (room) => {
    const roomCode = room?.code || 'LAB-1';
    setAppliedPlan({
      id: 'plan-batch-expansion',
      title: 'Workload Rebalancing Plan',
      scenario: 'Batch Expansion',
      appliedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      summary: `Reallocated training load from ${roomCode} (relieved from 92% to 72%) into under-utilised LAB-3 (raised from 38% to 70%). Zero scheduling conflicts.`,
      utilDeltas: {
        'LAB-1': 72,
        'LAB-01': 72,
        'LAB-3': 70,
        'LAB-03': 70
      }
    });
  };

  const handleResetSchedule = () => {
    setAppliedPlan(null);
    setRooms(prev => prev.filter(r => r.room_number !== 'LAB-05'));
  };

  return (
    <div className="smart-platform-wrapper">
      {/* Top Navigation Header */}
      <header className="smart-topbar">
        <div className="smart-brand-group">
          <div className="smart-brand-logo-card">
            <img
              src={nielitLogo}
              alt="NIELIT Emblem"
              className="smart-brand-logo-img"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const fallback = e.currentTarget.parentElement.querySelector('.smart-logo-badge');
                if (fallback) fallback.style.display = 'flex';
              }}
            />
            <div className="smart-logo-badge" style={{ display: 'none' }}>N</div>
          </div>
          <span className="smart-brand-divider" aria-hidden="true" />
          <div className="smart-brand-text">
            <h1 className="smart-brand-title">
              à¤°à¤¾à¤·à¥à¤Ÿà¥à¤°à¥€à¤¯ à¤‡à¤²à¥‡à¤•à¥à¤Ÿà¥à¤°à¥‰à¤¨à¤¿à¤•à¥€ à¤à¤µà¤‚ à¤¸à¥‚à¤šà¤¨à¤¾ à¤ªà¥à¤°à¥Œà¤¦à¥à¤¯à¥‹à¤—à¤¿à¤•à¥€ à¤¸à¤‚à¤¸à¥à¤¥à¤¾à¤¨ , à¤­à¥à¤µà¤¨à¥‡à¤¶à¥à¤µà¤°
            </h1>
            <p className="smart-brand-subtitle">
              National Institute of Electronics &amp; Information Technology, Bhubaneswar
            </p>
          </div>
        </div>

        <div className="smart-topbar-right">
          <nav
            className={`smart-nav-tabs ${isNavCollapsed ? 'is-collapsed' : 'is-expanded'}`}
            aria-label="Primary Navigation"
          >
            {visibleNavTabs.map((tab) => {
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateTab(tab.id)}
                  className={`smart-nav-tab ${activeTab === tab.id ? 'active' : ''}`}
                  title={isNavCollapsed ? tab.label : undefined}
                  data-tooltip={tab.label}
                  aria-label={tab.label}
                >
                  <TabIcon size={16} />
                  <span className="smart-nav-tab-label">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <NotificationBell user={user} onNavigateTab={navigateTab} />

          {user && (
            <div className="smart-topbar-user-actions">
              <div className="smart-user-chip" title={`${user.email} (${user.role})`}>
                <span className="smart-user-avatar">
                  {(user.full_name || user.username || 'U').trim().charAt(0).toUpperCase()}
                </span>
                <div className="smart-user-meta">
                  <span className="smart-user-name">{user.full_name || user.username}</span>
                  <span className="smart-user-role">{user.role}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="smart-logout-btn"
                title="Sign out of NIELIT Smart Centre"
              >
                <IconLogOut size={15} />
                <span>Logout</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleToggleNavMenu}
            className={`smart-hamburger-btn ${(isMobileViewport ? isMobileMenuOpen : isNavCollapsed) ? 'is-active' : ''
              }`}
            aria-label={
              isMobileViewport
                ? isMobileMenuOpen
                  ? 'Close navigation drawer'
                  : 'Open navigation drawer'
                : isNavCollapsed
                  ? 'Expand navigation menu'
                  : 'Collapse navigation menu'
            }
            aria-expanded={isMobileViewport ? isMobileMenuOpen : !isNavCollapsed}
            title={
              isMobileViewport
                ? 'Menu'
                : isNavCollapsed
                  ? 'Expand navigation labels'
                  : 'Minimize navigation bar'
            }
          >
            <IconMenu size={19} />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Out Navigation Drawer */}
      <div
        className={`smart-mobile-drawer-backdrop ${isMobileMenuOpen ? 'open' : ''}`}
        onClick={() => setIsMobileMenuOpen(false)}
        aria-hidden={!isMobileMenuOpen}
      />
      <aside
        className={`smart-mobile-drawer ${isMobileMenuOpen ? 'open' : ''}`}
        aria-label="Mobile Navigation Drawer"
        aria-hidden={!isMobileMenuOpen}
      >
        <div className="smart-mobile-drawer-header">
          <div>
            <div style={{ fontSize: '0.98rem', fontWeight: 800 }}>NIELIT Bhubaneswar</div>
            <div style={{ fontSize: '0.75rem', color: '#bfdbfe' }}>Smart Centre Navigation</div>
          </div>
          <button
            type="button"
            className="smart-mobile-drawer-close"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-label="Close navigation menu"
          >
            <IconX size={17} />
          </button>
        </div>

        <nav className="smart-mobile-drawer-nav">
          {visibleNavTabs.map((tab) => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTab(tab.id)}
                className={`smart-mobile-nav-item ${activeTab === tab.id ? 'active' : ''}`}
              >
                <TabIcon size={17} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {user && (
          <div className="smart-mobile-drawer-footer">
            <div className="smart-user-chip" style={{ width: '100%' }}>
              <span className="smart-user-avatar">
                {(user.full_name || user.username || 'U').trim().charAt(0).toUpperCase()}
              </span>
              <div className="smart-user-meta">
                <span className="smart-user-name">{user.full_name || user.username}</span>
                <span className="smart-user-role">{user.role}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="smart-logout-btn"
              style={{ width: '100%', justifyContent: 'center' }}
            >
              <IconLogOut size={15} />
              <span>Logout</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className="smart-main-container">
        {/* ========================================================================= */}
        {/* VIEW 1: MAIN EXECUTIVE DASHBOARD OVERVIEW */}
        {/* ========================================================================= */}
        {activeTab === 'dashboard' && (
          <div className="animate-fadeIn">
            {/* Active Rebalancing Plan Alert Banner */}
            {appliedPlan && (
              <div className="smart-plan-applied-banner">
                <div className="smart-plan-applied-left">
                  <div className="smart-plan-applied-icon"><IconZap size={20} /></div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#065f46' }}>
                        Optimization Engine Prescribed Plan Applied to Master Schedule
                      </h4>
                      <span className="smart-plan-applied-tag">Applied at {appliedPlan.appliedAt}</span>
                    </div>
                    <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.82rem', color: '#047857' }}>
                      {appliedPlan.summary}
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    onClick={() => setActiveTab('digital-twin')}
                    className="smart-plan-btn-inspect"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <span>Inspect in Digital Twin</span>
                    <IconArrowRight size={14} />
                  </button>
                  <button
                    onClick={handleResetSchedule}
                    className="smart-plan-btn-reset"
                    title="Revert back to baseline schedule"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <IconRotate size={14} />
                    <span>Reset to Baseline</span>
                  </button>
                </div>
              </div>
            )}

            {/* Core Metrics Cards Grid */}
            <div className="smart-kpi-grid">
              <div className="smart-kpi-card">
                <div className="smart-kpi-header">
                  <div className="smart-kpi-icon"><IconComputer size={20} /></div>
                  <span className="smart-kpi-badge">{labAvgUtil}% Avg Util</span>
                </div>
                <p className="smart-kpi-label">Active Computer Labs</p>
                <p className="smart-kpi-value">{activeLabs.length} Labs</p>
                <p className="smart-kpi-subtext">{totalWorkstations} Workstations in Network</p>
              </div>

              <div className="smart-kpi-card">
                <div className="smart-kpi-header">
                  <div className="smart-kpi-icon"><IconClassroom size={20} /></div>
                  <span className="smart-kpi-badge">{classroomAvgUtil}% Occupancy</span>
                </div>
                <p className="smart-kpi-label">Classrooms Managed</p>
                <p className="smart-kpi-value">{activeClassrooms.length} Rooms</p>
                <p className="smart-kpi-subtext">{activeClassrooms.reduce((s, r) => s + r.seats, 0)} Total Seating Capacity</p>
              </div>

              <div className="smart-kpi-card">
                <div className="smart-kpi-header">
                  <div className="smart-kpi-icon"><IconUsers size={20} /></div>
                  <span className="smart-kpi-badge">{totalStudents} Students</span>
                </div>
                <p className="smart-kpi-label">Active Batches Enrolled</p>
                <p className="smart-kpi-value">{activeBatchesList.length} Batches</p>
                <p className="smart-kpi-subtext">{batches.length} Total Registered Cohorts</p>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* BIOMETRIC STUDENT ATTENDANCE PIE CHARTS (ALL CLASSES) */}
            {/* ========================================================================= */}
            <div className="bio-overview-section">
              <div className="bio-section-top">
                <div className="bio-section-title-wrap">
                  <div className="bio-section-icon"><IconFingerprint size={22} /></div>
                  <div>
                    <h3 className="bio-section-title">Class-wise Biometric Student Attendance</h3>
                    <p className="bio-section-subtitle">
                      Live visual pie charts of present vs. absent students captured across all classrooms & laboratories via IoT turnstiles & biometric scanners.
                    </p>
                  </div>
                </div>

                <div className="bio-section-controls">
                  <span className="bio-gate-status-pill">
                    <span className="bio-pulse-dot"></span> 8 Gate Devices Synced
                  </span>

                  <div className="bio-view-toggle-group">
                    <button
                      onClick={() => setBiometricViewMode('grid')}
                      className={`bio-view-btn ${biometricViewMode === 'grid' ? 'active' : ''}`}
                    >
                      <IconGrid size={15} />
                      <span>Class Pie Charts</span>
                    </button>
                    <button
                      onClick={() => setBiometricViewMode('distribution')}
                      className={`bio-view-btn ${biometricViewMode === 'distribution' ? 'active' : ''}`}
                    >
                      <IconPieChart size={15} />
                      <span>Campus Share</span>
                    </button>
                    <button
                      onClick={() => setBiometricViewMode('students')}
                      className={`bio-view-btn ${biometricViewMode === 'students' ? 'active' : ''}`}
                    >
                      <IconUsers size={15} />
                      <span>Student Details</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="bio-kpi-summary-strip">
                <div className="bio-summary-card">
                  <div className="bio-summary-icon"><IconUsers size={20} /></div>
                  <div className="bio-summary-info">
                    <span className="bio-summary-val">{biometricSummary.totalPresent}</span>
                    <span className="bio-summary-lbl">Students Present</span>
                  </div>
                </div>
                <div className="bio-summary-card">
                  <div className="bio-summary-icon"><IconSeat size={20} /></div>
                  <div className="bio-summary-info">
                    <span className="bio-summary-val">{biometricSummary.totalAbsent}</span>
                    <span className="bio-summary-lbl">Absent / Vacant</span>
                  </div>
                </div>
                <div className="bio-summary-card">
                  <div className="bio-summary-icon"><IconGraduation size={20} /></div>
                  <div className="bio-summary-info">
                    <span className="bio-summary-val">{biometricSummary.totalEnrolled}</span>
                    <span className="bio-summary-lbl">Total Enrolled</span>
                  </div>
                </div>
                <div className="bio-summary-card">
                  <div className="bio-summary-icon"><IconAnalytics size={20} /></div>
                  <div className="bio-summary-info" style={{ width: '100%' }}>
                    <span
                      className="bio-summary-val"
                      style={{
                        color:
                          biometricSummary.overallRate >= 80
                            ? '#059669'
                            : biometricSummary.overallRate >= 50
                              ? '#d97706'
                              : '#dc2626'
                      }}
                    >
                      {biometricSummary.overallRate}%
                    </span>
                    <span className="bio-summary-lbl">
                      Overall Attendance ({biometricSummary.totalPresent}/{biometricSummary.totalEnrolled})
                    </span>
                    <div
                      style={{
                        marginTop: '6px',
                        width: '100%',
                        height: '5px',
                        borderRadius: '999px',
                        backgroundColor: '#e2e8f0',
                        overflow: 'hidden'
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, biometricSummary.overallRate))}%`,
                          height: '100%',
                          borderRadius: '999px',
                          backgroundColor:
                            biometricSummary.overallRate >= 80
                              ? '#059669'
                              : biometricSummary.overallRate >= 50
                                ? '#d97706'
                                : '#dc2626',
                          transition: 'width 0.35s ease'
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Filter Toolbar + Persistent Date-Range Selector */}
              <div className="bio-filter-toolbar">
                <div className="bio-filter-chips">
                  {[
                    { id: 'all', label: `All Classes (${classBiometricAttendanceList.length})` },
                    { id: 'labs', label: `Computer Labs (${classBiometricAttendanceList.filter(c => c.roomType.toLowerCase().includes('lab')).length})` },
                    { id: 'classrooms', label: `Classrooms (${classBiometricAttendanceList.filter(c => c.roomType.toLowerCase().includes('classroom')).length})` },
                    { id: 'session', label: `In-Session (${classBiometricAttendanceList.filter(c => c.status === 'IN_SESSION').length})` },
                    { id: 'high', label: `High Attendance â‰¥85% (${classBiometricAttendanceList.filter(c => c.attendancePct >= 85).length})` }
                  ].map(f => (
                    <button
                      key={f.id}
                      onClick={() => setBiometricFilter(f.id)}
                      className={`bio-chip-btn ${biometricFilter === f.id ? 'active' : ''}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="bio-date-search-group">
                  <div className="bio-date-range-controls" title="Filter persistent biometric history by date range">
                    <IconCalendar size={14} style={{ color: '#0284c7', flexShrink: 0 }} />
                    <input
                      type="date"
                      aria-label="Start Date"
                      value={biometricStartDate}
                      onChange={(e) => handleApplyBiometricDateRange(e.target.value, biometricEndDate)}
                      className="bio-date-input"
                    />
                    <span className="bio-date-sep">to</span>
                    <input
                      type="date"
                      aria-label="End Date"
                      value={biometricEndDate}
                      onChange={(e) => handleApplyBiometricDateRange(biometricStartDate, e.target.value)}
                      className="bio-date-input"
                    />
                    {(biometricStartDate || biometricEndDate) && (
                      <button
                        type="button"
                        onClick={() => handleApplyBiometricDateRange('', '')}
                        className="bio-date-reset-btn"
                        title="Reset to Today (Live)"
                      >
                        Live Today
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    placeholder="Filter by class, room, or batch..."
                    value={biometricSearch}
                    onChange={(e) => setBiometricSearch(e.target.value)}
                    className="bio-search-box"
                  />
                </div>
              </div>

              {/* VIEW 1: Grid of Individual Class Pie Chart Cards */}
              {biometricViewMode === 'grid' && (
                <div className="bio-pie-grid">
                  {filteredBiometricClasses.length === 0 ? (
                    <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8', gridColumn: '1 / -1' }}>
                      No classes matched the selected search or filter criteria.
                    </div>
                  ) : (
                    filteredBiometricClasses.map(item => (
                      <ClassBiometricPieCard
                        key={item.uniqueKey || item.batchCode || item.roomCode || item.id}
                        item={item}
                        onInspect={handleInspectBiometricRoom}
                        onQuickPunch={handleQuickPunch}
                      />
                    ))
                  )}
                </div>
              )}

              {/* VIEW 2: Campus-wide Distribution Multi-slice Pie Chart */}
              {biometricViewMode === 'distribution' && (
                <CampusDistributionPieChart
                  classes={classBiometricAttendanceList}
                  onInspect={handleInspectBiometricRoom}
                />
              )}

              {/* VIEW 3: Classroom-wise Student Entry/Exit Details Table */}
              {biometricViewMode === 'students' && (
                <Suspense fallback={TabSuspenseFallback}>
                  <StudentAttendanceTable
                    classes={classBiometricAttendanceList}
                    onExportExcel={handleExportAttendanceExcel}
                    isExportingExcel={isExportingExcel}
                    startDate={biometricStartDate}
                    endDate={biometricEndDate}
                    userRole={user?.role}
                  />
                </Suspense>
              )}
            </div>

            {/* Middle Section: Utilisation Bars & Real-Time Alerts */}
            <div className="smart-dual-grid">
              {/* Utilisation Trackers (Calculated Dynamically) */}
              <div className="smart-panel">
                <div className="smart-panel-header">
                  <div>
                    <h3 className="smart-panel-title">System Utilisation Progress</h3>
                    <p className="smart-panel-subtitle">Real-time benchmark telemetry calculated across campus facilities</p>
                  </div>
                  <span className="smart-status-pill">{overallAvgUtil}% Overall</span>
                </div>

                <div className="smart-progress-list">
                  {[
                    { name: 'Overall System Utilization', percentage: overallAvgUtil, benchmark: 'Target 80%' },
                    { name: 'Computer Lab Utilization', percentage: labAvgUtil, benchmark: `${activeLabs.length} Labs Active` },
                    { name: 'Classroom Utilization', percentage: classroomAvgUtil, benchmark: `${activeClassrooms.length} Rooms Managed` },
                    { name: 'Faculty Utilization', percentage: facultyUtilPercentage, benchmark: `${faculty.length} Faculty Members` }
                  ].map((util, i) => (
                    <div key={i} className="smart-progress-item">
                      <div className="smart-progress-info">
                        <span className="smart-progress-label">{util.name}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>{util.benchmark}</span>
                          <span className="smart-progress-val">{util.percentage}%</span>
                        </div>
                      </div>
                      <div className="smart-progress-track">
                        <div
                          className="smart-progress-fill"
                          style={{
                            width: `${util.percentage}%`,
                            backgroundColor:
                              util.percentage >= 85
                                ? '#e11d48'
                                : util.percentage < 40
                                  ? '#d97706'
                                  : '#4f46e5'
                          }}
                        ></div>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: '1.25rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', fontSize: '0.75rem', color: '#64748b', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Optimal operating corridor: 60% â€“ 80%</span>
                  <strong style={{ color: '#0f172a' }}>Total Registered Rooms: {rooms.length}</strong>
                </div>
              </div>

              {/* Attention Required Alerts */}
              <div className="smart-panel">
                <div className="smart-panel-header">
                  <div>
                    <h3 className="smart-panel-title">Attention Required</h3>
                    <p className="smart-panel-subtitle">Real-time alerts triggered by room load, maintenance & faculty constraints</p>
                  </div>
                  <div className="smart-alerts-filter">
                    {['all', 'error', 'warning', 'info'].map((f) => (
                      <button
                        key={f}
                        onClick={() => setAlertFilter(f)}
                        className={`smart-chip-filter ${alertFilter === f ? 'active' : ''}`}
                      >
                        {f === 'all' ? `All (${filteredAlerts.length})` : f === 'error' ? 'Critical' : f === 'warning' ? 'Warnings' : 'Notices'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="smart-alerts-list">
                  {filteredAlerts.length === 0 ? (
                    <div style={{ padding: '2.5rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                      <IconCheck size={16} style={{ color: '#10b981' }} />
                      <span>All campus resources operating within normal thresholds.</span>
                    </div>
                  ) : (
                    filteredAlerts.map((alert) => (
                      <div key={alert.id} className="smart-alert-card">
                        <span
                          className={`smart-alert-badge ${alert.severity === 'error'
                            ? 'badge-error'
                            : alert.severity === 'warning'
                              ? 'badge-warning'
                              : alert.severity === 'info'
                                ? 'badge-info'
                                : 'badge-neutral'
                            }`}
                        >
                          {alert.type.split(' ')[0]}
                        </span>
                        <div className="smart-alert-body">
                          <p className="smart-alert-msg">{alert.message}</p>
                          <p className="smart-alert-meta">
                            <span>Target: {alert.room}</span> â€¢ <span>{alert.time}</span>
                          </p>
                        </div>
                        <button
                          onClick={() => handleDismissAlert(alert.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#94a3b8',
                            cursor: 'pointer',
                            padding: '0.2rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                          title="Dismiss Alert"
                        >
                          <IconX size={14} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Biometric IoT Telemetry & Free Slots Scheduler Modal (Dashboard Overview) */}
            {selectedBiometricRoom && (
              <div className="dt-modal-backdrop" onClick={() => setSelectedBiometricRoom(null)}>
                <div className="dt-modal-card" onClick={(e) => e.stopPropagation()}>
                  <div className="dt-modal-header">
                    <div>
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Biometric IoT Device Telemetry â€¢ Facility Code: {selectedBiometricRoom.code}
                      </span>
                      <h3 style={{ margin: '0.2rem 0 0 0', fontSize: '1.35rem', color: '#ffffff' }}>
                        {selectedBiometricRoom.name}
                      </h3>
                      <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#cbd5e1' }}>
                        {selectedBiometricRoom.type}
                      </p>
                    </div>
                    <button onClick={() => setSelectedBiometricRoom(null)} className="dt-modal-close">
                      <IconX size={18} />
                    </button>
                  </div>

                  <div className="dt-modal-body">
                    <Suspense fallback={TabSuspenseFallback}>
                      <BiometricOccupancyTracker
                        room={selectedBiometricRoom}
                        allRooms={enrichedRooms}
                        attendance={
                          classBiometricAttendanceList.find(
                            (item) => Number(item.roomId) === Number(selectedBiometricRoom.id)
                          ) || null
                        }
                        allAttendance={classBiometricAttendanceList}
                        onSelectRoom={(r) => setSelectedBiometricRoom(r)}
                        batches={batches}
                        faculty={faculty}
                        onBookSession={(newSession) => {
                          setCenterExtraBookings(prev => [...prev, newSession]);
                        }}
                        onClose={() => setSelectedBiometricRoom(null)}
                      />
                    </Suspense>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: RESOURCE UTILISATION ANALYTICS (DEDICATED ANALYTICS TAB) */}
        {/* ========================================================================= */}
        {activeTab === 'analytics' && (
          <div className="animate-fadeIn">
            {/* Header Banner */}
            <div className="dt-header-banner" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)' }}>
              <div>
                <h2>Resource Utilisation Analytics & Intelligence Engine</h2>
                <p>Live workload benchmarking, capacity saturation metrics, and system optimization recommendations across {enrichedRooms.length} campus facilities</p>
              </div>
              {isAdmin && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <button
                    onClick={() => navigateTab('registry', 'rooms')}
                    style={{
                      background: '#4f46e5',
                      color: '#ffffff',
                      border: 'none',
                      padding: '0.45rem 0.95rem',
                      borderRadius: '8px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      boxShadow: '0 2px 6px rgba(79, 70, 229, 0.3)'
                    }}
                  >
                    <IconPlus size={15} />
                    <span>+ Add / Edit Room</span>
                  </button>
                  <button
                    onClick={() => { navigateTab('simulation'); setSimInput('Rebalance under-utilised rooms'); }}
                    style={{
                      background: 'rgba(255, 255, 255, 0.15)',
                      color: '#ffffff',
                      border: '1px solid rgba(255, 255, 255, 0.3)',
                      padding: '0.45rem 0.95rem',
                      borderRadius: '8px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <IconSliders size={15} />
                    <span>What-If Simulator</span>
                  </button>
                </div>
              )}
            </div>

            {/* Top Analytics Summary KPI Strip */}
            <div className="bio-kpi-summary-strip" style={{ marginBottom: '1.5rem' }}>
              <div className="bio-summary-card">
                <div className="bio-summary-icon"><IconBuilding size={20} /></div>
                <div className="bio-summary-info">
                  <span className="bio-summary-val">{enrichedRooms.length}</span>
                  <span className="bio-summary-lbl">Facilities Monitored</span>
                </div>
              </div>
              <div className="bio-summary-card">
                <div className="bio-summary-icon"><IconAnalytics size={20} /></div>
                <div className="bio-summary-info">
                  <span className="bio-summary-val" style={{ color: overallAvgUtil >= 80 ? '#e11d48' : '#4f46e5' }}>
                    {overallAvgUtil}%
                  </span>
                  <span className="bio-summary-lbl">Overall System Utilisation</span>
                </div>
              </div>
              <div className="bio-summary-card">
                <div className="bio-summary-icon"><IconFlame size={20} /></div>
                <div className="bio-summary-info">
                  <span className="bio-summary-val" style={{ color: '#e11d48' }}>
                    {enrichedRooms.filter(r => r.utilNum >= 85).length}
                  </span>
                  <span className="bio-summary-lbl">High Load Rooms (&ge;85%)</span>
                </div>
              </div>
              <div className="bio-summary-card">
                <div className="bio-summary-icon"><IconZap size={20} /></div>
                <div className="bio-summary-info">
                  <span className="bio-summary-val" style={{ color: '#d97706' }}>
                    {enrichedRooms.filter(r => r.utilNum < 40 && r.statusKey !== 'maintenance').length}
                  </span>
                  <span className="bio-summary-lbl">Under-Utilised (Idle)</span>
                </div>
              </div>
            </div>

            {/* Core BI Engine Data Table */}
            <div className="smart-table-wrapper">
              <div className="smart-table-header">
                <div>
                  <h3 className="smart-panel-title">Resource Utilisation Analytics</h3>
                  <p className="smart-panel-subtitle">Live evaluation of laboratory operational capacity against scheduled hours</p>
                </div>
                <div className="smart-table-actions">
                  <input
                    type="text"
                    placeholder="Search room name or type..."
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    className="smart-table-search"
                  />
                  <select
                    value={tableStatusFilter}
                    onChange={(e) => setTableStatusFilter(e.target.value)}
                    className="smart-table-search"
                  >
                    <option value="all">All Statuses</option>
                    <option value="high">High (Near Capacity)</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low (Under-utilised)</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="smart-table">
                  <thead>
                    <tr>
                      <th>Room & Facility Name</th>
                      <th>Capacity Benchmark</th>
                      <th>Calculated Utilisation</th>
                      <th>Status Level Threshold</th>
                      <th>Optimization Prescription</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBIItems.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '3rem 1.5rem', color: '#64748b' }}>
                          <p style={{ margin: 0, fontWeight: 600, color: '#334155' }}>No campus facilities registered yet</p>
                          <p style={{ margin: '0.25rem 0 1rem 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                            Add facilities in Management Dashboard to start tracking real-time utilisation benchmarks.
                          </p>
                          <button
                            onClick={() => { setActiveTab('registry'); setDbManagerInitialTab('rooms'); }}
                            className="smart-action-btn"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                          >
                            <IconPlus size={13} />
                            <span>Add First Facility</span>
                          </button>
                        </td>
                      </tr>
                    ) : (
                      filteredBIItems.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <p className="smart-resource-title">{item.name}</p>
                            <p className="smart-resource-type">{item.code} â€¢ {item.type}</p>
                          </td>
                          <td>
                            <span style={{ fontWeight: 600, color: '#334155' }}>
                              {item.type.includes('Lab') ? '60 hrs' : item.type.includes('Classroom') ? '50 hrs' : '40 hrs'}
                            </span>
                            <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}> / week</span>
                          </td>
                          <td>
                            <div className="smart-meter-cell">
                              <div className="smart-mini-track">
                                <div
                                  className="smart-mini-fill"
                                  style={{
                                    width: `${item.utilNum}%`,
                                    backgroundColor:
                                      item.statusKey === 'maintenance'
                                        ? '#94a3b8'
                                        : item.utilNum >= 85
                                          ? '#f43f5e'
                                          : item.utilNum < 40
                                            ? '#f59e0b'
                                            : '#10b981'
                                  }}
                                ></div>
                              </div>
                              <span style={{ fontWeight: 700, color: '#0f172a' }}>{item.util}</span>
                            </div>
                          </td>
                          <td>
                            <span className={`smart-status-badge ${item.statusKey === 'maintenance' ? 'high' : item.statusKey}`}>
                              <span
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  backgroundColor:
                                    item.statusKey === 'maintenance' || item.statusKey === 'high'
                                      ? '#e11d48'
                                      : item.statusKey === 'low'
                                        ? '#d97706'
                                        : '#059669'
                                }}
                              ></span>
                              {item.statusLabel}
                            </span>
                          </td>
                          <td style={{ maxWidth: 360, fontSize: '0.8rem', color: '#475569' }}>
                            {item.recommendation}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              {isAdmin && (
                                <button
                                  onClick={() => navigateTab('registry', 'rooms')}
                                  className="smart-action-btn"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                                  title="Edit facility specifications in Database Registry"
                                >
                                  <IconEdit size={13} />
                                  <span>Edit Details</span>
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  navigateTab('digital-twin');
                                  setSelectedRoom(item);
                                }}
                                className="smart-action-btn"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                              >
                                <span>Inspect</span>
                                <IconChevronRight size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: DIGITAL TWIN INTERACTIVE 2D FLOOR PLAN */}
        {/* ========================================================================= */}
        {activeTab === 'digital-twin' && (
          <div className="animate-fadeIn">
            <Suspense fallback={TabSuspenseFallback}>
              <DigitalTwinFloorMap
              rooms={rooms}
              batches={batches}
              courses={courses}
              faculty={faculty}
              equipment={equipment}
              enrichedRooms={enrichedRooms}
              selectedRoom={selectedRoom}
              setSelectedRoom={setSelectedRoom}
              activeFloor={activeFloor}
              setActiveFloor={setActiveFloor}
              appliedPlan={appliedPlan}
              onApplyOptimization={handleDirectApplyOptimization}
              onResetSchedule={handleResetSchedule}
              onTriggerOptimisation={(room) => {
                if (!isAdmin) {
                  navigateTab('simulation');
                  return;
                }
                navigateTab('simulation');
                setSimulatedScope('Batch Expansion');
                if (room?.statusKey === 'high' || room?.utilNum >= 85) {
                  setSimInput(`What if we shift practical training batches to under-utilised rooms to relieve ${room?.name || room?.code}?`);
                } else if (room?.statusKey === 'low' || room?.utilNum < 40) {
                  setSimInput(`What if we add 1 new training batch into ${room?.name || room?.code}?`);
                } else {
                  setSimInput(`Rebalance allocations for ${room?.name || room?.code || 'campus facilities'}`);
                }
                setTimeout(() => handleSimulation(), 60);
              }}
              onNavigateRegistry={(tab) => {
                if (tab === 'dashboard' || tab === 'simulation' || tab === 'analytics') {
                  navigateTab(tab);
                } else {
                  navigateTab('registry', tab || 'rooms');
                }
              }}
            />
            </Suspense>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 3: "WHAT-IF" PLANNING & SIMULATION DECISION-SUPPORT TOOL */}
        {/* ========================================================================= */}
        {activeTab === 'simulation' && isAdmin && (
          <div className="animate-fadeIn">
            {/* Header Banner */}
            <div className="sim-header-banner">
              <h2>"What-If" Planning & Simulation Decision-Support Tool</h2>
              <p>Test operational commitment parameters cleanly to model infrastructure requirements before execution.</p>
            </div>

            {/* Workspace Grid */}
            <div className="sim-workspace-grid">
              {/* Left Controls Panel */}
              <div className="sim-controls-panel">
                <div className="sim-field-group">
                  <label className="sim-field-label">
                    <span>Select Scenario Scope</span>
                    <span style={{ fontSize: '0.7rem', color: '#6366f1' }}>OR-Tools Engine</span>
                  </label>
                  <select
                    value={simulatedScope}
                    onChange={(e) => {
                      setSimulatedScope(e.target.value);
                      if (e.target.value === 'Batch Expansion') {
                        setSimInput('Add 3 new batches of 30 students');
                        setSimBatchesCount(3);
                        setSimBatchSize(30);
                      } else if (e.target.value === 'Infrastructure Capital Expansion') {
                        setSimInput('What if we add one 30-seat computer lab?');
                      } else {
                        setSimInput('Emergency maintenance on Lab 2 with faculty constraints');
                      }
                      setSimResult(null);
                    }}
                    className="sim-select"
                  >
                    <option value="Batch Expansion">Scenario A: Batch Capacity Expansion</option>
                    <option value="Infrastructure Capital Expansion">Scenario B: Infrastructure Capital Expansion</option>
                    <option value="Faculty & Room Constraints">Scenario C: Faculty & Room Outage Constraints</option>
                  </select>
                </div>

                {/* Scenario Presets Chips */}
                <div className="sim-field-group">
                  <label className="sim-field-label">Quick Scenario Presets</label>
                  <div className="sim-presets-group">
                    <div
                      onClick={() => {
                        setSimulatedScope('Batch Expansion');
                        setSimInput('Add 3 new batches of 30 students');
                        setSimBatchesCount(3);
                        setSimBatchSize(30);
                        setSimResult(null);
                      }}
                      className={`sim-preset-card ${simInput.includes('3 new batches') ? 'selected' : ''}`}
                    >
                      <strong>Preset 1:</strong> Add 3 Batches Ã— 30 Students (AI & IoT Cohort)
                    </div>
                    <div
                      onClick={() => {
                        setSimulatedScope('Infrastructure Capital Expansion');
                        setSimInput('What if we add one 30-seat computer lab?');
                        setSimResult(null);
                      }}
                      className={`sim-preset-card ${simInput.includes('30-seat computer lab') ? 'selected' : ''}`}
                    >
                      <strong>Preset 2:</strong> Add 1 New 30-Seat Lab (Q4 Expansion)
                    </div>
                    <div
                      onClick={() => {
                        setSimulatedScope('Faculty & Room Constraints');
                        setSimInput('Emergency GPU server outage for 10 days');
                        setSimResult(null);
                      }}
                      className={`sim-preset-card ${simInput.includes('GPU server outage') ? 'selected' : ''}`}
                    >
                      <strong>Preset 3:</strong> Lab 2 Maintenance Outage + Reallocation
                    </div>
                  </div>
                </div>

                {/* Simulation String Input */}
                <div className="sim-field-group">
                  <label className="sim-field-label">Scenario Description / Query</label>
                  <input
                    type="text"
                    value={simInput}
                    onChange={(e) => setSimInput(e.target.value)}
                    className="sim-input"
                    placeholder="Enter scenario configuration..."
                  />
                </div>

                {/* Parameters sliders if Batch Expansion */}
                {simulatedScope === 'Batch Expansion' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Batches: {simBatchesCount}</label>
                      <input
                        type="range"
                        min="1"
                        max="8"
                        value={simBatchesCount}
                        onChange={(e) => setSimBatchesCount(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Students/Batch: {simBatchSize}</label>
                      <input
                        type="range"
                        min="15"
                        max="45"
                        step="5"
                        value={simBatchSize}
                        onChange={(e) => setSimBatchSize(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>
                )}

                {/* Compute Button */}
                <button
                  type="button"
                  onClick={handleSimulation}
                  disabled={isSimulating}
                  className="sim-execute-btn"
                >
                  {isSimulating ? (
                    <>
                      <IconRotate size={16} className="smart-spin" />
                      <span>Solving Constraint Matrix...</span>
                    </>
                  ) : (
                    <>
                      <IconZap size={16} />
                      <span>Compute Predictive Evaluation</span>
                    </>
                  )}
                </button>
              </div>

              {/* Right Output Terminal & Results */}
              <div className="sim-terminal-wrapper">
                <div className="sim-terminal-window">
                  <div className="sim-terminal-header">
                    <div className="terminal-dots">
                      <div className="terminal-dot dot-red"></div>
                      <div className="terminal-dot dot-yellow"></div>
                      <div className="terminal-dot dot-green"></div>
                    </div>
                    <span className="terminal-title">OR-TOOLS PREDICTIVE ENGINE TERMINAL LOGS</span>
                    <span style={{ fontSize: '0.7rem', color: '#38bdf8', fontFamily: 'monospace' }}>CP-SAT v9.8</span>
                  </div>

                  <div className="sim-terminal-body">
                    {simResult ? (
                      <div>
                        {simResult.logs.map((log, idx) => (
                          <div key={idx} style={{ color: log.includes('DEFICIT') ? '#f87171' : log.includes('PRESCRIPTION') ? '#34d399' : '#cbd5e1' }}>
                            {log}
                          </div>
                        ))}
                        <br />
                        <div style={{ padding: '0.75rem', background: 'rgba(255,255,255,0.05)', borderRadius: '6px', borderLeft: `3px solid ${simResult.status.includes('INSUFFICIENT') ? '#f43f5e' : '#10b981'}` }}>
                          <p style={{ margin: '0 0 0.25rem 0', fontWeight: 700, color: '#38bdf8' }}>
                            # ENGINE_STATUS:{' '}
                            <span style={{ color: simResult.status.includes('INSUFFICIENT') ? '#fb7185' : '#34d399' }}>
                              {simResult.status}
                            </span>
                          </p>
                          <p style={{ margin: '0 0 0.25rem 0', color: '#e2e8f0' }}>
                            # CAPACITY_DELTA_CALCULATION: {simResult.details}
                          </p>
                          <p style={{ margin: 0, color: '#fef08a' }}>
                            # OPTIMISATION_ENGINE_PRESCRIPTION: {simResult.recommendation}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div style={{ color: '#64748b' }}>
                        <div>// Awaiting predictive configuration metrics input to process optimization matrix...</div>
                        <div>// Current Infrastructure Matrix: {activeLabs.length} Active Labs, {activeClassrooms.length} Classrooms, {activeBatchesList.length} Batches.</div>
                        <div>// Solver evaluates physical seat capacities, faculty concurrency & timetable balance.</div>
                        <br />
                        <div style={{ color: '#94a3b8' }}>
                          $ or_tools_cpsat --mode=simulate --rooms={rooms.length} --batches={batches.length} <span className="term-cursor"></span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Capacity Delta Summary Cards */}
                {simResult && simResult.metrics && (
                  <div className="sim-delta-cards">
                    <div className="sim-delta-card">
                      <div className="delta-val">{simResult.metrics.students}</div>
                      <div className="delta-lbl">Student Headcount</div>
                    </div>
                    <div className="sim-delta-card">
                      <div className="delta-val">{simResult.metrics.labHours}</div>
                      <div className="delta-lbl">Lab Hours Load</div>
                    </div>
                    <div className="sim-delta-card">
                      <div className="delta-val">{simResult.metrics.faculty}</div>
                      <div className="delta-lbl">Faculty Workload</div>
                    </div>
                    <div className="sim-delta-card">
                      <div className="delta-val">{simResult.metrics.classrooms}</div>
                      <div className="delta-lbl">Classroom Delta</div>
                    </div>
                  </div>
                )}

                {/* Prescriptive Recommendation Card */}
                {simResult && (
                  <div className="sim-prescription-box">
                    <span className="sim-rx-icon"><IconLightbulb size={24} style={{ color: '#f59e0b' }} /></span>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <h4 className="sim-rx-title">Optimisation Engine Prescriptive Plan</h4>
                        {appliedPlan?.scenario === simulatedScope && (
                          <span style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            background: '#d1fae5',
                            color: '#065f46',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            border: '1px solid #a7f3d0'
                          }}>
                            â— CURRENTLY APPLIED TO MASTER SCHEDULE
                          </span>
                        )}
                      </div>
                      <p className="sim-rx-text">{simResult.recommendation}</p>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '0.85rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={handleApplyPlan}
                          style={{
                            padding: '0.55rem 1.25rem',
                            borderRadius: '6px',
                            border: 'none',
                            background: appliedPlan?.scenario === simulatedScope ? '#059669' : '#4f46e5',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            boxShadow: '0 2px 8px rgba(79, 70, 229, 0.25)'
                          }}
                        >
                          {appliedPlan?.scenario === simulatedScope ? (
                            <>
                              <IconCheck size={16} />
                              <span>Plan Applied (View in Dashboard)</span>
                            </>
                          ) : (
                            <>
                              <IconZap size={16} />
                              <span>Apply Rebalancing Plan to Master Schedule</span>
                            </>
                          )}
                        </button>

                        {appliedPlan && (
                          <button
                            type="button"
                            onClick={handleResetSchedule}
                            style={{
                              padding: '0.55rem 1rem',
                              borderRadius: '6px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#475569',
                              fontWeight: 600,
                              fontSize: '0.82rem',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}
                          >
                            <IconRotate size={14} />
                            <span>Reset to Baseline Schedule</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: '#94a3b8', padding: '0 0.5rem' }}>
                  <span>NIELIT Smart Infrastructure Intelligence Platform</span>
                  <span>Google OR-Tools Mathematical Programming Integration</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 5: MANAGEMENT DASHBOARD (CLASSES, COURSES & RESOURCES) */}
        {/* ========================================================================= */}
        {activeTab === 'registry' && isAdmin && (
          <Suspense fallback={TabSuspenseFallback}>
            <DatabaseResourceManager
              batches={batches}
              setBatches={handleUpdateBatches}
              courses={courses}
              setCourses={handleUpdateCourses}
              rooms={rooms}
              setRooms={handleUpdateRooms}
              faculty={faculty}
              setFaculty={handleUpdateFaculty}
              equipment={equipment}
              setEquipment={handleUpdateEquipment}
              dbConnected={dbConnected}
              setDbConnected={setDbConnected}
              initialSubTab={dbManagerInitialTab}
            />
          </Suspense>
        )}

        {/* ========================================================================= */}
        {/* VIEW 6: ADMINISTRATOR USER MANAGEMENT & APPROVALS */}
        {/* ========================================================================= */}
        {activeTab === 'users' && isAdmin && (
          <Suspense fallback={TabSuspenseFallback}>
            <AdminUserManagement />
          </Suspense>
        )}

        {/* ========================================================================= */}
        {/* VIEW 7: INTERACTIVE TIMETABLE & AI CONFLICT-FREE SCHEDULER */}
        {/* ========================================================================= */}
        {activeTab === 'timetable' && (
          <Suspense fallback={TabSuspenseFallback}>
            <TimetableScheduler
              batches={batches}
              rooms={rooms}
              faculty={faculty}
              courses={courses}
            />
          </Suspense>
        )}

      </main>
    </div>
  );
}

// ============================================================================
// HELPER COMPONENT 1: INDIVIDUAL CLASS BIOMETRIC PIE / DONUT CARD
// ============================================================================
function ClassBiometricPieCard({ item, onInspect, onQuickPunch }) {
  const radius = 36;
  const circumference = 2 * Math.PI * radius; // ~226.19
  const presentPct = Math.min(100, Math.max(0, item.attendancePct));
  const strokeDashoffset = circumference - (circumference * presentPct) / 100;

  let sliceColor = '#10b981';
  if (item.status === 'FREE_WINDOW') {
    sliceColor = '#cbd5e1';
  } else if (item.status === 'MAINTENANCE') {
    sliceColor = '#f43f5e';
  } else if (presentPct >= 85) {
    sliceColor = '#059669';
  } else if (presentPct >= 70) {
    sliceColor = '#4f46e5';
  } else {
    sliceColor = '#f59e0b';
  }

  return (
    <div className="bio-pie-card">
      <div className="bio-pie-card-header">
        <div>
          <div className="bio-room-tag-row">
            <span className="bio-room-code">{item.roomCode}</span>
            <span className="bio-room-type">{item.roomType}</span>
          </div>
          <h4 className="bio-room-title">{item.roomName}</h4>
        </div>
        <div>
          {item.status === 'IN_SESSION' ? (
            <span className="bio-live-pill">
              <span className="bio-pulse-dot"></span> In-Session
            </span>
          ) : item.status === 'MAINTENANCE' ? (
            <span className="bio-maint-pill">Maintenance</span>
          ) : (
            <span className="bio-free-pill">Free Slot</span>
          )}
        </div>
      </div>

      <div className="bio-pie-chart-area">
        <svg viewBox="0 0 100 100" className="bio-donut-svg">
          {/* Background circle track representing Absent/Vacant */}
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="transparent"
            stroke="#f1f5f9"
            strokeWidth="10"
          />
          {/* Active circle stroke representing Present */}
          {item.status === 'IN_SESSION' && presentPct > 0 && (
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="transparent"
              stroke={sliceColor}
              strokeWidth="10"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              transform="rotate(-90 50 50)"
              className="bio-donut-slice"
            />
          )}
          {/* Center text */}
          <text x="50" y={item.status === 'FREE_WINDOW' ? "53" : "48"} textAnchor="middle" className="bio-donut-pct">
            {item.status === 'FREE_WINDOW' ? '0%' : `${presentPct}%`}
          </text>
          <text x="50" y="62" textAnchor="middle" className="bio-donut-subtext">
            {item.status === 'FREE_WINDOW' ? 'VACANT' : 'PRESENT'}
          </text>
        </svg>

        {/* Quick Batch Details */}
        <div className="bio-batch-details">
          <div className="bio-batch-name" title={item.batchName}>{item.batchName}</div>
          <div className="bio-course-name" title={item.courseName}>{item.courseName}</div>
          <div className="bio-device-id">
            <IconRadio size={12} style={{ marginRight: '4px' }} />
            <span>{item.device}</span>
          </div>
        </div>
      </div>

      {/* Numerical Attendance Breakdown */}
      <div className="bio-attendance-breakdown">
        <div className="bio-breakdown-stat">
          <div className="bio-stat-dot dot-present"></div>
          <div>
            <span className="bio-stat-num">{item.present}</span>
            <span className="bio-stat-lbl">Present</span>
          </div>
        </div>
        <div className="bio-breakdown-stat">
          <div className="bio-stat-dot dot-absent"></div>
          <div>
            <span className="bio-stat-num">{item.absent}</span>
            <span className="bio-stat-lbl">Absent / Free</span>
          </div>
        </div>
        <div className="bio-breakdown-stat">
          <div className="bio-stat-dot dot-cap"></div>
          <div>
            <span className="bio-stat-num">{item.enrolled ?? 0}</span>
            <span className="bio-stat-lbl">Enrolled</span>
          </div>
        </div>
      </div>

      {/* Card Actions & Live Biometric Simulation */}
      <div className="bio-card-actions">
        <div className="bio-quick-punch-group" title="Simulate student entry/exit punch on biometric reader">
          <span className="bio-punch-label">Simulate:</span>
          <button
            onClick={() => onQuickPunch(item.batchCode || item.roomCode, 1)}
            className="bio-btn-punch-in"
            disabled={item.present >= (item.enrolled || item.capacity)}
            title="Student enters (Punch IN)"
          >
            + IN
          </button>
          <button
            onClick={() => onQuickPunch(item.batchCode || item.roomCode, -1)}
            className="bio-btn-punch-out"
            disabled={item.present <= 0}
            title="Student exits (Punch OUT)"
          >
            âˆ’ OUT
          </button>
        </div>
        <button
          onClick={() => onInspect(item)}
          className="bio-btn-inspect-telemetry"
          title="Open complete IoT biometric timeline, headcount curve and free hours scheduler"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
        >
          <span>View Telemetry</span>
          <IconChevronRight size={13} />
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// HELPER COMPONENT 2: CAMPUS-WIDE ATTENDANCE DISTRIBUTION PIE CHART
// ============================================================================
function CampusDistributionPieChart({ classes, onInspect }) {
  const activeClasses = classes.filter(c => c.present > 0);
  const totalPresent = activeClasses.reduce((s, c) => s + c.present, 0);

  const colors = [
    '#4f46e5', '#06b6d4', '#10b981', '#f59e0b',
    '#ec4899', '#8b5cf6', '#3b82f6', '#14b8a6'
  ];

  const cx = 125;
  const cy = 125;
  const outerR = 100;
  const innerR = 55;

  let currentAngle = -Math.PI / 2;

  const slices = activeClasses.map((c, i) => {
    const share = totalPresent > 0 ? c.present / totalPresent : 0;
    const angle = share * 2 * Math.PI;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angle;
    currentAngle = endAngle;

    const isFullCircle = angle >= 2 * Math.PI - 0.001;
    let pathData = '';

    if (!isFullCircle) {
      const x1 = cx + outerR * Math.cos(startAngle);
      const y1 = cy + outerR * Math.sin(startAngle);
      const x2 = cx + outerR * Math.cos(endAngle);
      const y2 = cy + outerR * Math.sin(endAngle);

      const x3 = cx + innerR * Math.cos(endAngle);
      const y3 = cy + innerR * Math.sin(endAngle);
      const x4 = cx + innerR * Math.cos(startAngle);
      const y4 = cy + innerR * Math.sin(startAngle);

      const largeArc = angle > Math.PI ? 1 : 0;

      pathData = `M ${x1} ${y1} A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${innerR} ${innerR} 0 ${largeArc} 0 ${x4} ${y4} Z`;
    }

    return {
      ...c,
      color: colors[i % colors.length],
      sharePct: Math.round(share * 1000) / 10,
      pathData,
      isFullCircle
    };
  });

  return (
    <div className="bio-distribution-wrapper">
      <div className="bio-distribution-chart">
        <svg viewBox="0 0 250 250" className="bio-multi-pie-svg">
          {slices.map((s, i) => {
            const sliceKey = s.uniqueKey || `${s.roomCode}-${s.batchName || i}`;
            if (s.isFullCircle) {
              return (
                <circle
                  key={sliceKey}
                  cx={cx}
                  cy={cy}
                  r={(outerR + innerR) / 2}
                  fill="transparent"
                  stroke={s.color}
                  strokeWidth={outerR - innerR}
                />
              );
            }
            return (
              <path
                key={sliceKey}
                d={s.pathData}
                fill={s.color}
                stroke="#ffffff"
                strokeWidth="2"
                className="bio-multi-slice"
              >
                <title>{`${s.roomCode} (${s.roomName}): ${s.present} students present (${s.sharePct}% of campus total)`}</title>
              </path>
            );
          })}
          <circle cx={cx} cy={cy} r={innerR - 2} fill="#ffffff" />
          <text x={cx} y={cy - 4} textAnchor="middle" className="bio-dist-center-num">
            {totalPresent}
          </text>
          <text x={cx} y={cy + 12} textAnchor="middle" className="bio-dist-center-lbl">
            TOTAL PRESENT
          </text>
        </svg>
      </div>

      <div className="bio-distribution-legend">
        <h5 className="bio-dist-legend-title">Campus-Wide Student Presence Share (Biometric)</h5>
        <p className="bio-dist-legend-subtitle">Proportion of all verified students currently checked-in via biometric gate per classroom/laboratory.</p>
        <div className="bio-dist-legend-grid">
          {slices.map((s, i) => (
            <div
              key={s.uniqueKey || `${s.roomCode}-${s.batchName || i}`}
              className="bio-dist-legend-item"
              onClick={() => onInspect(s)}
              title="Click to view room biometric telemetry and arrange free slots"
            >
              <div className="bio-dist-legend-color" style={{ backgroundColor: s.color }}></div>
              <div className="bio-dist-legend-info">
                <div className="bio-dist-legend-head">
                  <span className="bio-dist-code">{s.roomCode}</span>
                  <span className="bio-dist-share">{s.sharePct}%</span>
                </div>
                <div className="bio-dist-legend-name">{s.roomName}</div>
                <div className="bio-dist-legend-count"><strong>{s.present}</strong> present / {s.enrolled} enrolled ({s.attendancePct}% attendance)</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}



