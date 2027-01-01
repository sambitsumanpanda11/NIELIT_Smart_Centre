import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import RoomDigitalTwin3D from './digitalTwin/RoomDigitalTwin3D';
import DroneLab3DView from './digitalTwin/DroneLab3DView';
import ServerRoom3DView from './digitalTwin/ServerRoom3DView';
import StaffLounge3DView from './digitalTwin/StaffLounge3DView';
import MainLobby3DView from './digitalTwin/MainLobby3DView';
import IncubationCentre3DView from './digitalTwin/IncubationCentre3DView';
import SeminarHall3DView from './digitalTwin/SeminarHall3DView';
import Auditorium3DView from './digitalTwin/Auditorium3DView';
import IoTLab3DView from './digitalTwin/IoTLab3DView';
import VlsiLab3DView from './digitalTwin/VlsiLab3DView';
import { buildRoomLayout } from './digitalTwin/roomLayoutAdapter';
import { isTeachingRoom } from '../utils/roomClassification';
import './DigitalTwinFloorMap.css';

export default function DigitalTwinFloorMap({
  rooms: propRooms = [],
  batches: propBatches = [],
  courses: propCourses = [],
  faculty: propFaculty = [],
  equipment: propEquipment = [],
  pcOccupancy = null,
  classesAttendance = null,
  urlRoomCode = null,
  roomsLoaded = true,
  roomsLoadError = '',
  onRetryLoadRooms = null,
  enrichedRooms: propEnrichedRooms = [],
  selectedRoom: externalSelectedRoom,
  setSelectedRoom: externalSetSelectedRoom,
  appliedPlan = null,
  onApplyOptimization,
  onResetSchedule,
  onTriggerOptimisation,
  onNavigateRegistry
}) {
  const navigate = useNavigate();
  const [internalSelectedRoom, setInternalSelectedRoom] = useState(null);
  const selectedRoom = externalSelectedRoom !== undefined ? externalSelectedRoom : internalSelectedRoom;
  const setSelectedRoom = externalSetSelectedRoom || setInternalSelectedRoom;
  const [showOptimizationModal, setShowOptimizationModal] = useState(false);
  const [showRoomInterior, setShowRoomInterior] = useState(false);
  const [selectedRoomAsset, setSelectedRoomAsset] = useState(null);
  const [selectedPcId, setSelectedPcId] = useState(null);
  const [droneLabSummary, setDroneLabSummary] = useState(null);
  const [iotLabSummary, setIotLabSummary] = useState(null);

  // Prevent a second outer scrollbar on the page behind the fullscreen room modal
  useEffect(() => {
    if (!showRoomInterior) return undefined;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, [showRoomInterior]);


  // Zoom scale state for interactive canvas
  const [zoomScale, setZoomScale] = useState(1);
  const handleZoomIn = () => setZoomScale(prev => Math.min(1.4, prev + 0.1));
  const handleZoomOut = () => setZoomScale(prev => Math.max(0.8, prev - 0.1));

  // --------------------------------------------------------------------------
  // DYNAMIC LOOKUP OF ACTUAL POSTGRESQL DATABASE FACILITIES & ENTITIES
  // --------------------------------------------------------------------------
  const dbRoomMap = useMemo(() => {
    const map = {};

    const sourceList = (Array.isArray(propEnrichedRooms) && propEnrichedRooms.length > 0)
      ? propEnrichedRooms
      : (Array.isArray(propRooms) ? propRooms : []);

    sourceList.forEach(r => {
      const code = (r.room_number || r.code || '').toUpperCase().trim();
      if (code) {
        map[code] = r;
        // Normalize synonyms (e.g. LAB-1 vs LAB-01)
        if (code === 'LAB-1') map['LAB-01'] = r;
        if (code === 'LAB-01') map['LAB-1'] = r;
        if (code === 'LAB-2') map['LAB-02'] = r;
        if (code === 'LAB-02') map['LAB-2'] = r;
        if (code === 'LAB-3') map['LAB-03'] = r;
        if (code === 'LAB-03') map['LAB-3'] = r;
        if (code === '101') map['CR-101'] = r;
        if (code === '102') map['CR-102'] = r;
      }
      if (r.id) map[`ID_${r.id}`] = r;
      if (r.room_name) map[r.room_name.toLowerCase()] = r;
    });

    return map;
  }, [propEnrichedRooms, propRooms]);

  // Master layout rooms combining predefined blueprint geometry with dynamic DB-positioned rooms
  const { blueprintRooms, unplacedRooms } = useMemo(() => {
    // Helper to find live database entity or fallback to calibrated default
    const getDbData = (codes = [], defaultName, defaultCode, defaultCap, defaultBatch, defaultCourse, defaultFaculty, defaultEq) => {
      let matched = null;
      for (const c of codes) {
        if (dbRoomMap[c.toUpperCase()]) {
          matched = dbRoomMap[c.toUpperCase()];
          break;
        }
      }

      const id = matched?.id;
      const code = matched?.room_number || matched?.code || defaultCode;
      const name = matched?.room_name || matched?.name || defaultName;
      const seats = Number(matched?.capacity) || Number(matched?.seats) || defaultCap;
      const util = matched?.utilNum !== undefined ? matched?.utilNum : (parseInt(matched?.util) || 70);
      const batch = matched?.currentBatch || matched?.batch || defaultBatch;
      const course = matched?.course || defaultCourse;
      const fac = matched?.faculty || defaultFaculty;
      const equipment = Array.isArray(matched?.equipment) ? matched.equipment.join(', ') : (matched?.equipment || defaultEq);

      return { id, code, name, seats, util, batch, course, faculty: fac, equipment };
    };

    // 1. LAB-1 (Computer Lab 1 from DB)
    const lab1 = getDbData(
      ['LAB-1', 'LAB-01', 'id_3'],
      'Computer Lab 1',
      'LAB-1',
      30,
      'Python Batch 01 (PY-B01)',
      'PY-101 — Python Programming',
      'Bijaylaxmi Behera (Junior Faculty)',
      '30× Core i7 Desktops, 1× AI Compute Node, 4K Projector'
    );

    // 2. LAB-2 (Computer Lab 2 from DB)
    const lab2 = getDbData(
      ['LAB-2', 'LAB-02', 'id_4'],
      'Computer Lab 2',
      'LAB-2',
      30,
      'Web Development Batch 01 (WEB-B01)',
      'WEB-101 — Web Development',
      'Anil Kumar Shaw (Director Incharge)',
      '30× Full-Stack Dev Workstations, Cloud Sandbox Nodes'
    );

    // 3. LAB-3 (AI and Data Lab from DB)
    const lab3 = getDbData(
      ['LAB-3', 'LAB-03', 'id_5'],
      'AI and Data Lab',
      'LAB-3',
      30,
      'AIML Batch 01 (AIML-B01)',
      'AIML-101 — Artificial Intelligence & Machine Learning',
      'Sayantan Mandal (Scientist-C)',
      '30× GPU Workstations, Tensor Processing Cluster'
    );

    // 4. Room 101 (Classroom 101 from DB)
    const cr101 = getDbData(
      ['101', 'CR-101', 'id_1'],
      'Classroom 101',
      '101',
      40,
      'Database Batch 01 (DB-B01)',
      'DB-101 — Database Management',
      'Anil Kumar Shaw (Director Incharge)',
      '40× Tiered Study Desks, Smart Interactive Whiteboard'
    );

    // 5. Room 102 (Classroom 102 from DB)
    const cr102 = getDbData(
      ['102', 'CR-102', 'id_2'],
      'Classroom 102',
      '102',
      40,
      'IOT Batch 01 (IOT-B01)',
      'IoT-101 — Internet of Things',
      'Harihar Dash (Scientist-C)',
      '40× Study Desks, IoT Sensor Development Benches'
    );

    // 6. SRV-G00 (Server & Tech Hub from DB)
    const srvDb = getDbData(
      ['SRV-G00', 'id_15'],
      'Server & Tech Hub',
      'SRV-G00',
      10,
      'Campus Core Server & Firewall Operations',
      'Enterprise Cloud & Data Security',
      'Kaushik Mohanty (Lab Instructor)',
      '4× HPE ProLiant Gen10 Rack Servers, FortiGate 100F'
    );

    const predefinedRooms = [
      // =======================================================================
      // LEFT WING ROOMS (Database Facilities)
      // =======================================================================
      {
        id: 'cr101',
        dbId: cr101.id || 1,
        code: cr101.code,
        name: cr101.name, // "Classroom 101"
        subName: `(${cr101.code})`,
        displayName: `${cr101.name} (${cr101.code})`,
        wing: 'Left Wing',
        type: 'Classroom',
        seats: cr101.seats,
        present: Math.round(cr101.seats * 0.7),
        util: cr101.util || 70,
        statusTag: '',
        statusType: 'normal',
        batch: cr101.batch,
        course: cr101.course,
        faculty: cr101.faculty,
        equipment: cr101.equipment,
        hardwareLog: `${cr101.seats} Desktops & Audio System Online`,
        serverStatus: 'Active (Nominal)',
        rect: { x: 104, y: 130, w: 122, h: 72 },
        door: { x: 226, y: 165, type: 'right' }
      },
      {
        id: 'lab1',
        dbId: lab1.id || 3,
        code: lab1.code,
        name: lab1.name, // "Computer Lab 1"
        subName: `(${lab1.code})`,
        displayName: `${lab1.name} (${lab1.code})`,
        wing: 'Left Wing',
        type: 'Computer Lab',
        seats: lab1.seats,
        present: Math.round(lab1.seats * ((lab1.util ?? 0) / 100)),
        util: lab1.util ?? 0,
        statusTag: (lab1.util >= 85)
          ? '' : '',
        statusType: (lab1.util >= 85) ? 'conflict' : 'stable',
        batch: (appliedPlan && (lab1.code === 'LAB-1' || lab1.code === 'LAB-01'))
          ? `${lab1.batch} (Buffer Relieved)`
          : lab1.batch,
        course: lab1.course,
        faculty: lab1.faculty,
        equipment: lab1.equipment,
        hardwareLog: (appliedPlan && (lab1.code === 'LAB-1' || lab1.code === 'LAB-01'))
          ? `${lab1.seats} Desktops Online (Load Rebalanced by Engine)`
          : `${lab1.seats} Desktops Online`,
        serverStatus: (appliedPlan && (lab1.code === 'LAB-1' || lab1.code === 'LAB-01'))
          ? 'Active (Nominal, Rebalanced)'
          : ((lab1.util ?? 0) >= 85 ? 'Active (1 Node down)' : 'Active (Nominal)'),
        rect: { x: 104, y: 220, w: 122, h: 92 },
        door: { x: 226, y: 265, type: 'right' }
      },
      {
        id: 'seminarLeft',
        dbId: null,
        code: 'AUD-G10',
        name: 'Seminar Hall',
        subName: '(AUD-G10)',
        displayName: 'Seminar Hall (AUD-G10)',
        wing: 'Left Wing',
        type: 'Seminar Hall',
        seats: 120,
        present: 92,
        util: 77,
        statusTag: '',
        statusType: 'normal',
        batch: 'AI & Industry 4.0 Orientation',
        course: 'Executive Seminar Program',
        faculty: 'Anil Kumar Shaw (Director Incharge)',
        equipment: 'Dual 4K Projectors, Line-Array Sound System',
        hardwareLog: 'Bose Sound & AV Array Online',
        serverStatus: 'Active (Nominal)',
        rect: { x: 104, y: 330, w: 122, h: 75 },
        door: { x: 226, y: 365, type: 'right' }
      },
      {
        id: 'cr102',
        dbId: cr102.id || 2,
        code: cr102.code,
        name: cr102.name, // "Classroom 102"
        subName: `(${cr102.code})`,
        displayName: `${cr102.name} (${cr102.code})`,
        wing: 'Left Wing',
        type: 'Classroom',
        seats: cr102.seats,
        present: 22,
        util: cr102.util || 55,
        statusTag: '',
        statusType: 'normal',
        batch: cr102.batch,
        course: cr102.course,
        faculty: cr102.faculty,
        equipment: cr102.equipment,
        hardwareLog: `${cr102.seats} Study Desks & IoT Kits Online`,
        serverStatus: 'Active (Nominal)',
        rect: { x: 104, y: 422, w: 122, h: 78 },
        door: { x: 226, y: 460, type: 'right' }
      },

      // =======================================================================
      // CENTER CORE: SMART CENTRE
      // =======================================================================
      {
        id: 'seminarTop',
        dbId: null,
        code: 'AUD-CTR',
        name: 'Main Auditorium',
        subName: '(Smart Centre)',
        displayName: 'Main Auditorium (Smart Centre)',
        wing: 'Smart Centre',
        type: 'Auditorium',
        seats: 150,
        present: 112,
        util: 75,
        statusTag: '',
        statusType: 'normal',
        batch: 'Placement Drive & Executive Orientation',
        course: 'Professional Development Orientation',
        faculty: 'Anil Kumar Shaw (Director Incharge)',
        equipment: 'Dual Laser 4K Projectors, Crestron Controller, Bose Audio',
        hardwareLog: 'Acoustic Sound Array Online',
        serverStatus: 'Active (Nominal)',
        rect: { x: 330, y: 115, w: 124, h: 86 },
        door: { x: 390, y: 201, type: 'bottom' }
      },
      {
        id: 'lab3',
        dbId: lab3.id || 5,
        code: lab3.code,
        name: lab3.name, // "AI and Data Lab"
        subName: `(${lab3.code})`,
        displayName: `${lab3.name} (${lab3.code})`,
        wing: 'Smart Centre',
        type: 'Computer Lab',
        seats: lab3.seats,
        present: Math.round(lab3.seats * ((lab3.util ?? 0) / 100)),
        util: lab3.util ?? 0,
        statusTag: (appliedPlan && (lab3.code === 'LAB-3' || lab3.code === 'LAB-03'))
          ? 'Optimized / Active'
          : '',
        statusType: (appliedPlan && (lab3.code === 'LAB-3' || lab3.code === 'LAB-03'))
          ? 'stable'
          : ((lab3.util ?? 0) < 40 ? 'standby' : 'normal'),
        batch: (appliedPlan && (lab3.code === 'LAB-3' || lab3.code === 'LAB-03'))
          ? `${lab3.batch} + IoT Practical Session`
          : lab3.batch,
        course: lab3.course,
        faculty: lab3.faculty,
        equipment: lab3.equipment,
        hardwareLog: (appliedPlan && (lab3.code === 'LAB-3' || lab3.code === 'LAB-03'))
          ? '30 GPU Desktops Active (Rebalanced Training Load)'
          : '23 Desktops Online (7 driver updates pending)',
        serverStatus: (appliedPlan && (lab3.code === 'LAB-3' || lab3.code === 'LAB-03'))
          ? 'Tensor Cluster Active (Nominal)'
          : 'Tensor Cluster Standby',
        rect: { x: 330, y: 245, w: 124, h: 90 },
        door: { x: 390, y: 335, type: 'double' }
      },
      {
        id: 'incubation',
        dbId: null,
        code: 'INC-01',
        name: 'Incubation Centre',
        subName: '(Startups)',
        displayName: 'Incubation Centre (Startups)',
        wing: 'Smart Centre',
        type: 'Incubation',
        seats: 25,
        present: 18,
        util: 72,
        statusTag: '',
        statusType: 'normal',
        batch: 'Student Startup Incubator Cohort',
        course: 'Industry 4.0 Entrepreneurship',
        faculty: 'Harihar Dash (Scientist-C)',
        equipment: 'Agile Collaborative Pods, High-Speed Wi-Fi 6',
        hardwareLog: 'Collaborative Sandbox Pods Online',
        serverStatus: 'Active (Nominal)',
        rect: { x: 246, y: 402, w: 92, h: 78 },
        door: { x: 292, y: 402, type: 'top' }
      },
      {
        id: 'centerRoom',
        dbId: null,
        code: 'LOBBY',
        name: 'Main Lobby',
        subName: '(Entrance)',
        displayName: 'Main Lobby & Smart Reception',
        wing: 'Smart Centre',
        type: 'Lobby',
        seats: 0,
        present: 12,
        util: 60,
        statusTag: '',
        statusType: 'normal',
        batch: 'Biometric Access & Registration Kiosk',
        course: 'Campus Infrastructure Portal',
        faculty: 'Kaushik Mohanty (Lab Instructor)',
        equipment: 'Biometric Access Turnstiles, Info Kiosk',
        hardwareLog: 'Biometric Turnstiles Online',
        serverStatus: 'Active (Nominal)',
        rect: { x: 348, y: 416, w: 88, h: 64 },
        door: { x: 392, y: 416, type: 'double' }
      },
      {
        id: 'staffLounge',
        dbId: null,
        code: 'STAFF-LOUNGE',
        name: 'Staff Lounge',
        subName: '(Faculty)',
        displayName: 'Staff Lounge (Faculty)',
        wing: 'Smart Centre',
        type: 'Lounge',
        seats: 20,
        present: 14,
        util: 70,
        statusTag: '',
        statusType: 'normal',
        batch: 'Faculty Research & Consultation Hub',
        course: 'Faculty Mentorship Portal',
        faculty: 'Madhusmita Mohanty (Senior Faculty)',
        equipment: 'Ergonomic Seating, Network Workstations',
        hardwareLog: 'Faculty LAN Stations Online',
        serverStatus: 'Active (Nominal)',
        rect: { x: 446, y: 402, w: 92, h: 78 },
        door: { x: 492, y: 402, type: 'top' }
      },

      // =======================================================================
      // RIGHT WING ROOMS (Database Facilities)
      // =======================================================================
      {
        id: 'serverHub',
        dbId: srvDb.id || 15,
        code: srvDb.code,
        name: srvDb.name,
        subName: `(${srvDb.code})`,
        displayName: `${srvDb.name} (${srvDb.code})`,
        wing: 'Right Wing',
        type: 'Infrastructure',
        seats: srvDb.seats,
        present: 4,
        util: srvDb.util || 95,
        statusTag: '',
        statusType: 'stable',
        batch: srvDb.batch,
        course: srvDb.course,
        faculty: srvDb.faculty,
        equipment: srvDb.equipment,
        hardwareLog: '4x Rack Servers Online',
        serverStatus: 'Active (Nominal)',
        rect: { x: 560, y: 130, w: 122, h: 72 },
        door: { x: 560, y: 165, type: 'left' }
      },
      {
        id: 'lab2',
        dbId: lab2.id || 4,
        code: lab2.code,
        name: lab2.name, // "Computer Lab 2"
        subName: `(${lab2.code})`,
        displayName: `${lab2.name} (${lab2.code})`,
        wing: 'Right Wing',
        type: 'Computer Lab',
        seats: lab2.seats,
        present: 24,
        util: lab2.util || 74,
        statusTag: '',
        statusType: 'stable',
        batch: lab2.batch,
        course: lab2.course,
        faculty: lab2.faculty,
        equipment: lab2.equipment,
        hardwareLog: `${lab2.seats} Desktops Online`,
        serverStatus: 'Active (Nominal)',
        rect: { x: 560, y: 220, w: 122, h: 92 },
        door: { x: 560, y: 265, type: 'left' }
      },
      {
        id: 'labIoT',
        dbId: null, // Must bind dynamically by room_code ('LAB-IoT'), never by hard-coded DB ID
        code: 'LAB-IoT',
        name: 'IoT Innovation Lab',
        subName: '(LAB-IoT)',
        displayName: 'IoT Innovation Lab (LAB-IoT)',
        wing: 'Right Wing',
        type: 'IoT Lab',
        seats: 30,
        present: 0,
        util: 0,
        statusTag: '',
        statusType: 'normal',
        batch: '',
        course: '',
        faculty: '',
        equipment: '',
        hardwareLog: '',
        serverStatus: '',
        rect: { x: 560, y: 330, w: 122, h: 75 },
        door: { x: 560, y: 365, type: 'left' }
      },
      {
        id: 'labVLSI',
        dbId: null, // Must bind dynamically by room_code ('LAB-VLSI'), never by hard-coded DB ID
        code: 'LAB-VLSI',
        name: 'VLSI Lab',
        subName: '(LAB-VLSI)',
        displayName: 'VLSI Lab (LAB-VLSI)',
        wing: 'Right Wing',
        type: 'Computer Lab',
        seats: 30,
        present: 20,
        util: 67,
        statusTag: '',
        statusType: 'normal',
        batch: 'VLSI Digital Circuit Design Cohort',
        course: 'VLSI-101 — Digital Systems & ASIC Design',
        faculty: 'Madhusmita Mohanty (Senior Faculty)',
        equipment: '30× EDA Simulation Nodes, Dual Displays',
        hardwareLog: '30 Simulation Nodes Online',
        serverStatus: 'Active (Nominal)',
        rect: { x: 560, y: 422, w: 122, h: 78 },
        door: { x: 560, y: 460, type: 'left' }
      }
    ];

    // Normalize helper for matching DB rooms against predefined rooms without duplicates
    const normCode = (v) =>
      String(v ?? '').trim().toUpperCase().replace(/^LAB-0(\d+)$/, 'LAB-$1').replace(/^CR-(\d+)$/, '$1');

    const sourceList = (Array.isArray(propRooms) && propRooms.length > 0)
      ? propRooms
      : (Array.isArray(propEnrichedRooms) ? propEnrichedRooms : []);

    const enrichedById = new Map(
      (Array.isArray(propEnrichedRooms) ? propEnrichedRooms : []).map((r) => [Number(r.id), r])
    );

    const hasValidCoords = (r) => {
      if (!r) return false;
      const vals = [r.map_x, r.map_y, r.map_width, r.map_height];
      if (vals.some((v) => v === null || v === undefined || v === '')) return false;
      const [x, y, w, h] = vals.map(Number);
      if (![x, y, w, h].every(Number.isFinite)) return false;
      return x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 780 && y + h <= 570;
    };

    const dbById = new Map(sourceList.map((r) => [Number(r.id), r]));
    const dbByCode = new Map(
      sourceList
        .filter((r) => r.room_number || r.code)
        .map((r) => [normCode(r.room_number || r.code), r])
    );

    const handledDbIds = new Set();
    const visiblePredefined = [];


    predefinedRooms.forEach((pRoom) => {
      const matchedDb =
        (pRoom.dbId && dbById.get(Number(pRoom.dbId))) ||
        dbByCode.get(normCode(pRoom.code)) ||
        null;

      if (matchedDb) {
        handledDbIds.add(Number(matchedDb.id));
        if (matchedDb.map_visible === false) {
          return; // Hidden by administrator
        }
        const rect = hasValidCoords(matchedDb)
          ? {
            x: Number(matchedDb.map_x),
            y: Number(matchedDb.map_y),
            w: Number(matchedDb.map_width),
            h: Number(matchedDb.map_height),
          }
          : pRoom.rect;
        visiblePredefined.push({
          ...pRoom,
          dbId: matchedDb.id,
          code: matchedDb.room_number || matchedDb.code || pRoom.code,
          name: matchedDb.room_name || matchedDb.name || pRoom.name,
          displayName: `${matchedDb.room_name || matchedDb.name || pRoom.name} (${matchedDb.room_number || matchedDb.code || pRoom.code})`,
          rect,
        });
      } else {
        visiblePredefined.push(pRoom);
      }
    });

    const dynamicRooms = [];
    const nextUnplaced = [];

    sourceList.forEach((dbRoom) => {
      if (!dbRoom || handledDbIds.has(Number(dbRoom.id))) return;
      if (String(dbRoom.status || 'Active').toLowerCase() === 'inactive') return;

      const enriched = enrichedById.get(Number(dbRoom.id));
      const code = dbRoom.room_number || dbRoom.code || `RM-${dbRoom.id}`;
      const name = dbRoom.room_name || dbRoom.name || `Room ${code}`;
      const seats = Number(dbRoom.capacity ?? enriched?.seats) || 30;
      const util = enriched?.utilNum !== undefined ? enriched.utilNum : null;

      if (dbRoom.map_visible === false) {
        return;
      }

      if (!hasValidCoords(dbRoom)) {
        nextUnplaced.push({ id: dbRoom.id, code, name, room_type: dbRoom.room_type || 'Room' });
        return;
      }

      dynamicRooms.push({
        id: `db-room-${dbRoom.id}`,
        dbId: dbRoom.id,
        isDynamicDbRoom: true,
        code,
        name,
        subName: `(${code})`,
        displayName: `${name} (${code})`,
        wing: dbRoom.floor_id === 2 ? 'First Floor' : 'Ground Floor',
        type: dbRoom.room_type || 'Classroom',
        seats,
        present: 0,
        util,
        statusTag: 'Database Room',
        statusType: 'normal',
        batch: enriched?.currentBatch || 'Unassigned',
        course: enriched?.course || '—',
        faculty: enriched?.faculty || '—',
        equipment: '',
        hardwareLog: 'Database-backed facility',
        serverStatus: dbRoom.status || 'Active',
        rect: {
          x: Number(dbRoom.map_x),
          y: Number(dbRoom.map_y),
          w: Number(dbRoom.map_width),
          h: Number(dbRoom.map_height),
        },
        door: null,
      });
    });

    return {
      blueprintRooms: [...visiblePredefined, ...dynamicRooms],
      unplacedRooms: nextUnplaced,
    };
  }, [dbRoomMap, propRooms, propEnrichedRooms, appliedPlan]);

  // Active room selection (defaults to Computer Lab 1 to match the reference design)
  const activeRoom = useMemo(() => {
    if (!blueprintRooms.length) return null;
    if (selectedRoom) {
      return blueprintRooms.find(r =>
        r.id === selectedRoom.id ||
        r.code === selectedRoom.code ||
        (selectedRoom.room_number && r.code === selectedRoom.room_number)
      ) || blueprintRooms[1]; // default to Lab 1
    }
    return blueprintRooms[1]; // Computer Lab 1
  }, [blueprintRooms, selectedRoom]);

  // Actual equipment assigned to the selected database room (prefers exact DB room ID, then alias-normalized room code).
  const roomEquipment = useMemo(() => {
    if (!activeRoom) return [];

    const normalizeRoomCode = (value) =>
      String(value ?? "").trim().toUpperCase().replace(/^LAB-0(\d+)$/, "LAB-$1").replace(/^CR-(\d+)$/, "$1");

    const dbId = Number(activeRoom.dbId);
    let targetRoomId = Number.isFinite(dbId) && dbId > 0 ? dbId : null;

    if (!targetRoomId) {
      const activeCode = normalizeRoomCode(activeRoom.code);
      const databaseRoom = propRooms.find((room) => {
        const roomNumber = normalizeRoomCode(room.room_number || room.code);
        return roomNumber === activeCode;
      });
      targetRoomId = databaseRoom?.id ? Number(databaseRoom.id) : null;
    }

    if (!targetRoomId) return [];

    return propEquipment.filter(
      (item) => Number(item.room_id) === targetRoomId
    );
  }, [activeRoom, propRooms, propEquipment]);

  // Live PC occupancy for LAB-1 (3), LAB-2 (4), and LAB-3 / AI LAB (5)
  const activeLabPcData = useMemo(() => {
    if (!activeRoom || !pcOccupancy?.rooms || !Array.isArray(pcOccupancy.rooms)) return null;
    const dbId = Number(activeRoom.dbId);
    const normalize = (v) =>
      String(v ?? '').trim().toUpperCase().replace(/^LAB-0(\d+)$/, 'LAB-$1');
    const code = normalize(activeRoom.code);
    return (
      pcOccupancy.rooms.find(
        (r) => (dbId > 0 && Number(r.room_id) === dbId) || normalize(r.room_code) === code
      ) || null
    );
  }, [activeRoom, pcOccupancy]);

  const activeLabOccupancyPct = useMemo(() => {
    if (!activeLabPcData || !activeLabPcData.total_pcs) return 0;
    if (activeLabPcData.occupancy_pct != null) return activeLabPcData.occupancy_pct;
    return Math.round((Number(activeLabPcData.occupied_pcs || 0) / Number(activeLabPcData.total_pcs)) * 1000) / 10;
  }, [activeLabPcData]);

  const selectedPc = useMemo(() => {
    if (!activeLabPcData?.pcs || selectedPcId == null) return null;
    return activeLabPcData.pcs.find((p) => Number(p.equipment_id) === Number(selectedPcId)) || null;
  }, [activeLabPcData, selectedPcId]);

  const selectedMasterPc = useMemo(() => {
    const master = activeLabPcData?.master_pc;
    if (!master || selectedPcId == null) return null;
    return Number(master.equipment_id) === Number(selectedPcId) ? master : null;
  }, [activeLabPcData, selectedPcId]);

  const formatPcTimestamp = (value) => {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);

    return `${parsed.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })} IST`;
  };

  // Match the active room's live headcount from /biometrics/classes-attendance
  // (shared single source of truth with the Dashboard).
  const activeRoomAttendance = useMemo(() => {
    if (!activeRoom || !Array.isArray(classesAttendance)) return null;
    const dbId = Number(activeRoom.dbId);
    const normalize = (v) =>
      String(v ?? '').trim().toUpperCase().replace(/^LAB-0(\d+)$/, 'LAB-$1').replace(/^CR-(\d+)$/, '$1');
    const code = normalize(activeRoom.code);
    return (
      classesAttendance.find(
        (c) => (dbId > 0 && Number(c.room_id) === dbId) || normalize(c.room_code || c.room_number) === code
      ) || null
    );
  }, [activeRoom, classesAttendance]);

  // Single data-driven 3D room model built from PostgreSQL room + equipment + live PC occupancy + attendance headcount
  const activeRoomTwin = useMemo(() => {
    if (!activeRoom) return null;
    return buildRoomLayout({
      room: activeRoom,
      labPcData: activeLabPcData,
      roomEquipment,
      attendance: activeRoomAttendance,
    });
  }, [activeRoom, activeLabPcData, roomEquipment, activeRoomAttendance]);

  const renderPcWorkstation = (pc, index, bankOffset = 0) => {
    const st = String(pc.status || 'VACANT').toLowerCase();
    const isSelected = Number(selectedPcId) === Number(pc.equipment_id);
    const workstationNumber = String(bankOffset + index + 1).padStart(2, '0');

    return (
      <button
        key={pc.equipment_id}
        type="button"
        className={`dt-lab-desk ${st}${isSelected ? ' selected' : ''}`}
        onClick={() => {
          setSelectedPcId(pc.equipment_id);
          setSelectedRoomAsset(null);
        }}
        title={`${pc.asset_code || pc.equipment_name} ? ${pc.status}${pc.student_name ? ` ? ${pc.student_name}` : ''}`}
      >
        <span className="dt-lab-desk-number">WS-{workstationNumber}</span>
        <span className="dt-lab-desk-monitor">
          <svg viewBox="0 0 48 38" aria-hidden="true">
            <rect x="4" y="2" width="40" height="25" rx="3" />
            <path d="M24 27v6m-9 2h18" />
          </svg>
        </span>
        <span className="dt-lab-desk-keyboard" />
        <span className="dt-lab-desk-code">{pc.asset_code || pc.equipment_name}</span>
        <span className="dt-lab-desk-state">{pc.status || 'VACANT'}</span>
        <span className="dt-lab-desk-student">
          {pc.status === 'OCCUPIED'
            ? (pc.student_name || pc.student_id || 'Occupied')
            : pc.status === 'OFFLINE'
              ? 'Unavailable'
              : 'Available'}
        </span>
        <span className="dt-lab-desk-chair" aria-hidden="true" />
      </button>
    );
  };

  // Separate non-PC assets (Smart Boards, UPS, Projectors, etc.) when dedicated PC section is shown
  const nonPcRoomEquipment = useMemo(() => {
    if (!activeLabPcData) return roomEquipment;
    return roomEquipment.filter(
      (item) => String(item.category || '').trim().toLowerCase() !== 'computer'
    );
  }, [activeLabPcData, roomEquipment]);

  // Handle room button click

  const normalizedUrlCode = useMemo(() => {
    if (!urlRoomCode) return null;
    try {
      return decodeURIComponent(urlRoomCode).trim().toLowerCase();
    } catch {
      return String(urlRoomCode).trim().toLowerCase();
    }
  }, [urlRoomCode]);

  const urlMatchedRoom = useMemo(() => {
    if (!normalizedUrlCode) return null;
    return blueprintRooms.find((r) =>
      String(r.code || '').trim().toLowerCase() === normalizedUrlCode ||
      String(r.name || '').trim().toLowerCase() === normalizedUrlCode
    ) || null;
  }, [normalizedUrlCode, blueprintRooms]);

  useEffect(() => {
    if (!normalizedUrlCode) {
      setShowRoomInterior(false);
      return;
    }
    if (urlMatchedRoom) {
      setSelectedRoom(urlMatchedRoom);
      setSelectedRoomAsset(null);
      setSelectedPcId(null);
      setShowRoomInterior(true);
    }
  }, [normalizedUrlCode, urlMatchedRoom, setSelectedRoom]);

  const handleSelectRoom = (room) => {
    setSelectedRoom(room);
    setSelectedRoomAsset(null);
    setSelectedPcId(null);
    setShowRoomInterior(true);
    if (room?.code) {
      navigate(`/digital-twin/${encodeURIComponent(String(room.code))}`);
    }
  };

  return (
    <div className="dt-blueprint-container">
      <div className="dt-blueprint-wrapper">

        {/* Active Optimization Plan Banner */}
        {appliedPlan && (
          <div className="dt-plan-active-banner">
            <div className="dt-plan-banner-left">
              <div className="dt-plan-pulse-dot"></div>
              <div className="dt-plan-banner-text">
                <div className="dt-plan-banner-heading">
                  <span>Optimization Engine Plan Active</span>
                  <span className="dt-plan-banner-time">Applied at {appliedPlan.appliedAt || 'recently'}</span>
                </div>
                <span className="dt-plan-banner-desc">
                  {appliedPlan.summary || 'Training load rebalanced from LAB-1 (relieved to 72%) to LAB-3 (raised to 70%).'}
                </span>
              </div>
            </div>
            <div className="dt-plan-banner-actions">
              {onResetSchedule && (
                <button
                  type="button"
                  onClick={onResetSchedule}
                  className="dt-plan-reset-btn"
                  title="Revert timetable back to baseline"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M23 4v6h-6"></path>
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                  </svg>
                  <span>Reset Schedule</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* MAIN BODY: 2D ARCHITECTURAL CANVAS (LEFT) + LIVE METRICS (RIGHT) */}
        {/* ================================================================= */}
        {normalizedUrlCode && !roomsLoaded && (
          <div style={{ margin: '12px 18px 0', padding: '12px 16px', borderRadius: 10, background: '#f8fafc', border: '1px solid #cbd5e1', color: '#334155', fontSize: 13 }}>
            Loading room details...
          </div>
        )}
        {normalizedUrlCode && roomsLoaded && roomsLoadError && (
          <div style={{ margin: '12px 18px 0', padding: '12px 16px', borderRadius: 10, background: '#fee2e2', border: '1px solid #fca5a5', color: '#991b1b', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span>{roomsLoadError}</span>
            {onRetryLoadRooms && (
              <button type="button" onClick={onRetryLoadRooms} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #fca5a5', background: '#ffffff', color: '#991b1b', fontWeight: 700, cursor: 'pointer' }}>
                Retry
              </button>
            )}
          </div>
        )}
        {normalizedUrlCode && roomsLoaded && !roomsLoadError && !urlMatchedRoom && (
          <div style={{ margin: '12px 18px 0', padding: '12px 16px', borderRadius: 10, background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span>Room not found: <strong>{decodeURIComponent(urlRoomCode)}</strong></span>
            <button type="button" onClick={() => navigate('/digital-twin')} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid #fcd34d', background: '#ffffff', color: '#92400e', fontWeight: 700, cursor: 'pointer' }}>
              Back to Digital Twin
            </button>
          </div>
        )}

        <div className="dt-main-grid">

          {/* LEFT 2D ARCHITECTURAL BLUEPRINT CANVAS */}
          <div className="dt-canvas-panel">
            <div
              className="dt-svg-viewport"
              style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center', transition: 'transform 0.2s ease' }}
            >
              <svg
                viewBox="0 0 780 570"
                className="dt-blueprint-svg"
                preserveAspectRatio="xMidYMid meet"
              >
                <defs>
                  {/* Blueprint fine grid watermark */}
                  <pattern id="dtGridPattern" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.7" strokeDasharray="2,2" />
                  </pattern>

                  {/* Room glow filters */}
                  <filter id="glowRed" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#e11d48" floodOpacity="0.18" />
                  </filter>
                  <filter id="glowGreen" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#16a34a" floodOpacity="0.18" />
                  </filter>
                  <filter id="glowAmber" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#d97706" floodOpacity="0.18" />
                  </filter>
                </defs>

                {/* Base Blueprint Background */}
                <rect width="780" height="570" fill="#f8fafc" />
                <rect width="780" height="570" fill="url(#dtGridPattern)" opacity="0.95" />

                {/* TECHNICAL CAD DIMENSION LEADERS & LABELS */}
                <g className="dt-cad-dimensions" stroke="#94a3b8" strokeWidth="0.75" fill="#475569">
                  {/* Top overall dimension line */}
                  <line x1="104" y1="46" x2="682" y2="46" />
                  <line x1="104" y1="40" x2="104" y2="52" />
                  <line x1="682" y1="40" x2="682" y2="52" />
                  <line x1="390" y1="40" x2="390" y2="52" strokeDasharray="3,3" />
                  <text x="390" y="42" textAnchor="middle" fontSize="9" fontFamily="monospace" fill="#475569">22500</text>

                  {/* Left overall dimension line */}
                  <line x1="72" y1="130" x2="72" y2="500" />
                  <line x1="66" y1="130" x2="78" y2="130" />
                  <line x1="66" y1="500" x2="78" y2="500" />
                  <text x="64" y="315" textAnchor="middle" fontSize="9" fontFamily="monospace" fill="#475569" transform="rotate(-90,64,315)">18500</text>

                  {/* Right dimension lines */}
                  <line x1="708" y1="130" x2="708" y2="202" />
                  <line x1="702" y1="130" x2="714" y2="130" />
                  <line x1="702" y1="202" x2="714" y2="202" />
                  <text x="720" y="170" textAnchor="start" fontSize="8" fontFamily="monospace" fill="#475569">6000</text>

                  <line x1="708" y1="220" x2="708" y2="312" />
                  <line x1="702" y1="220" x2="714" y2="220" />
                  <line x1="702" y1="312" x2="714" y2="312" />
                  <text x="720" y="270" textAnchor="start" fontSize="8" fontFamily="monospace" fill="#475569">6200</text>

                  <line x1="708" y1="330" x2="708" y2="405" />
                  <line x1="702" y1="330" x2="714" y2="330" />
                  <line x1="702" y1="405" x2="714" y2="405" />
                  <text x="720" y="372" textAnchor="start" fontSize="8" fontFamily="monospace" fill="#475569">4000</text>

                  {/* Bottom dimension segments */}
                  <line x1="104" y1="524" x2="226" y2="524" />
                  <line x1="104" y1="520" x2="104" y2="528" />
                  <line x1="226" y1="520" x2="226" y2="528" />
                  <text x="165" y="536" textAnchor="middle" fontSize="8" fontFamily="monospace" fill="#475569">2600</text>

                  <line x1="560" y1="524" x2="682" y2="524" />
                  <line x1="560" y1="520" x2="560" y2="528" />
                  <line x1="682" y1="520" x2="682" y2="528" />
                  <text x="621" y="536" textAnchor="middle" fontSize="8" fontFamily="monospace" fill="#475569">2500</text>

                  {/* Faint technical engineering drawing notes */}
                  <text x="390" y="552" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="#64748b" letterSpacing="0.08em">
                    NIELIT BHUBANESWAR SMART CAMPUS • ARCHITECTURAL CAD BLUEPRINT • REV 4.2
                  </text>
                  <text x="210" y="90" textAnchor="start" fontSize="7" fontFamily="monospace" fill="#64748b">
                    Building specifications conform to standard fire & evacuation codes (NFPA 101).
                  </text>
                </g>

                {/* ARCHITECTURAL CORRIDORS & HALLWAYS BACKGROUND */}
                <g className="dt-hallways-layer">
                  {/* Left corridor connecting rooms */}
                  <rect x="226" y="130" width="20" height="370" fill="#eef2f7" stroke="#cbd5e1" strokeWidth="1" />
                  <text x="236" y="315" fill="#64748b" fontSize="9" fontFamily="sans-serif" fontWeight="700" letterSpacing="0.16em" textAnchor="middle" transform="rotate(-90,236,315)">
                    HALLWAY
                  </text>

                  {/* Central Top Horizontal Hallway */}
                  <rect x="246" y="201" width="292" height="44" fill="#eef2f7" stroke="#cbd5e1" strokeWidth="1" />
                  <text x="392" y="218" fill="#64748b" fontSize="9" fontFamily="sans-serif" fontWeight="700" letterSpacing="0.16em" textAnchor="middle">
                    Hallway
                  </text>

                  {/* Central Bottom Horizontal Hallway */}
                  <rect x="246" y="335" width="292" height="67" fill="#eef2f7" stroke="#cbd5e1" strokeWidth="1" />
                  <text x="392" y="372" fill="#64748b" fontSize="9" fontFamily="sans-serif" fontWeight="700" letterSpacing="0.16em" textAnchor="middle">
                    Hallway
                  </text>

                  {/* Right corridor connecting rooms */}
                  <rect x="540" y="130" width="20" height="370" fill="#eef2f7" stroke="#cbd5e1" strokeWidth="1" />
                  <text x="550" y="315" fill="#64748b" fontSize="9" fontFamily="sans-serif" fontWeight="700" letterSpacing="0.16em" textAnchor="middle" transform="rotate(-90,550,315)">
                    HALLWAY
                  </text>

                  {/* Staircase elements with treads */}
                  {/* Left staircase */}
                  <g className="dt-stairs" stroke="#94a3b8" strokeWidth="1">
                    <rect x="226" y="130" width="20" height="40" fill="#e2e8f0" />
                    {[135, 140, 145, 150, 155, 160, 165].map((y, idx) => (
                      <line key={`st-l-${idx}`} x1="226" y1={y} x2="246" y2={y} />
                    ))}
                  </g>

                  {/* Right staircase */}
                  <g className="dt-stairs" stroke="#94a3b8" strokeWidth="1">
                    <rect x="540" y="130" width="20" height="40" fill="#e2e8f0" />
                    {[135, 140, 145, 150, 155, 160, 165].map((y, idx) => (
                      <line key={`st-r-${idx}`} x1="540" y1={y} x2="560" y2={y} />
                    ))}
                  </g>

                  {/* Central lobby stairs */}
                  <g className="dt-stairs" stroke="#94a3b8" strokeWidth="1">
                    <rect x="348" y="440" width="88" height="40" fill="#e2e8f0" />
                    {[445, 450, 455, 460, 465, 470, 475].map((y, idx) => (
                      <line key={`st-c-${idx}`} x1="365" y1={y} x2="419" y2={y} />
                    ))}
                  </g>

                  {/* Left & Right Internal Void / Courtyards with X cross-hatch */}
                  <g className="dt-voids">
                    <rect x="246" y="245" width="84" height="90" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
                    <line x1="246" y1="245" x2="330" y2="335" stroke="#cbd5e1" strokeWidth="1" />
                    <line x1="330" y1="245" x2="246" y2="335" stroke="#cbd5e1" strokeWidth="1" />

                    <rect x="454" y="245" width="86" height="90" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
                    <line x1="454" y1="245" x2="540" y2="335" stroke="#cbd5e1" strokeWidth="1" />
                    <line x1="540" y1="245" x2="454" y2="335" stroke="#cbd5e1" strokeWidth="1" />
                  </g>
                </g>

                {/* ========================================================= */}
                {/* INTERACTIVE ROOM BOUNDARIES (SVG CAD SHAPES) */}
                {/* ========================================================= */}
                <g className="dt-rooms-layer">
                  {blueprintRooms.map((room) => {
                    const isSelected = activeRoom?.id === room.id || activeRoom?.code === room.code;
                    const { x, y, w, h } = room.rect;

                    // Unified attendance-driven room status rule (priority order):
                    // No DB room -> neutral | Maintenance -> orange | Unavailable -> grey |
                    // Over capacity / real booking conflict -> red | Otherwise -> green.
                    const normCodeForMatch = (v) =>
                      String(v ?? '').trim().toUpperCase().replace(/^LAB-0(\d+)$/, 'LAB-$1').replace(/^CR-(\d+)$/, '$1');
                    const dbRoomMatch = propRooms.find((dr) =>
                      (Number(room.dbId) > 0 && Number(dr.id) === Number(room.dbId)) ||
                      (room.code && normCodeForMatch(dr.room_number || dr.code) === normCodeForMatch(room.code))
                    ) || null;
                    const attMatch = Array.isArray(classesAttendance)
                      ? classesAttendance.find((c) =>
                          (Number(dbRoomMatch?.id || room.dbId) > 0 && Number(c.room_id) === Number(dbRoomMatch?.id || room.dbId)) ||
                          (room.code && normCodeForMatch(c.room_code || c.room_number) === normCodeForMatch(room.code))
                        ) || null
                      : null;

                    let roomFill = '#f8fafc';
                    let roomStroke = '#cbd5e1';
                    let strokeWidth = isSelected ? 2.2 : 1.2;
                    let filterGlow = 'none';
                    let statusDotColor = null;

                    if (dbRoomMatch) {
                      const roomStatusText = String(dbRoomMatch.status || '').trim().toLowerCase();
                      const isMaintenance = roomStatusText.includes('maintenance');
                      if (isMaintenance) {
                        roomFill = 'rgba(245, 158, 11, 0.18)';
                        roomStroke = '#d97706';
                        statusDotColor = '#d97706';
                        filterGlow = 'url(#glowAmber)';
                      } else if (['lounge', 'incubation', 'seminar hall', 'auditorium'].includes(String(dbRoomMatch.room_type || room.type || '').trim().toLowerCase())) {
                        roomFill = '#f1f5f9';
                        roomStroke = '#94a3b8';
                        statusDotColor = '#64748b';
                      } else if (String(dbRoomMatch.room_type || room.type || '').trim().toLowerCase() === 'lobby') {
                        // Lobby stays neutral slate with no status badge unless Maintenance
                        roomFill = '#f1f5f9';
                        roomStroke = '#cbd5e1';
                        statusDotColor = null;
                      } else if (!Array.isArray(classesAttendance) || !attMatch) {
                        roomFill = '#f1f5f9';
                        roomStroke = '#94a3b8';
                        statusDotColor = '#64748b';
                      } else {
                        const occ = Number(attMatch.students_present ?? 0);
                        const cap = Number(attMatch.capacity ?? dbRoomMatch.capacity ?? room.seats ?? 0);
                        const isOverCapacity = cap > 0 && occ > cap;
                        const hasRealConflict = attMatch.has_conflict === true;
                        if (isOverCapacity || hasRealConflict) {
                          roomFill = 'rgba(225, 29, 72, 0.15)';
                          roomStroke = '#e11d48';
                          statusDotColor = '#e11d48';
                          filterGlow = 'url(#glowRed)';
                        } else {
                          roomFill = 'rgba(16, 185, 129, 0.15)';
                          roomStroke = '#16a34a';
                          statusDotColor = '#16a34a';
                          filterGlow = 'url(#glowGreen)';
                        }
                      }
                    }

                    if (isSelected) {
                      strokeWidth = 2.4;
                    }

                    return (
                      <g
                        key={room.id}
                        className={`dt-room-cad-group ${isSelected ? 'dt-room-selected' : ''}`}
                        onClick={() => handleSelectRoom(room)}
                        style={{ cursor: 'pointer' }}
                      >
                        {/* Main Room Boundary Rectangle */}
                        <rect
                          x={x}
                          y={y}
                          width={w}
                          height={h}
                          fill={roomFill}
                          stroke={roomStroke}
                          strokeWidth={strokeWidth}
                          filter={filterGlow}
                          rx={3}
                          className="dt-room-cad-rect"
                        />

                        {/* Door Opening Swing Arc (Quarter circle CAD notation) */}
                        {room.door?.type === 'right' && (
                          <g stroke="#475569" strokeWidth="1.2" fill="none" opacity="0.9">
                            <line x1={x + w} y1={room.door.y - 10} x2={x + w} y2={room.door.y + 10} stroke="#f8fafc" strokeWidth="2.5" />
                            <path d={`M ${x + w} ${room.door.y - 10} A 20 20 0 0 1 ${x + w + 14} ${room.door.y + 10}`} strokeDasharray="2,2" stroke="#64748b" />
                            <line x1={x + w} y1={room.door.y - 10} x2={x + w + 14} y2={room.door.y + 10} stroke="#334155" />
                          </g>
                        )}

                        {room.door?.type === 'left' && (
                          <g stroke="#475569" strokeWidth="1.2" fill="none" opacity="0.9">
                            <line x1={x} y1={room.door.y - 10} x2={x} y2={room.door.y + 10} stroke="#f8fafc" strokeWidth="2.5" />
                            <path d={`M ${x} ${room.door.y - 10} A 20 20 0 0 0 ${x - 14} ${room.door.y + 10}`} strokeDasharray="2,2" stroke="#64748b" />
                            <line x1={x} y1={room.door.y - 10} x2={x - 14} y2={room.door.y + 10} stroke="#334155" />
                          </g>
                        )}

                        {room.door?.type === 'double' && (
                          <g stroke="#475569" strokeWidth="1.2" fill="none" opacity="0.9">
                            <line x1={x + (w / 2) - 15} y1={y + h} x2={x + (w / 2) + 15} y2={y + h} stroke="#f8fafc" strokeWidth="2.5" />
                            <path d={`M ${x + (w / 2) - 12} ${y + h} A 12 12 0 0 0 ${x + (w / 2)} ${y + h + 10}`} stroke="#64748b" strokeDasharray="2,2" />
                            <path d={`M ${x + (w / 2) + 12} ${y + h} A 12 12 0 0 1 ${x + (w / 2)} ${y + h + 10}`} stroke="#64748b" strokeDasharray="2,2" />
                          </g>
                        )}

                        {/* Room Text Label from Database (Centered Inside Shape) */}
                        <text
                          x={x + w / 2}
                          y={y + h / 2 - (room.subName ? 4 : 0)}
                          fill="#0f172a"
                          fontSize={room.name.length > 15 ? "9.5" : "11"}
                          fontWeight="700"
                          textAnchor="middle"
                          fontFamily="sans-serif"
                          className="dt-room-title-text"
                          pointerEvents="none"
                        >
                          {room.name}
                        </text>

                        {room.subName && (
                          <text
                            x={x + w / 2}
                            y={y + h / 2 + 11}
                            fill="#475569"
                            fontSize="9"
                            fontWeight="600"
                            textAnchor="middle"
                            fontFamily="sans-serif"
                            className="dt-room-sub-text"
                            pointerEvents="none"
                          >
                            {room.subName}
                          </text>
                        )}

                        {/* Live occupied / capacity count from /biometrics/classes-attendance (DB rooms only) */}
                        {(() => {
                          if (!dbRoomMatch) return null;
                          if (String(dbRoomMatch.room_type || room.type || '').trim().toLowerCase() === 'lobby') {
                            return null;
                          }
                          if (['lounge', 'incubation', 'seminar hall', 'auditorium'].includes(String(dbRoomMatch.room_type || room.type || '').trim().toLowerCase())) {
                            return (
                              <text
                                x={x + w / 2}
                                y={y + h - 7}
                                fill="#64748b"
                                fontSize="6.8"
                                fontWeight="600"
                                textAnchor="middle"
                                fontFamily="sans-serif"
                                pointerEvents="none"
                              >
                                No attendance data
                              </text>
                            );
                          }
                          if (!Array.isArray(classesAttendance)) {
                            return (
                              <text
                                x={x + w / 2}
                                y={y + h - 7}
                                fill="#64748b"
                                fontSize="7.5"
                                fontWeight="600"
                                textAnchor="middle"
                                fontFamily="sans-serif"
                                pointerEvents="none"
                              >
                                unavailable
                              </text>
                            );
                          }
                          const rDbId = Number(room.dbId);
                          const norm = (v) =>
                            String(v ?? '').trim().toUpperCase().replace(/^LAB-0(\d+)$/, 'LAB-$1').replace(/^CR-(\d+)$/, '$1');
                          const rCode = norm(room.code);
                          const match = classesAttendance.find(
                            (c) => (rDbId > 0 && Number(c.room_id) === rDbId) || norm(c.room_code || c.room_number) === rCode
                          );
                          if (!match) return null;
                          const occ = Number(match.students_present ?? 0);
                          const cap = Number(match.capacity ?? room.seats ?? 0);
                          return (
                            <text
                              x={x + w / 2}
                              y={y + h - 7}
                              fill={occ > 0 ? '#b91c1c' : '#15803d'}
                              fontSize="8"
                              fontWeight="700"
                              textAnchor="middle"
                              fontFamily="sans-serif"
                              pointerEvents="none"
                            >
                              {`${occ} / ${cap} present`}
                            </text>
                          );
                        })()}

                        {/* Clean corner status indicator (only for database-backed rooms, never overlapping neighbors) */}
                        {statusDotColor && (
                          <circle
                            cx={x + w - 9}
                            cy={y + 9}
                            r="4"
                            fill={statusDotColor}
                            pointerEvents="none"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>

                {/* BOTTOM LEFT: NAUTICAL STAR COMPASS & "BUILDING SCALE" */}
                <g className="dt-compass-bottom-left" transform="translate(60, 480)">
                  <circle cx="20" cy="20" r="18" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
                  <circle cx="20" cy="20" r="12" fill="none" stroke="#94a3b8" strokeWidth="0.5" strokeDasharray="1,2" />

                  {/* Star Points */}
                  <polygon points="20,5 23,17 20,20 17,17" fill="#334155" />
                  <polygon points="20,35 23,23 20,20 17,23" fill="#94a3b8" />
                  <polygon points="5,20 17,23 20,20 17,17" fill="#94a3b8" />
                  <polygon points="35,20 23,23 20,20 23,17" fill="#334155" />

                  <text x="20" y="3" textAnchor="middle" fontSize="6.5" fontWeight="bold" fill="#334155">N</text>
                  <text x="20" y="43" textAnchor="middle" fontSize="6" fill="#64748b">S</text>
                  <text x="3" y="22" textAnchor="middle" fontSize="6" fill="#64748b">W</text>
                  <text x="37" y="22" textAnchor="middle" fontSize="6" fill="#64748b">E</text>

                  <rect x="-6" y="46" width="52" height="13" rx="2" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.7" />
                  <text x="20" y="55.5" textAnchor="middle" fontSize="7" fontWeight="bold" fill="#334155" letterSpacing="0.05em">
                    Building Scale
                  </text>
                </g>

                {/* TOP RIGHT: NORTH ARROW COMPASS */}
                <g className="dt-north-arrow" transform="translate(720, 85)">
                  <circle cx="10" cy="18" r="14" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
                  <polygon points="10,6 14,20 10,17 6,20" fill="#0284c7" />
                  <polygon points="10,28 14,20 10,17 6,20" fill="#cbd5e1" />
                  <text x="10" y="3" textAnchor="middle" fontSize="7.5" fontWeight="bold" fill="#0284c7">N</text>
                </g>

                {/* BOTTOM RIGHT: ZOOM CONTROLS (+ / -) */}
                <g className="dt-zoom-controls-svg" transform="translate(712, 514)">
                  <g onClick={handleZoomIn} style={{ cursor: 'pointer' }} title="Zoom In">
                    <rect x="0" y="0" width="22" height="22" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
                    <text x="11" y="15" textAnchor="middle" fontSize="14" fontWeight="bold" fill="#334155">+</text>
                  </g>
                  <g onClick={handleZoomOut} style={{ cursor: 'pointer' }} transform="translate(26, 0)" title="Zoom Out">
                    <rect x="0" y="0" width="22" height="22" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
                    <text x="11" y="14" textAnchor="middle" fontSize="14" fontWeight="bold" fill="#334155">-</text>
                  </g>
                </g>
              </svg>
            </div>
            <div
              style={{
                marginTop: '10px',
                padding: '7px 14px',
                borderRadius: '8px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#334155',
                fontSize: '0.76rem',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <strong style={{ color: '#0f172a' }}>Map Status:</strong>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 99, background: '#16a34a', display: 'inline-block' }} />
                Active (within capacity)
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 99, background: '#e11d48', display: 'inline-block' }} />
                Over capacity / Conflict
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 99, background: '#d97706', display: 'inline-block' }} />
                Maintenance
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 99, background: '#64748b', display: 'inline-block' }} />
                Attendance unavailable
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 99, background: '#cbd5e1', display: 'inline-block' }} />
                Non-DB area (lobby/hallway)
              </span>
            </div>
            {unplacedRooms.length > 0 && (
              <div
                style={{
                  marginTop: '10px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  background: '#fffbeb',
                  border: '1px solid #fcd34d',
                  color: '#78350f',
                  fontSize: '0.78rem',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <span>
                  <strong style={{ color: '#b45309' }}>Unplaced DB Rooms (no map coordinates):</strong>{' '}
                  {unplacedRooms.map((r) => `${r.name} (${r.code})`).join(', ')}
                </span>
                {onNavigateRegistry && (
                  <button
                    type="button"
                    onClick={() => onNavigateRegistry('rooms')}
                    style={{
                      background: '#ffffff',
                      color: '#92400e',
                      border: '1px solid #fcd34d',
                      borderRadius: '6px',
                      padding: '4px 10px',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Set Map Position
                  </button>
                )}
              </div>
            )}
          </div>

        </div>

        {/* Database-driven Full-Screen Room Interior Viewer */}
        {showRoomInterior && activeRoom && createPortal(
          <div
            className="dt-room-interior-backdrop"
            onClick={() => { setShowRoomInterior(false); if (urlRoomCode) navigate('/digital-twin'); }}
          >
            <div
              className="dt-room-interior-modal"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="dt-room-interior-header">
                <div>
                  <div className="dt-room-interior-eyebrow">
                    DIGITAL TWIN · 3D ROOM INTERIOR
                  </div>
                  <h2>{activeRoom.name || activeRoom.code}</h2>
                  <span>
                    Room {activeRoom.code} · {activeRoom.seats || 0} capacity
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <select
                    aria-label="Select room"
                    value={activeRoom.code || activeRoom.id}
                    onChange={(e) => {
                      const next = blueprintRooms.find(
                        (r) => String(r.code || r.id) === e.target.value
                      );
                      if (next) {
                        setSelectedRoom(next);
                        setSelectedPcId(null);
                        setSelectedRoomAsset(null);
                        if (next.code) navigate(`/digital-twin/${encodeURIComponent(String(next.code))}`);
                      }
                    }}
                    style={{
                      padding: '7px 12px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#0f172a',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {blueprintRooms.map((r) => (
                      <option key={r.id} value={r.code || r.id}>
                        {r.name || r.code} ({r.code})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="dt-room-interior-close"
                    onClick={() => { setShowRoomInterior(false); if (urlRoomCode) navigate('/digital-twin'); }}
                    aria-label="Close room interior"
                  >
                    ×
                  </button>
                </div>
              </div>

              {isTeachingRoom(activeRoom.type) && (
              <div className="dt-room-interior-summary">
                {activeRoomTwin?.occupancySummary?.occupancyUnavailable ? (
                  <div>
                    <strong style={{ color: '#64748b' }}>unavailable</strong>
                    <span>Live occupancy</span>
                  </div>
                ) : (
                  <div className="dt-pc-stat-occupied">
                    <strong>
                      {activeRoomTwin?.occupancySummary?.reportedPresent ?? 0} / {activeRoomTwin?.occupancySummary?.reportedCapacity ?? activeRoom.seats ?? 0}
                    </strong>
                    <span>
                      Occupied{activeRoomTwin?.occupancySummary?.isApproximate ? ' (Approximate)' : ''}
                    </span>
                  </div>
                )}
                {activeLabPcData && activeRoomTwin?.layout?.type === 'lab' ? (
                  <>
                    <div>
                      <strong>{activeLabPcData.total_pcs}</strong>
                      <span>Student PCs</span>
                    </div>
                    <div className="dt-pc-stat-vacant">
                      <strong>{activeRoomTwin?.counts?.vacant ?? activeLabPcData.vacant_pcs}</strong>
                      <span>Vacant PCs</span>
                    </div>
                    <div className="dt-pc-stat-offline">
                      <strong>{activeLabPcData.offline_pcs ?? 0}</strong>
                      <span>Offline PCs</span>
                    </div>
                    <div className="dt-pc-stat-pct">
                      <strong>{activeLabOccupancyPct}%</strong>
                      <span>PC allocation</span>
                    </div>
                  </>
                ) : String(activeRoom.type || '').trim().toLowerCase() === 'iot lab' ? (
                  <>
                    <div>
                      <strong>{iotLabSummary ? iotLabSummary.total : roomEquipment.length}</strong>
                      <span>Equipment records</span>
                    </div>
                    <div>
                      <strong>
                        {iotLabSummary
                          ? iotLabSummary.active
                          : roomEquipment.filter(
                              (item) =>
                                String(item.status || "Active").toLowerCase() === "active"
                            ).length}
                      </strong>
                      <span>Active</span>
                    </div>
                    <div>
                      <strong>
                        {(iotLabSummary ? iotLabSummary.total : roomEquipment.length) > 0
                          ? 'Equipment database'
                          : 'No equipment added yet'}
                      </strong>
                      <span>Inventory source</span>
                    </div>
                  </>
                ) : String(activeRoom.name || '').toLowerCase().includes('drone') ? (
                  <>
                    <div>
                      <strong>{droneLabSummary ? droneLabSummary.partTypes : '—'}</strong>
                      <span>Part types</span>
                    </div>
                    <div>
                      <strong>
                        {droneLabSummary ? `${droneLabSummary.stockRecorded} of ${droneLabSummary.partTypes}` : '—'}
                      </strong>
                      <span>Stock recorded</span>
                    </div>
                    <div>
                      <strong>Drone parts inventory</strong>
                      <span>Inventory source</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <strong>{roomEquipment.length}</strong>
                      <span>Database assets</span>
                    </div>
                    <div>
                      <strong>
                        {roomEquipment.filter(
                          (item) =>
                            String(item.status || "Active").toLowerCase() === "active"
                        ).length}
                      </strong>
                      <span>Active assets</span>
                    </div>
                    <div>
                      <strong>{roomEquipment.length > 0 ? "Live DB" : "Empty"}</strong>
                      <span>Inventory source</span>
                    </div>
                  </>
                )}
              </div>
              )}

              <div className="dt-room-interior-content">
                <div className="dt-room-interior-floor">
                  {activeRoomTwin && (() => {
                    const dbRec = propRooms.find((r) => Number(r.id) === Number(activeRoom.dbId));
                    return Boolean(
                      dbRec && (
                        dbRec.target_min_ram_gb != null ||
                        dbRec.target_storage_type != null ||
                        dbRec.target_min_cpu_cores != null
                      )
                    );
                  })() ? (
                    <VlsiLab3DView
                      roomId={activeRoom.dbId}
                      roomCode={activeRoom.code}
                      roomName={activeRoom.name || activeRoom.code}
                      capacity={activeRoom.seats ?? 30}
                      attendance={activeRoomAttendance}
                    />
                  ) : activeRoomTwin && String(activeRoom.type || '').trim().toLowerCase() === 'iot lab' ? (
                    <IoTLab3DView
                      roomId={activeRoom.dbId}
                      roomCode={activeRoom.code}
                      roomName={activeRoom.name || activeRoom.code}
                      capacity={activeRoom.seats ?? 30}
                      seatsPerBench={
                        Number(
                          propRooms.find((r) => Number(r.id) === Number(activeRoom.dbId))?.seats_per_bench ?? 5
                        )
                      }
                      attendance={activeRoomAttendance}
                      equipment={roomEquipment}
                      onEquipmentSummaryChange={setIotLabSummary}
                    />
                  ) : activeRoomTwin && String(activeRoom.type || '').trim().toLowerCase() === 'auditorium' ? (
                    <Auditorium3DView
                      roomId={activeRoom.dbId}
                      roomName={activeRoom.name || activeRoom.code}
                      capacity={activeRoom.seats || 150}
                      wheelchairSpaces={
                        Number(
                          propRooms.find((r) => Number(r.id) === Number(activeRoom.dbId))?.wheelchair_spaces ?? 0
                        )
                      }
                      equipment={roomEquipment}
                    />
                  ) : activeRoomTwin && String(activeRoom.type || '').trim().toLowerCase() === 'seminar hall' ? (
                    <SeminarHall3DView
                      roomId={activeRoom.dbId}
                      roomName={activeRoom.name || activeRoom.code}
                      capacity={activeRoom.seats || 120}
                      equipment={roomEquipment}
                    />
                  ) : activeRoomTwin && String(activeRoom.type || '').trim().toLowerCase() === 'incubation' ? (
                    <IncubationCentre3DView
                      roomId={activeRoom.dbId}
                      roomName={activeRoom.name || activeRoom.code}
                      capacity={activeRoom.seats || 25}
                      equipment={roomEquipment}
                    />
                  ) : activeRoomTwin && String(activeRoom.type || '').trim().toLowerCase() === 'lobby' ? (
                    <MainLobby3DView
                      roomName={activeRoom.name || activeRoom.code}
                      lobbyRect={activeRoom.rect}
                      allRooms={propRooms}
                      equipment={roomEquipment}
                    />
                  ) : activeRoomTwin && String(activeRoom.type || '').trim().toLowerCase() === 'lounge' ? (
                    <StaffLounge3DView
                      roomName={activeRoom.name || activeRoom.code}
                      capacity={activeRoom.seats || 20}
                      equipment={roomEquipment}
                    />
                  ) : activeRoomTwin && String(activeRoom.type || '').trim().toLowerCase() === 'infrastructure' ? (
                    <ServerRoom3DView
                      roomName={activeRoom.name || activeRoom.code}
                      roomCapacity={activeRoom.seats || 0}
                      equipment={roomEquipment}
                      attendance={activeRoomAttendance}
                    />
                  ) : activeRoomTwin && String(activeRoom.name || '').toLowerCase().includes('drone') && activeRoom.dbId ? (
                    <DroneLab3DView
                      roomId={activeRoom.dbId}
                      roomName={activeRoom.name || activeRoom.code}
                      attendance={activeRoomAttendance}
                      onSummaryChange={setDroneLabSummary}
                    />
                  ) : activeRoomTwin ? (
                    <RoomDigitalTwin3D
                      layout={activeRoomTwin.layout}
                      statusBySeatId={activeRoomTwin.statusBySeatId}
                      counts={activeRoomTwin.counts}
                      occupancySummary={activeRoomTwin.occupancySummary}
                      formatTimestamp={formatPcTimestamp}
                      onClearSelection={() => setSelectedPcId(null)}
                    />
                  ) : null}

                  <div className="dt-room-interior-floor-label" style={{ marginTop: '1.1rem' }}>
                    {activeLabPcData ? `OTHER ROOM EQUIPMENT (${nonPcRoomEquipment.length})` : 'ROOM EQUIPMENT LAYOUT'}
                  </div>

                  {nonPcRoomEquipment.length > 0 ? (
                    <div className="dt-room-equipment-grid">
                      {nonPcRoomEquipment.map((item, index) => {
                        const equipmentLabel = [
                          item.equipment_name,
                          item.category,
                        ].filter(Boolean).join(" ");

                        const equipmentText = equipmentLabel.toLowerCase();

                        const equipmentType =
                          /lcd|panel board|display board|interactive board|smart board|digital board|touch screen/i.test(equipmentText)
                            ? "display"
                            : /\bups\b|uninterruptible power|battery backup/i.test(equipmentText)
                              ? "ups"
                              : /computer|desktop|workstation|pc system|cpu/i.test(equipmentText)
                                ? "computer"
                                : /projector/i.test(equipmentText)
                                  ? "projector"
                                  : /server/i.test(equipmentText)
                                    ? "server"
                                    : /printer|scanner/i.test(equipmentText)
                                      ? "printer"
                                      : /router|switch|network/i.test(equipmentText)
                                        ? "network"
                                        : "other";

                        const equipmentIcon = (
                          <svg
                            viewBox="0 0 64 64"
                            width="58"
                            height="58"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            {equipmentType === "computer" && (
                              <>
                                <rect x="7" y="9" width="50" height="34" rx="4" />
                                <path d="M25 43v8m14-8v8m-20 0h26" />
                                <rect x="13" y="15" width="38" height="22" rx="1" />
                                <path d="M27 29h10" />
                              </>
                            )}

                            {equipmentType === "ups" && (
                              <>
                                <rect x="15" y="8" width="34" height="48" rx="5" />
                                <path d="M26 8V5h12v3" />
                                <rect x="22" y="16" width="20" height="8" rx="2" />
                                <path d="M35 29l-9 12h8l-5 9 12-14h-8l4-7" />
                              </>
                            )}

                            {equipmentType === "projector" && (
                              <>
                                <rect x="8" y="17" width="48" height="30" rx="6" />
                                <circle cx="45" cy="32" r="8" />
                                <circle cx="45" cy="32" r="3" />
                                <path d="M15 24h10m-10 7h7M19 47v5m26-5v5" />
                              </>
                            )}

                            {equipmentType === "server" && (
                              <>
                                <rect x="13" y="5" width="38" height="54" rx="4" />
                                <rect x="19" y="11" width="26" height="12" rx="2" />
                                <rect x="19" y="27" width="26" height="12" rx="2" />
                                <rect x="19" y="43" width="26" height="10" rx="2" />
                                <circle cx="24" cy="17" r="1.5" />
                                <circle cx="24" cy="33" r="1.5" />
                                <circle cx="24" cy="48" r="1.5" />
                                <path d="M30 17h10m-10 16h10m-10 15h10" />
                              </>
                            )}

                            {equipmentType === "display" && (
                              <>
                                <rect x="5" y="7" width="54" height="36" rx="3" />
                                <rect x="10" y="12" width="44" height="26" rx="1" />
                                <path d="M32 43v8m-13 5h26m-13-5v5" />
                                <path d="M19 25h26M32 18v14" />
                              </>
                            )}

                            {equipmentType === "printer" && (
                              <>
                                <path d="M17 23V9h30v14" />
                                <rect x="8" y="23" width="48" height="24" rx="4" />
                                <path d="M17 40h30v15H17z" />
                                <circle cx="47" cy="31" r="2" />
                                <path d="M22 46h20m-20 5h14" />
                              </>
                            )}

                            {equipmentType === "network" && (
                              <>
                                <rect x="8" y="24" width="48" height="24" rx="4" />
                                <path d="M16 32h4m5 0h4m5 0h4m5 0h4" />
                                <path d="M19 24V15m26 9v-9M14 15l5-6 5 6m16 0 5-6 5 6" />
                                <circle cx="18" cy="41" r="2" />
                                <circle cx="26" cy="41" r="2" />
                              </>
                            )}

                            {equipmentType === "other" && (
                              <>
                                <path d="M9 20l23-12 23 12v34H9z" />
                                <path d="M9 20h46M24 8v12m16-12v12M20 32h24m-24 8h24" />
                                <path d="M26 54V43h12v11" />
                              </>
                            )}
                          </svg>
                        );
                        const isSelected =
                          selectedRoomAsset?.id === item.id;

                        return (
                          <button
                            type="button"
                            key={item.id}
                            className={`dt-room-equipment-card ${isSelected ? "selected" : ""
                              }`}
                            onClick={() =>
                              setSelectedRoomAsset(
                                isSelected ? null : item
                              )
                            }
                            title={item.equipment_name || "Equipment"}
                          >
                            <span className="dt-room-equipment-icon">
                              {equipmentIcon}
                            </span>
                            <strong>
                              {item.asset_code || `ASSET-${index + 1}`}
                            </strong>
                            <span className="dt-room-equipment-name">
                              {item.equipment_name || "Unnamed equipment"}
                            </span>
                            <span
                              className={`dt-room-equipment-status ${String(item.status || "Active").toLowerCase() === "active"
                                  ? "active"
                                  : "inactive"
                                }`}
                            >
                              {item.status || "Active"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="dt-room-interior-empty">
                      <span>—</span>
                      <strong>
                        {activeLabPcData ? 'No non-PC equipment assigned' : 'No equipment assigned'}
                      </strong>
                    </div>
                  )}

                </div>

                                 {selectedPc && activeLabPcData && (
                  <div className="dt-room-asset-details">
                    <div className="dt-room-asset-details-heading">
                      SELECTED PC WORKSTATION
                    </div>
                    <h3>{selectedPc.equipment_name}</h3>
                    <div className={`dt-pc-status-pill ${String(selectedPc.status || 'VACANT').toLowerCase()}`}>
                      {selectedPc.status || 'VACANT'}
                    </div>
                    <div className="dt-room-asset-detail-grid">
                      <div>
                        <span>Equipment ID</span>
                        <strong>{selectedPc.equipment_id}</strong>
                      </div>
                      <div>
                        <span>Asset code</span>
                        <strong>{selectedPc.asset_code || '?'}</strong>
                      </div>
                      <div>
                        <span>Room name</span>
                        <strong>{activeLabPcData.room_name || '?'}</strong>
                      </div>
                      <div>
                        <span>Current student ID</span>
                        <strong>{selectedPc.status === 'OCCUPIED' ? (selectedPc.student_id || '?') : 'No student assigned'}</strong>
                      </div>
                      <div>
                        <span>Current student name</span>
                        <strong>{selectedPc.status === 'OCCUPIED' ? (selectedPc.student_name || '?') : 'No student assigned'}</strong>
                      </div>
                      <div>
                        <span>Current allocation</span>
                        <strong>{selectedPc.status === 'OCCUPIED' ? formatPcTimestamp(selectedPc.allocated_at) : '?'}</strong>
                      </div>
                      <div>
                        <span>Last released student ID</span>
                        <strong>{selectedPc.last_student_id || '?'}</strong>
                      </div>
                      <div>
                        <span>Last released student name</span>
                        <strong>{selectedPc.last_student_name || '?'}</strong>
                      </div>
                      <div>
                        <span>Previous allocation time</span>
                        <strong>{formatPcTimestamp(selectedPc.last_allocated_at)}</strong>
                      </div>
                      <div>
                        <span>Last release time</span>
                        <strong>{formatPcTimestamp(selectedPc.released_at)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {selectedMasterPc && activeLabPcData && (
                  <div className="dt-room-asset-details">
                    <div className="dt-room-asset-details-heading">
                      MASTER PC · INSTRUCTOR DESK
                    </div>
                    <h3>{selectedMasterPc.equipment_name}</h3>
                    <div className={`dt-pc-status-pill ${String(selectedMasterPc.status || 'MASTER').toLowerCase()}`}>
                      {selectedMasterPc.status || 'MASTER'}
                    </div>
                    <div className="dt-room-asset-detail-grid">
                      <div>
                        <span>Equipment ID</span>
                        <strong>{selectedMasterPc.equipment_id}</strong>
                      </div>
                      <div>
                        <span>Asset code</span>
                        <strong>{selectedMasterPc.asset_code || '—'}</strong>
                      </div>
                      <div>
                        <span>Room name</span>
                        <strong>{activeLabPcData.room_name || '—'}</strong>
                      </div>
                      <div>
                        <span>Category</span>
                        <strong>{selectedMasterPc.category || 'Computer'}</strong>
                      </div>
                      <div>
                        <span>Equipment role</span>
                        <strong>{selectedMasterPc.role || 'MASTER'}</strong>
                      </div>
                      <div>
                        <span>Equipment condition</span>
                        <strong>{selectedMasterPc.equipment_status || '?'}</strong>
                      </div>
                      <div>
                        <span>Usage</span>
                        <strong>Instructor / Guru desk</strong>
                      </div>
                    </div>
                  </div>
                )}

                {selectedRoomAsset && (
                  <div className="dt-room-asset-details">
                    <div className="dt-room-asset-details-heading">
                      SELECTED EQUIPMENT
                    </div>
                    <h3>{selectedRoomAsset.equipment_name}</h3>
                    <div className="dt-room-asset-detail-grid">
                      <div>
                        <span>Asset code</span>
                        <strong>{selectedRoomAsset.asset_code || "—"}</strong>
                      </div>
                      <div>
                        <span>Category</span>
                        <strong>{selectedRoomAsset.category || "—"}</strong>
                      </div>
                      <div>
                        <span>Brand</span>
                        <strong>{selectedRoomAsset.brand || "—"}</strong>
                      </div>
                      <div>
                        <span>Model</span>
                        <strong>{selectedRoomAsset.model || "—"}</strong>
                      </div>
                      <div>
                        <span>Status</span>
                        <strong>{selectedRoomAsset.status || "Active"}</strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="dt-room-interior-footer">
                <span>Equipment assigned to this room.</span>
                <button
                  type="button"
                  onClick={() => { setShowRoomInterior(false); if (urlRoomCode) navigate('/digital-twin'); }}
                >
                  Back to Floor Map
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* OR-Tools Optimization Action Modal */}
        {showOptimizationModal && (
          <div className="dt-modal-backdrop" onClick={() => setShowOptimizationModal(false)}>
            <div className="dt-modal-card" onClick={e => e.stopPropagation()}>
              <div className="dt-modal-header">
                <div className="dt-modal-title-group">
                  <div className="dt-modal-icon-badge">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0284c7" strokeWidth="2">
                      <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="dt-modal-title">OR-Tools Optimization Solver</h3>
                    <span className="dt-modal-subtitle">AI-Driven Timetable & Facility Workload Rebalancing</span>
                  </div>
                </div>
                <button onClick={() => setShowOptimizationModal(false)} className="dt-modal-close-btn">&times;</button>
              </div>

              <div className="dt-modal-body">
                <div className="dt-modal-alert-box">
                  <span className="dt-modal-alert-badge">Operational Contention Detected</span>
                  <p>
                    <strong>{activeRoom?.name} ({activeRoom?.code})</strong> peak load has reached <strong>{activeRoom?.util}%</strong> (exceeds 85% safe peak capacity threshold).
                  </p>
                </div>

                <div className="dt-modal-comparison-grid">
                  <div className="dt-comparison-card current">
                    <span className="dt-comp-label">Current State (Bottleneck)</span>
                    <div className="dt-comp-row">
                      <span>{activeRoom?.code} Load:</span>
                      <strong style={{ color: '#f43f5e' }}>{activeRoom?.util}% (Critical)</strong>
                    </div>
                    <div className="dt-comp-row">
                      <span>AI & Data Lab (LAB-3):</span>
                      <strong style={{ color: '#d97706' }}>38% (Under-utilised)</strong>
                    </div>
                  </div>

                  <div className="dt-comparison-card projected">
                    <span className="dt-comp-label">Projected Rebalancing (Solved)</span>
                    <div className="dt-comp-row">
                      <span>{activeRoom?.code} Stabilized:</span>
                      <strong style={{ color: '#10b981' }}>72% (Operational)</strong>
                    </div>
                    <div className="dt-comp-row">
                      <span>LAB-3 Workload Absorbed:</span>
                      <strong style={{ color: '#10b981' }}>70% (Balanced)</strong>
                    </div>
                  </div>
                </div>

                <div className="dt-modal-prescription-note">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" style={{ flexShrink: 0, marginTop: '2px' }}>
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="16" x2="12" y2="12"></line>
                    <line x1="12" y1="8" x2="12.01" y2="8"></line>
                  </svg>
                  <span>
                    <strong>Optimization Engine Prescription:</strong> Shift afternoon non-GPU sessions from {activeRoom?.code} into AI & Data Lab (LAB-3). Eliminates hardware bottleneck with 0 schedule collisions.
                  </span>
                </div>
              </div>

              <div className="dt-modal-footer">
                <button
                  type="button"
                  onClick={() => {
                    setShowOptimizationModal(false);
                    if (onTriggerOptimisation) onTriggerOptimisation(activeRoom);
                  }}
                  className="dt-modal-secondary-btn"
                >
                  Open in Simulation Studio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onApplyOptimization) onApplyOptimization(activeRoom);
                    setShowOptimizationModal(false);
                  }}
                  className="dt-modal-primary-btn"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  <span>Apply Optimization Plan Now</span>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
