import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch } from '../utils/apiClient';
import { useAuth } from '../context/authContextStore';
import {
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
  IconUsers,
  IconBook,
  IconBuilding,
  IconGraduation,
  IconCalendar,
  IconComputer,
  IconClassroom,
  IconAnalytics,
  IconSeat,
  IconZap,
  IconArrowRight,
  IconX,
  IconCheck,
  IconInfo,
  IconPlus,
  IconUser
} from './Icons';

// Helper: strictly order faculty list by employee_code in natural alphanumeric order (e.g. FAC-001, FAC-002...)
const sortFacultyByCode = (list) => {
  if (!Array.isArray(list)) return list;
  return [...list].sort((a, b) => {
    const codeA = (a.employee_code || '').trim();
    const codeB = (b.employee_code || '').trim();
    return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
  });
};

// Helper: strictly order rooms list by room_number in natural alphanumeric order (e.g. AUD-G10, CR-201, LAB-01...)
const sortRoomsByNumber = (list) => {
  if (!Array.isArray(list)) return list;
  return [...list].sort((a, b) => {
    const numA = (a.room_number || '').trim();
    const numB = (b.room_number || '').trim();
    return numA.localeCompare(numB, undefined, { numeric: true, sensitivity: 'base' });
  });
};

// Helper: strictly order equipment list by asset_code in natural alphanumeric order
const sortEquipmentByCode = (list) => {
  if (!Array.isArray(list)) return list;
  return [...list].sort((a, b) => {
    const codeA = (a.asset_code || '').trim();
    const codeB = (b.asset_code || '').trim();
    return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
  });
};

export default function DatabaseResourceManager({
  batches: externalBatches,
  setBatches: externalSetBatches,
  courses: externalCourses,
  setCourses: externalSetCourses,
  rooms: externalRooms,
  setRooms: externalSetRooms,
  faculty: externalFaculty,
  setFaculty: externalSetFaculty,
  equipment: externalEquipment,
  setEquipment: externalSetEquipment,
  dbConnected: externalDbConnected,
  setDbConnected: externalSetDbConnected,
  initialSubTab = 'batches'
} = {}) {
  const { isAdmin } = useAuth();
  const [subTab, setSubTab] = useState(initialSubTab || 'batches');
  const [dbConnected, setDbConnected] = useState(externalDbConnected ?? false);
  const [notification, setNotification] = useState(null);

  // Entities state: initialize with parent props if provided, otherwise latest saved data or seed defaults
  const [batches, setBatches] = useState(() => externalBatches || getInitialBatches());
  const [courses, setCourses] = useState(() => externalCourses || getInitialCourses());
  const [rooms, setRooms] = useState(() => sortRoomsByNumber(externalRooms || getInitialRooms()));
  const [faculty, setFaculty] = useState(() => sortFacultyByCode(externalFaculty || getInitialFaculty()));
  const [equipment, setEquipment] = useState(() => sortEquipmentByCode(externalEquipment || getInitialEquipment()));

  // Keep state synchronized with parent props
  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (externalBatches) setBatches(externalBatches);
  }, [externalBatches]);

  useEffect(() => {
    if (externalCourses) setCourses(externalCourses);
  }, [externalCourses]);

  useEffect(() => {
    if (externalRooms) setRooms(sortRoomsByNumber(externalRooms));
  }, [externalRooms]);

  useEffect(() => {
    if (externalFaculty) setFaculty(sortFacultyByCode(externalFaculty));
  }, [externalFaculty]);

  useEffect(() => {
    if (externalEquipment) setEquipment(sortEquipmentByCode(externalEquipment));
  }, [externalEquipment]);

  useEffect(() => {
    if (externalDbConnected !== undefined) setDbConnected(externalDbConnected);
  }, [externalDbConnected]);

  // Synchronizers that propagate updates both locally, to storage, and upward to the parent dashboard
  const updateBatches = (updater) => {
    setBatches(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      updateSavedBatches(next);
      if (externalSetBatches) externalSetBatches(next);
      return next;
    });
  };

  const updateCourses = (updater) => {
    setCourses(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      updateSavedCourses(next);
      if (externalSetCourses) externalSetCourses(next);
      return next;
    });
  };

  const updateRooms = (updater) => {
    setRooms(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const sorted = sortRoomsByNumber(next);
      updateSavedRooms(sorted);
      if (externalSetRooms) externalSetRooms(sorted);
      return sorted;
    });
  };

  const updateFaculty = (updater) => {
    setFaculty(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const sorted = sortFacultyByCode(next);
      updateSavedFaculty(sorted);
      if (externalSetFaculty) externalSetFaculty(sorted);
      return sorted;
    });
  };

  const updateEquipment = (updater) => {
    setEquipment(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const sorted = sortEquipmentByCode(next);
      updateSavedEquipment(sorted);
      if (externalSetEquipment) externalSetEquipment(sorted);
      return sorted;
    });
  };

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modal State for Add / Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit'
  const [activeItem, setActiveItem] = useState(null);

  const showNotification = (msg, type = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3500);
  };

  // Sync from FastAPI backend on mount if not already connected
  useEffect(() => {
    async function syncDatabase() {
      try {
        const [resBatches, resCourses, resRooms, resFaculty, resEquipment] = await Promise.allSettled([
          apiFetch('/batches/'),
          apiFetch('/courses/'),
          apiFetch('/rooms/'),
          apiFetch('/faculty/'),
          apiFetch('/equipment/')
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
            updateBatches(reconciledBatches);
          }
          connected = true;
        }

        if (resCourses.status === 'fulfilled' && resCourses.value.ok) {
          const data = await resCourses.value.json();
          if (Array.isArray(data) && data.length > 0) updateCourses(data);
          connected = true;
        }

        if (resRooms.status === 'fulfilled' && resRooms.value.ok) {
          const data = await resRooms.value.json();
          if (Array.isArray(data) && data.length > 0) {
            // Reconcile with any locally created rooms that haven't synced to DB yet
            const storedRooms = getInitialRooms();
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
                      status: localRoom.status || 'Active',
                      map_x: localRoom.map_x ?? null,
                      map_y: localRoom.map_y ?? null,
                      map_width: localRoom.map_width ?? null,
                      map_height: localRoom.map_height ?? null,
                      map_visible: localRoom.map_visible !== false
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

            updateRooms(data);
          }
          connected = true;
        }

        if (resFaculty.status === 'fulfilled' && resFaculty.value.ok) {
          const data = await resFaculty.value.json();
          if (Array.isArray(data) && data.length > 0) updateFaculty(data);
          connected = true;
        }

        if (resEquipment.status === 'fulfilled' && resEquipment.value.ok) {
          const data = await resEquipment.value.json();
          if (Array.isArray(data)) updateEquipment(data);
          connected = true;
        }

        setDbConnected(connected);
        if (externalSetDbConnected) externalSetDbConnected(connected);
      } catch {
        setDbConnected(false);
      }
    }

    syncDatabase();
  }, []);

  // Open Modal Handler
  const openCreateModal = () => {
    setModalMode('create');
    if (subTab === 'batches') {
      const defaultRoom = rooms.find(r => !String(r.room_number || '').toUpperCase().includes('SRV'))?.id || 1;
      const initialCourse = courses[0];
      const initialRoom = rooms.find(r => r.id === defaultRoom);
      setActiveItem({
        batch_code: `B-NEW-${Math.floor(100 + Math.random() * 900)}`,
        course_id: initialCourse?.id || 1,
        room_id: defaultRoom,
        faculty_id: null,
        batch_name: '',
        student_count: initialCourse?.maximum_batch_size || initialRoom?.capacity || 30,
        start_date: new Date().toISOString().split('T')[0],
        end_date: new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
        status: 'Active'
      });
    } else if (subTab === 'courses') {
      setActiveItem({
        course_code: `CRS-NEW-${Math.floor(100 + Math.random() * 900)}`,
        course_name: '',
        description: '',
        total_training_hours: 120,
        required_lab_type: 'Computer Lab',
        required_equipment: '',
        maximum_batch_size: 30
      });
    } else if (subTab === 'rooms') {
      setActiveItem({
        floor_id: 1,
        room_number: `LAB-${Math.floor(10 + Math.random() * 90)}`,
        room_name: '',
        room_type: 'Lab',
        capacity: 30,
        status: 'Active',
        map_x: null,
        map_y: null,
        map_width: null,
        map_height: null,
        map_visible: true
      });
    } else if (subTab === 'faculty') {
      const existingNums = faculty
        .map(f => {
          const match = (f.employee_code || '').match(/\d+/);
          return match ? parseInt(match[0], 10) : 0;
        })
        .filter(n => !isNaN(n));
      const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
      const nextCode = `FAC-${String(nextNum).padStart(3, '0')}`;

      setActiveItem({
        employee_code: nextCode,
        full_name: '',
        email: '',
        phone: '',
        designation: 'Trainer / Faculty',
        specialization: '',
        availability_status: 'Available'
      });
    } else if (subTab === 'equipment') {
      const defaultRoom = rooms[0]?.id || null;
      setActiveItem({
        asset_code: `EQ-${Math.floor(100 + Math.random() * 900)}`,
        equipment_name: '',
        category: 'Computer',
        brand: '',
        model: '',
        room_id: defaultRoom,
        purchase_date: new Date().toISOString().split('T')[0],
        status: 'Active'
      });
    }
    setIsModalOpen(true);
  };

  const openEditModal = (item) => {
    setModalMode('edit');
    setActiveItem({ ...item });
    setIsModalOpen(true);
  };

  // Save changes (Create or Update)
  const handleSaveItem = async (e) => {
    e.preventDefault();
    const endpointMap = {
      batches: '/batches/',
      courses: '/courses/',
      rooms: '/rooms/',
      faculty: '/faculty/',
      equipment: '/equipment/'
    };

    // Sanitize and ensure numeric inputs
    const payload = { ...activeItem };
    if (subTab === 'batches') {
      payload.student_count = (payload.student_count === '' || payload.student_count === undefined || isNaN(Number(payload.student_count))) ? 30 : Number(payload.student_count);
      if (payload.course_id) payload.course_id = Number(payload.course_id);
      if (payload.room_id) payload.room_id = Number(payload.room_id);
      payload.faculty_id = payload.faculty_id === '' || payload.faculty_id === undefined || payload.faculty_id === null ? null : Number(payload.faculty_id);
    } else if (subTab === 'courses') {
      payload.maximum_batch_size = (payload.maximum_batch_size === '' || payload.maximum_batch_size === undefined || isNaN(Number(payload.maximum_batch_size))) ? 30 : Number(payload.maximum_batch_size);
      payload.total_training_hours = (payload.total_training_hours === '' || payload.total_training_hours === undefined || isNaN(Number(payload.total_training_hours))) ? 120 : Number(payload.total_training_hours);
      payload.required_lab_type = (payload.required_lab_type ?? '').trim() || null;
    } else if (subTab === 'rooms') {
      payload.capacity = (payload.capacity === '' || payload.capacity === undefined || isNaN(Number(payload.capacity))) ? 30 : Number(payload.capacity);
      payload.floor_id = payload.floor_id ? Number(payload.floor_id) : 1;

      ['map_x', 'map_y', 'map_width', 'map_height'].forEach((field) => {
        const value = payload[field];
        payload[field] = value === '' || value === undefined || value === null
          ? null
          : Number(value);
      });
      const coords = [payload.map_x, payload.map_y, payload.map_width, payload.map_height];
      const providedCount = coords.filter((v) => v !== null && !Number.isNaN(v)).length;
      if (providedCount > 0 && providedCount < 4) {
        showNotification('Enter all four map fields (X, Y, Width, Height) or leave all blank for an unplaced room.', 'error');
        return;
      }
      if (providedCount === 4) {
        if (payload.map_x < 0 || payload.map_y < 0) {
          showNotification('Map X and Y positions must be non-negative.', 'error');
          return;
        }
        if (payload.map_width <= 0 || payload.map_height <= 0) {
          showNotification('Map Width and Height must be greater than zero.', 'error');
          return;
        }
        if (payload.map_x + payload.map_width > 780 || payload.map_y + payload.map_height > 570) {
          const maxX = Math.max(0, 780 - payload.map_width);
          const maxY = Math.max(0, 570 - payload.map_height);
          const errs = [];
          if (payload.map_width > 780) errs.push(`Width (${payload.map_width}) exceeds max 780`);
          else if (payload.map_x > maxX) errs.push(`X (${payload.map_x}) exceeds max ${maxX} for width ${payload.map_width}`);
          if (payload.map_height > 570) errs.push(`Height (${payload.map_height}) exceeds max 570`);
          else if (payload.map_y > maxY) errs.push(`Y (${payload.map_y}) exceeds max ${maxY} for height ${payload.map_height}`);
          showNotification(`Map bounds error: ${errs.join('; ')}.`, 'error');
          return;
        }
      }
      payload.map_visible = payload.map_visible !== false;
    } else if (subTab === 'equipment') {
      payload.room_id = payload.room_id ? Number(payload.room_id) : null;
      payload.purchase_date = payload.purchase_date || null;
      payload.brand = payload.brand || null;
      payload.model = payload.model || null;
    }

    const isEdit = modalMode === 'edit';
    const targetPath = isEdit
      ? `${endpointMap[subTab]}${payload.id}`
      : `${endpointMap[subTab]}`;
    const method = isEdit ? 'PUT' : 'POST';

    // Attempt backend sync
    try {
      const response = await apiFetch(targetPath, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (response.ok) {
        const resData = await response.json();
        const entityKeyMap = {
          batches: 'batch',
          courses: 'course',
          rooms: 'room',
          faculty: 'faculty',
          equipment: 'equipment'
        };
        const key = entityKeyMap[subTab];
        const apiSaved = resData[key] || resData.batch || resData.course || resData.room || resData.faculty || resData[subTab.slice(0, -1)] || {};
        const savedRecord = { ...payload, ...apiSaved };
        applyLocalSave(savedRecord, isEdit);
        showNotification('Successfully saved!');
        setIsModalOpen(false);
        return;
      } else {
        // Backend rejected request (e.g. 400 Room number already exists, 422 validation, etc.)
        const errData = await response.json().catch(() => null);
        const errMsg = errData?.detail || errData?.message || "Failed to save to database";
        showNotification(errMsg, 'error');
        return;
      }
    } catch {
      // Backend not running / network offline, proceed with optimistic local update
      const finalRecord = isEdit 
        ? payload 
        : { ...payload, id: Date.now() };
      applyLocalSave(finalRecord, isEdit);
      showNotification(`Saved record locally (Database offline, will auto-sync)!`);
      setIsModalOpen(false);
    }
  };

  const applyLocalSave = (record, isEdit) => {
    if (subTab === 'batches') {
      updateBatches(prev => isEdit ? prev.map(b => b.id === record.id ? record : b) : [record, ...prev]);
    } else if (subTab === 'courses') {
      updateCourses(prev => isEdit ? prev.map(c => c.id === record.id ? record : c) : [record, ...prev]);
    } else if (subTab === 'rooms') {
      updateRooms(prev => isEdit ? prev.map(r => r.id === record.id ? record : r) : [record, ...prev]);
    } else if (subTab === 'faculty') {
      updateFaculty(prev => isEdit ? prev.map(f => f.id === record.id ? record : f) : [record, ...prev]);
    } else if (subTab === 'equipment') {
      updateEquipment(prev => isEdit ? prev.map(eq => eq.id === record.id ? record : eq) : [record, ...prev]);
    }
  };

  // Delete Record
  const handleDeleteItem = async (id) => {
    if (!window.confirm("Are you sure you want to delete this record from the database?")) return;

    const endpointMap = {
      batches: `/batches/${id}`,
      courses: `/courses/${id}`,
      rooms: `/rooms/${id}`,
      faculty: `/faculty/${id}`,
      equipment: `/equipment/${id}`
    };

    try {
      const delRes = await apiFetch(endpointMap[subTab], { method: 'DELETE' });
      if (!delRes.ok) {
        if (delRes.status === 403) {
          showNotification('Only Administrators can delete database records.', 'error');
        } else {
          const errData = await delRes.json().catch(() => null);
          showNotification(errData?.detail || errData?.message || 'Failed to delete record from database.', 'error');
        }
        return;
      }
    } catch {
      // Offline fallback
    }

    if (subTab === 'batches') updateBatches(prev => prev.filter(b => b.id !== id));
    else if (subTab === 'courses') updateCourses(prev => prev.filter(c => c.id !== id));
    else if (subTab === 'rooms') updateRooms(prev => prev.filter(r => r.id !== id));
    else if (subTab === 'faculty') updateFaculty(prev => prev.filter(f => f.id !== id));
    else if (subTab === 'equipment') updateEquipment(prev => prev.filter(eq => eq.id !== id));

    showNotification("Record deleted successfully.");
  };

  // O(1) lookup map for room resolution across equipment rows
  const roomById = useMemo(
    () => new Map(rooms.map(r => [r.id, r])),
    [rooms]
  );

  // Filtered queries for active sub-tab (memoized)
  const filteredBatches = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return batches.filter(b => {
      const match = (b.batch_code || '').toLowerCase().includes(q) || (b.batch_name || '').toLowerCase().includes(q);
      const matchStat = statusFilter === 'all' || (b.status || '').toLowerCase() === statusFilter;
      return match && matchStat;
    });
  }, [batches, searchQuery, statusFilter]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return courses.filter(c => {
      const match = (c.course_code || '').toLowerCase().includes(q) || (c.course_name || '').toLowerCase().includes(q) || (c.required_lab_type || '').toLowerCase().includes(q);
      const matchStat = statusFilter === 'all' || (statusFilter === 'lab' ? (c.required_lab_type || '').toLowerCase().includes('lab') : !(c.required_lab_type || '').toLowerCase().includes('lab'));
      return match && matchStat;
    });
  }, [courses, searchQuery, statusFilter]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return rooms
      .filter(r => {
        const match = (r.room_number || '').toLowerCase().includes(q) || (r.room_name || '').toLowerCase().includes(q) || (r.room_type || '').toLowerCase().includes(q);
        const matchStat = statusFilter === 'all' || (r.room_type || '').toLowerCase().includes(statusFilter);
        return match && matchStat;
      })
      .sort((a, b) => {
        const numA = (a.room_number || '').trim();
        const numB = (b.room_number || '').trim();
        return numA.localeCompare(numB, undefined, { numeric: true, sensitivity: 'base' });
      });
  }, [rooms, searchQuery, statusFilter]);

  const filteredFaculty = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return faculty
      .filter(f => {
        const match = (f.employee_code || '').toLowerCase().includes(q) || (f.full_name || '').toLowerCase().includes(q) || (f.specialization || '').toLowerCase().includes(q);
        const matchStat = statusFilter === 'all' || (f.availability_status || '').toLowerCase() === statusFilter;
        return match && matchStat;
      })
      .sort((a, b) => {
        const codeA = (a.employee_code || '').trim();
        const codeB = (b.employee_code || '').trim();
        return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
      });
  }, [faculty, searchQuery, statusFilter]);

  const filteredEquipment = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return equipment
      .filter(eq => {
        const roomObj = roomById.get(eq.room_id);
        const roomLabel = `${roomObj?.room_number || ''} ${roomObj?.room_name || ''}`.toLowerCase();
        const match =
          (eq.asset_code || '').toLowerCase().includes(q) ||
          (eq.equipment_name || '').toLowerCase().includes(q) ||
          (eq.category || '').toLowerCase().includes(q) ||
          (eq.brand || '').toLowerCase().includes(q) ||
          (eq.model || '').toLowerCase().includes(q) ||
          roomLabel.includes(q);
        const matchStat =
          statusFilter === 'all' ||
          (eq.status || '').toLowerCase() === statusFilter ||
          (eq.category || '').toLowerCase() === statusFilter;
        return match && matchStat;
      })
      .sort((a, b) => {
        const codeA = (a.asset_code || '').trim();
        const codeB = (b.asset_code || '').trim();
        return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
      });
  }, [equipment, roomById, searchQuery, statusFilter]);

  return (
    <div className="animate-fadeIn" style={{ position: 'relative' }}>
      {/* Toast Notification (portaled above modals and transformed containers) */}
      {notification && createPortal(
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 20000,
          background: notification.type === 'success' ? '#065f46' : '#991b1b',
          color: '#ffffff',
          padding: '12px 20px',
          borderRadius: '8px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
          fontSize: '14px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: '10px'
        }}>
          <span>{notification.type === 'success' ? <IconCheck size={16} /> : <IconInfo size={16} />}</span>
          <span>{notification.msg}</span>
        </div>,
        document.body
      )}

      {/* Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
        color: '#ffffff',
        borderRadius: '14px',
        padding: '1.5rem 2rem',
        marginBottom: '1.75rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1.5rem',
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.07)'
      }}>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700 }}>
            Management Dashboard
          </h2>
          <p style={{ margin: '0.35rem 0 0 0', color: '#cbd5e1', fontSize: '0.85rem', maxWidth: '640px', lineHeight: 1.45 }}>
            Manage training classes/batches, curriculum courses, laboratories and faculty resources according to database relational schema
          </p>
        </div>

        <button
          onClick={openCreateModal}
          style={{
            background: 'linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)',
            color: '#ffffff',
            border: 'none',
            padding: '0.65rem 1.25rem',
            borderRadius: '8px',
            fontWeight: 700,
            fontSize: '0.85rem',
            cursor: 'pointer',
            boxShadow: '0 4px 10px rgba(79, 70, 229, 0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0,
            whiteSpace: 'nowrap'
          }}
        >
          <IconPlus size={16} />
          <span>Add New {subTab === 'batches' ? 'Class / Batch' : subTab === 'courses' ? 'Course' : subTab === 'rooms' ? 'Room / Lab' : subTab === 'faculty' ? 'Faculty' : 'Equipment'}</span>
        </button>
      </div>

      {/* Sub-Navigation Tabs */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        marginBottom: '1.5rem',
        borderBottom: '1px solid #e2e8f0',
        paddingBottom: '0.75rem',
        flexWrap: 'wrap'
      }}>
        {[
          { id: 'batches', label: 'Class Batches', icon: IconUsers, count: batches.length },
          { id: 'courses', label: 'Courses Registry', icon: IconBook, count: courses.length },
          { id: 'rooms', label: 'Rooms & Labs', icon: IconBuilding, count: rooms.length },
          { id: 'faculty', label: 'Faculty Resources', icon: IconUser, count: faculty.length },
          { id: 'equipment', label: 'Equipment & Assets', icon: IconComputer, count: equipment.length }
        ].map(tab => {
          const SubIcon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => { setSubTab(tab.id); setSearchQuery(''); setStatusFilter('all'); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '0.55rem 1.15rem',
                borderRadius: '8px',
                border: subTab === tab.id ? '1px solid #4f46e5' : '1px solid #e2e8f0',
                background: subTab === tab.id ? '#eef2ff' : '#ffffff',
                color: subTab === tab.id ? '#4f46e5' : '#475569',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <SubIcon size={16} />
              <span>{tab.label}</span>
              <span style={{
                background: subTab === tab.id ? '#4f46e5' : '#f1f5f9',
                color: subTab === tab.id ? '#ffffff' : '#64748b',
                padding: '1px 6px',
                borderRadius: '9999px',
                fontSize: '0.7rem'
              }}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* KPI Stats Overview Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
        {subTab === 'batches' && [
          { label: 'Total Enrolled Batches', val: batches.length, icon: IconUsers },
          { label: 'Active Running Classes', val: batches.filter(b => b.status === 'Active').length, icon: IconZap },
          { label: 'Total Enrolled Students', val: batches.reduce((acc, b) => acc + (Number(b.student_count) || 0), 0), icon: IconGraduation },
          { label: 'Upcoming Planned Batches', val: batches.filter(b => b.status === 'Planned').length, icon: IconCalendar }
        ].map((k, i) => {
          const KpiIcon = k.icon;
          return (
            <div key={i} className="smart-kpi-card" style={{ padding: '1rem' }}>
              <div style={{ color: '#4f46e5', display: 'flex', alignItems: 'center' }}><KpiIcon size={20} /></div>
              <p className="smart-kpi-label" style={{ marginTop: '0.25rem' }}>{k.label}</p>
              <p className="smart-kpi-value" style={{ fontSize: '1.5rem' }}>{k.val}</p>
            </div>
          );
        })}

        {subTab === 'courses' && [
          { label: 'Total Approved Courses', val: courses.length, icon: IconBook },
          { label: 'Avg Training Duration', val: `${Math.round(courses.reduce((acc, c) => acc + (Number(c.total_training_hours) || 0), 0) / (courses.length || 1))} hrs`, icon: IconCalendar },
          { label: 'Specialized Lab Courses', val: courses.filter(c => c.required_lab_type?.includes('Lab')).length, icon: IconComputer },
          { label: 'Total Training Hours', val: courses.reduce((acc, c) => acc + (Number(c.total_training_hours) || 0), 0), icon: IconAnalytics }
        ].map((k, i) => {
          const KpiIcon = k.icon;
          return (
            <div key={i} className="smart-kpi-card" style={{ padding: '1rem' }}>
              <div style={{ color: '#4f46e5', display: 'flex', alignItems: 'center' }}><KpiIcon size={20} /></div>
              <p className="smart-kpi-label" style={{ marginTop: '0.25rem' }}>{k.label}</p>
              <p className="smart-kpi-value" style={{ fontSize: '1.5rem' }}>{k.val}</p>
            </div>
          );
        })}

        {subTab === 'rooms' && [
          { label: 'Total Infrastructure Rooms', val: rooms.length, icon: IconBuilding },
          { label: 'Active Labs', val: rooms.filter(r => r.room_type?.includes('Lab')).length, icon: IconComputer },
          { label: 'Total Workstation Seats', val: rooms.reduce((acc, r) => acc + (Number(r.capacity) || 0), 0), icon: IconSeat },
          { label: 'General Classrooms', val: rooms.filter(r => r.room_type === 'Classroom').length, icon: IconClassroom }
        ].map((k, i) => {
          const KpiIcon = k.icon;
          return (
            <div key={i} className="smart-kpi-card" style={{ padding: '1rem' }}>
              <div style={{ color: '#4f46e5', display: 'flex', alignItems: 'center' }}><KpiIcon size={20} /></div>
              <p className="smart-kpi-label" style={{ marginTop: '0.25rem' }}>{k.label}</p>
              <p className="smart-kpi-value" style={{ fontSize: '1.5rem' }}>{k.val}</p>
            </div>
          );
        })}

        {subTab === 'faculty' && [
          { label: 'Registered Faculty & Staff', val: faculty.length, icon: IconUser },
          { label: 'Currently Available', val: faculty.filter(f => f.availability_status === 'Available').length, icon: IconCheck },
          { label: 'On Leave / Occupied', val: faculty.filter(f => f.availability_status !== 'Available').length, icon: IconInfo },
          { label: 'Specialization Domains', val: '5 Tracks', icon: IconGraduation }
        ].map((k, i) => {
          const KpiIcon = k.icon;
          return (
            <div key={i} className="smart-kpi-card" style={{ padding: '1rem' }}>
              <div style={{ color: '#4f46e5', display: 'flex', alignItems: 'center' }}><KpiIcon size={20} /></div>
              <p className="smart-kpi-label" style={{ marginTop: '0.25rem' }}>{k.label}</p>
              <p className="smart-kpi-value" style={{ fontSize: '1.5rem' }}>{k.val}</p>
            </div>
          );
        })}

        {subTab === 'equipment' && [
          { label: 'Total Tracked Assets', val: equipment.length, icon: IconComputer },
          { label: 'Active Operational', val: equipment.filter(eq => (eq.status || 'Active') === 'Active').length, icon: IconCheck },
          { label: 'Under Maintenance / Inactive', val: equipment.filter(eq => eq.status === 'Under Maintenance' || eq.status === 'Inactive').length, icon: IconInfo },
          { label: 'Equipped Rooms / Labs', val: new Set(equipment.map(eq => eq.room_id).filter(Boolean)).size, icon: IconBuilding }
        ].map((k, i) => {
          const KpiIcon = k.icon;
          return (
            <div key={i} className="smart-kpi-card" style={{ padding: '1rem' }}>
              <div style={{ color: '#4f46e5', display: 'flex', alignItems: 'center' }}><KpiIcon size={20} /></div>
              <p className="smart-kpi-label" style={{ marginTop: '0.25rem' }}>{k.label}</p>
              <p className="smart-kpi-value" style={{ fontSize: '1.5rem' }}>{k.val}</p>
            </div>
          );
        })}
      </div>

      {/* Table Card Wrapper */}
      <div className="smart-table-wrapper">
        {/* Search & Filter Toolbar */}
        <div className="smart-table-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type="text"
                placeholder={`Search ${subTab}...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="smart-table-search"
                style={{ width: '280px' }}
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="smart-table-search"
            >
              <option value="all">All Statuses / Types</option>
              {subTab === 'batches' && (
                <>
                  <option value="active">Active</option>
                  <option value="planned">Planned</option>
                  <option value="completed">Completed</option>
                </>
              )}
              {subTab === 'courses' && (
                <>
                  <option value="lab">Lab Required</option>
                  <option value="classroom">Classroom Theory</option>
                </>
              )}
              {subTab === 'rooms' && (
                <>
                  <option value="lab">Labs</option>
                  <option value="classroom">Classrooms</option>
                  <option value="seminar hall">Auditorium / Halls</option>
                </>
              )}
              {subTab === 'faculty' && (
                <>
                  <option value="available">Available</option>
                  <option value="on leave">On Leave</option>
                </>
              )}
              {subTab === 'equipment' && (
                <>
                  <option value="active">Active</option>
                  <option value="under maintenance">Under Maintenance</option>
                  <option value="inactive">Inactive</option>
                  <option value="retired">Retired</option>
                  <option value="computer">Category: Computer</option>
                  <option value="smart board">Category: Smart Board</option>
                  <option value="ups">Category: UPS</option>
                  <option value="networking">Category: Networking</option>
                </>
              )}
            </select>
          </div>

          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Showing <strong>
              {subTab === 'batches' ? filteredBatches.length : subTab === 'courses' ? filteredCourses.length : subTab === 'rooms' ? filteredRooms.length : subTab === 'faculty' ? filteredFaculty.length : filteredEquipment.length}
            </strong> records in database
          </div>
        </div>

        {/* ========================================================= */}
        {/* SUBTAB 1: BATCHES (CLASSES) TABLE */}
        {/* ========================================================= */}
        {subTab === 'batches' && (
          <div style={{ overflowX: 'auto' }}>
            <table className="smart-table">
              <thead>
                <tr>
                  <th>Batch Code</th>
                  <th>Batch Name</th>
                  <th>Mapped Course</th>
                  <th>Student Cohort</th>
                  <th>Schedule Timeline</th>
                  <th>Operational Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                      <p style={{ margin: 0, fontWeight: 600 }}>No class batches registered in database yet.</p>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>Click "+ Add New Class / Batch" above to insert your first batch.</p>
                    </td>
                  </tr>
                ) : filteredBatches.map(b => {
                  const mappedCourse = courses.find(c => c.id === b.course_id);
                  const mappedRoom = rooms.find(r => Number(r.id) === Number(b.room_id)) || rooms.find(r => Number(r.id) === Number(b.course_id));
                  return (
                    <tr key={b.id}>
                      <td style={{ fontWeight: 700, fontFamily: 'monospace', color: '#1e293b' }}>
                        {b.batch_code}
                      </td>
                      <td>
                        <strong style={{ color: '#0f172a' }}>{b.batch_name || 'Unnamed Batch'}</strong>
                      </td>
                      <td style={{ color: '#475569' }}>
                        <div style={{ fontWeight: 600 }}>{mappedCourse?.course_name || `Course ID #${b.course_id}`}</div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                          {mappedRoom ? `${mappedRoom.room_number} — ${mappedRoom.room_name}` : 'Auto-Assigned Room'}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontWeight: 700, color: '#334155' }}>{b.student_count}</span> Students
                      </td>
                      <td style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <span>{b.start_date || 'N/A'}</span>
                          <IconArrowRight size={12} style={{ color: '#94a3b8' }} />
                          <span>{b.end_date || 'N/A'}</span>
                        </span>
                      </td>
                      <td>
                        <span className={`smart-status-badge ${b.status === 'Active' ? 'normal' : b.status === 'Planned' ? 'low' : 'normal'}`}>
                          {b.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button onClick={() => openEditModal(b)} className="smart-action-btn">
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteItem(b.id)}
                            style={{
                              padding: '0.35rem 0.65rem',
                              borderRadius: '6px',
                              border: '1px solid #fecdd3',
                              background: '#fff1f2',
                              color: '#e11d48',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ========================================================= */}
        {/* SUBTAB 2: COURSES TABLE */}
        {/* ========================================================= */}
        {subTab === 'courses' && (
          <div style={{ overflowX: 'auto' }}>
            <table className="smart-table">
              <thead>
                <tr>
                  <th>Course Code</th>
                  <th>Course Title &amp; Curriculum</th>
                  <th>Training Hours</th>
                  <th>Required Facility</th>
                  <th>Required Equipment &amp; Assets</th>
                  <th>Max Batch Cap</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCourses.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                      <p style={{ margin: 0, fontWeight: 600 }}>No curriculum courses registered in database yet.</p>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>Click "+ Add New Course" above to insert your first course.</p>
                    </td>
                  </tr>
                ) : filteredCourses.map(c => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 700, fontFamily: 'monospace', color: '#1e293b' }}>
                      {c.course_code}
                    </td>
                    <td style={{ maxWidth: 300 }}>
                      <strong style={{ color: '#0f172a' }}>{c.course_name}</strong>
                      <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>{c.description}</p>
                    </td>
                    <td>
                      <span style={{ fontWeight: 700, color: '#334155' }}>{c.total_training_hours}</span> hrs
                    </td>
                    <td>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: '#f1f5f9', fontSize: '0.75rem', fontWeight: 600 }}>
                        {c.required_lab_type || 'General Room'}
                      </span>
                    </td>
                    <td style={{ maxWidth: 260, fontSize: '0.78rem', color: '#475569' }}>
                      {c.required_equipment || 'Standard classroom equipment'}
                    </td>
                    <td>
                      <strong style={{ color: '#0f172a' }}>{c.maximum_batch_size}</strong> students
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button onClick={() => openEditModal(c)} className="smart-action-btn">
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteItem(c.id)}
                          style={{
                            padding: '0.35rem 0.65rem',
                            borderRadius: '6px',
                            border: '1px solid #fecdd3',
                            background: '#fff1f2',
                            color: '#e11d48',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ========================================================= */}
        {/* SUBTAB 3: ROOMS & LABS TABLE */}
        {/* ========================================================= */}
        {subTab === 'rooms' && (
          <div style={{ overflowX: 'auto' }}>
            <table className="smart-table">
              <thead>
                <tr>
                  <th style={{ minWidth: '150px' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <span>Room No</span>
                      <span style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        background: '#e0e7ff',
                        color: '#4338ca',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        letterSpacing: '0.02em'
                      }}>
                        A → Z
                      </span>
                    </div>
                  </th>
                  <th>Resource Facility Name</th>
                  <th>Category Type</th>
                  <th>Campus Location</th>
                  <th>Benchmarked Capacity</th>
                  <th>Operational Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRooms.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                      <p style={{ margin: 0, fontWeight: 600 }}>No rooms or labs registered in database yet.</p>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>Click "+ Add New Room / Lab" above to insert your first facility.</p>
                    </td>
                  </tr>
                ) : filteredRooms.map(r => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 700, fontFamily: 'monospace', color: '#1e293b' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        color: '#0f172a',
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        letterSpacing: '0.02em'
                      }}>
                        {r.room_number}
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: '#0f172a' }}>{r.room_name}</strong>
                    </td>
                    <td>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: '#f1f5f9', fontSize: '0.75rem', fontWeight: 600 }}>
                        {r.room_type === 'Computer Lab' ? 'Lab' : r.room_type}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#475569' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: r.floor_id === 1 ? '#e0f2fe' : '#ede9fe',
                        color: r.floor_id === 1 ? '#0369a1' : '#6d28d9',
                        fontWeight: 600,
                        fontSize: '0.75rem'
                      }}>
                        {r.floor_id === 1 ? 'Campus 1' : 'Campus 2'}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontWeight: 700, color: '#334155' }}>{r.capacity}</span> Seats
                    </td>
                    <td>
                      <span className={`smart-status-badge ${r.status === 'Active' ? 'normal' : 'low'}`}>
                        {r.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button onClick={() => openEditModal(r)} className="smart-action-btn">
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteItem(r.id)}
                          style={{
                            padding: '0.35rem 0.65rem',
                            borderRadius: '6px',
                            border: '1px solid #fecdd3',
                            background: '#fff1f2',
                            color: '#e11d48',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ========================================================= */}
        {/* SUBTAB 4: FACULTY RESOURCES TABLE */}
        {/* ========================================================= */}
        {subTab === 'faculty' && (
          <div style={{ overflowX: 'auto' }}>
            <table className="smart-table">
              <thead>
                <tr>
                  <th style={{ minWidth: '160px' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <span>Employee Code</span>
                      <span style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        background: '#e0e7ff',
                        color: '#4338ca',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        letterSpacing: '0.02em'
                      }}>
                        A → Z
                      </span>
                    </div>
                  </th>
                  <th>Faculty Full Name</th>
                  <th>Designation</th>
                  <th>Domain Specialization</th>
                  <th>Contact Email / Phone</th>
                  <th>Availability Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredFaculty.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                      <p style={{ margin: 0, fontWeight: 600 }}>No faculty members registered in database yet.</p>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>Click "+ Add New Faculty" above to insert your first faculty member.</p>
                    </td>
                  </tr>
                ) : filteredFaculty.map(f => (
                  <tr key={f.id}>
                    <td style={{ fontWeight: 700, fontFamily: 'monospace', color: '#1e293b' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        color: '#0f172a',
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        letterSpacing: '0.02em'
                      }}>
                        {f.employee_code}
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: '#0f172a' }}>{f.full_name}</strong>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#475569' }}>
                      {f.designation}
                    </td>
                    <td>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: '#eef2ff', color: '#4338ca', fontSize: '0.75rem', fontWeight: 600 }}>
                        {f.specialization}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      <div>{f.email}</div>
                      <div>{f.phone}</div>
                    </td>
                    <td>
                      <span className={`smart-status-badge ${f.availability_status === 'Available' ? 'normal' : 'low'}`}>
                        {f.availability_status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button onClick={() => openEditModal(f)} className="smart-action-btn">
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteItem(f.id)}
                          style={{
                            padding: '0.35rem 0.65rem',
                            borderRadius: '6px',
                            border: '1px solid #fecdd3',
                            background: '#fff1f2',
                            color: '#e11d48',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ========================================================= */}
        {/* SUBTAB 5: EQUIPMENT & IT ASSETS TABLE */}
        {/* ========================================================= */}
        {subTab === 'equipment' && (
          <div style={{ overflowX: 'auto' }}>
            <table className="smart-table">
              <thead>
                <tr>
                  <th style={{ minWidth: '150px' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <span>Asset Code</span>
                      <span style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        background: '#e0e7ff',
                        color: '#4338ca',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        letterSpacing: '0.02em'
                      }}>
                        A → Z
                      </span>
                    </div>
                  </th>
                  <th>Equipment Name</th>
                  <th>Category</th>
                  <th>Brand &amp; Model</th>
                  <th>Assigned Room / Lab</th>
                  <th>Purchase Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEquipment.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                      <p style={{ margin: 0, fontWeight: 600 }}>No equipment assets found in inventory.</p>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>Click &quot;+ Add New Equipment&quot; above to register a hardware asset.</p>
                    </td>
                  </tr>
                ) : filteredEquipment.map(eq => {
                  const roomObj = rooms.find(r => r.id === eq.room_id);
                  const roomDisplay = roomObj
                    ? `${roomObj.room_number} — ${roomObj.room_name}`
                    : eq.room_number
                    ? `${eq.room_number} — ${eq.room_name || ''}`
                    : 'Unassigned';
                  return (
                    <tr key={eq.id}>
                      <td style={{ fontWeight: 700, fontFamily: 'monospace', color: '#1e293b' }}>
                        <span style={{
                          display: 'inline-block',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          color: '#0f172a',
                          fontFamily: 'JetBrains Mono, monospace',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          letterSpacing: '0.02em'
                        }}>
                          {eq.asset_code}
                        </span>
                      </td>
                      <td>
                        <strong style={{ color: '#0f172a' }}>{eq.equipment_name}</strong>
                      </td>
                      <td>
                        <span style={{ padding: '2px 8px', borderRadius: '4px', background: '#eef2ff', color: '#4338ca', fontSize: '0.75rem', fontWeight: 600 }}>
                          {eq.category}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.8rem', color: '#475569' }}>
                        {[eq.brand, eq.model].filter(Boolean).join(' ') || '—'}
                      </td>
                      <td style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 500 }}>
                        {roomDisplay}
                      </td>
                      <td style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        {eq.purchase_date || '—'}
                      </td>
                      <td>
                        <span className={`smart-status-badge ${eq.status === 'Active' ? 'normal' : eq.status === 'Under Maintenance' ? 'high' : 'low'}`}>
                          {eq.status || 'Active'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button onClick={() => openEditModal(eq)} className="smart-action-btn">
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteItem(eq.id)}
                            style={{
                              padding: '0.35rem 0.65rem',
                              borderRadius: '6px',
                              border: '1px solid #fecdd3',
                              background: '#fff1f2',
                              color: '#e11d48',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* MODAL FOR ADD / EDIT RECORD ACCORDING TO DATABASE SCHEMA */}
      {/* ========================================================= */}
      {isModalOpen && activeItem && createPortal(
        <div className="dt-modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="dt-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '620px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="dt-modal-header">
              <div>
                <span style={{ fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>
                  {modalMode === 'create' ? 'INSERT' : 'UPDATE'}
                </span>
                <h3 style={{ margin: '0.2rem 0 0 0', color: '#ffffff' }}>
                  {modalMode === 'create' ? 'Add New' : 'Edit'}{' '}
                  {subTab === 'batches' ? 'Class Batch' : subTab === 'courses' ? 'Curriculum Course' : subTab === 'rooms' ? 'Room / Laboratory' : subTab === 'faculty' ? 'Faculty Member' : 'Equipment Asset'}
                </h3>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="dt-modal-close" aria-label="Close">
                <IconX size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveItem} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* BATCH FIELDS */}
              {subTab === 'batches' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Batch Code (Unique)</label>
                      <input
                        type="text"
                        required
                        value={activeItem.batch_code || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, batch_code: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Batch Name / Title</label>
                      <input
                        type="text"
                        required
                        value={activeItem.batch_name || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, batch_name: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.2fr 0.8fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Curriculum Course</label>
                      <select
                        value={activeItem.course_id || courses[0]?.id}
                        onChange={(e) => {
                          const newCourseId = Number(e.target.value);
                          const selCourse = courses.find(c => c.id === newCourseId);
                          setActiveItem(prev => ({
                            ...prev,
                            course_id: newCourseId,
                            student_count: (!prev.student_count || prev.student_count === 30) && selCourse?.maximum_batch_size
                              ? selCourse.maximum_batch_size
                              : prev.student_count
                          }));
                        }}
                        className="sim-select"
                      >
                        {courses.map(c => (
                          <option key={c.id} value={c.id}>{c.course_name} ({c.course_code})</option>
                        ))}
                      </select>
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Assigned Room / Lab</label>
                      <select
                        value={activeItem.room_id || (rooms.find(r => !String(r.room_number || '').toUpperCase().includes('SRV'))?.id || 1)}
                        onChange={(e) => {
                          const newRoomId = Number(e.target.value);
                          const selRoom = rooms.find(r => r.id === newRoomId);
                          setActiveItem(prev => ({
                            ...prev,
                            room_id: newRoomId,
                            student_count: (!prev.student_count || prev.student_count === 30) && selRoom?.capacity
                              ? selRoom.capacity
                              : prev.student_count
                          }));
                        }}
                        className="sim-select"
                      >
                        {rooms.filter(r => !String(r.room_number || '').toUpperCase().includes('SRV')).map(r => (
                          <option key={r.id} value={r.id}>{r.room_number} — {r.room_name} ({r.room_type || 'Room'})</option>
                        ))}
                      </select>
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Student Cohort Count</label>
                      <input
                        type="number"
                        min="1"
                        max="120"
                        required
                        value={activeItem.student_count !== undefined && activeItem.student_count !== null ? activeItem.student_count : ''}
                        onChange={(e) => setActiveItem({ ...activeItem, student_count: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Assigned Faculty (Optional)</label>
                      <select
                        value={activeItem.faculty_id ?? ''}
                        onChange={(e) => setActiveItem({ ...activeItem, faculty_id: e.target.value === '' ? null : Number(e.target.value) })}
                        className="sim-select"
                      >
                        <option value="">-- Unassigned --</option>
                        {faculty.map(f => (
                          <option key={f.id} value={f.id}>{f.full_name} ({f.employee_code})</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Start Date</label>
                      <input
                        type="date"
                        required
                        value={activeItem.start_date || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, start_date: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">End Date</label>
                      <input
                        type="date"
                        required
                        value={activeItem.end_date || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, end_date: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Status</label>
                      <select
                        value={activeItem.status || 'Active'}
                        onChange={(e) => setActiveItem({ ...activeItem, status: e.target.value })}
                        className="sim-select"
                      >
                        <option value="Active">Active</option>
                        <option value="Planned">Planned</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* COURSE FIELDS */}
              {subTab === 'courses' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Course Code</label>
                      <input
                        type="text"
                        required
                        value={activeItem.course_code || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, course_code: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Course Title</label>
                      <input
                        type="text"
                        required
                        value={activeItem.course_name || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, course_name: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div className="sim-field-group">
                    <label className="sim-field-label">Curriculum Description</label>
                    <textarea
                      rows={3}
                      value={activeItem.description || ''}
                      onChange={(e) => setActiveItem({ ...activeItem, description: e.target.value })}
                      className="sim-input"
                      style={{ resize: 'vertical' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Training Hours</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={activeItem.total_training_hours !== undefined && activeItem.total_training_hours !== null ? activeItem.total_training_hours : ''}
                        onChange={(e) => setActiveItem({ ...activeItem, total_training_hours: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Required Lab Type</label>
                      <input
                        type="text"
                        list="course-lab-type-options"
                        placeholder="e.g. Computer Lab, IoT Lab, VLSI Lab, Drone Lab"
                        value={activeItem.required_lab_type ?? ''}
                        onChange={(e) => setActiveItem({ ...activeItem, required_lab_type: e.target.value })}
                        className="sim-input"
                      />
                      <datalist id="course-lab-type-options">
                        <option value="Computer Lab" />
                        <option value="IoT Lab" />
                        <option value="VLSI Lab" />
                        <option value="Drone Lab" />
                        <option value="Lab" />
                        <option value="Classroom" />
                        <option value="General Room" />
                      </datalist>
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Max Batch Size</label>
                      <input
                        type="number"
                        min="1"
                        value={activeItem.maximum_batch_size !== undefined && activeItem.maximum_batch_size !== null ? activeItem.maximum_batch_size : ''}
                        onChange={(e) => setActiveItem({ ...activeItem, maximum_batch_size: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div className="sim-field-group">
                    <label className="sim-field-label">Required Equipment &amp; Assets</label>
                    <input
                      type="text"
                      placeholder="e.g. 30x Workstations, Touch Panel, IoT Kits"
                      value={activeItem.required_equipment || ''}
                      onChange={(e) => setActiveItem({ ...activeItem, required_equipment: e.target.value })}
                      className="sim-input"
                    />
                  </div>
                </>
              )}

              {/* ROOM FIELDS */}
              {subTab === 'rooms' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Room Number / Code</label>
                      <input
                        type="text"
                        required
                        value={activeItem.room_number || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, room_number: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Facility Display Name</label>
                      <input
                        type="text"
                        required
                        value={activeItem.room_name || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, room_name: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Category Type</label>
                      <select
                        value={(activeItem.room_type === 'Computer Lab' ? 'Lab' : activeItem.room_type) || 'Lab'}
                        onChange={(e) => setActiveItem({ ...activeItem, room_type: e.target.value })}
                        className="sim-select"
                      >
                        <option value="Lab">Lab</option>
                        <option value="Classroom">Classroom</option>
                        <option value="Seminar Hall">Seminar Hall</option>
                        <option value="Server Room">Server Room</option>
                      </select>
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Campus</label>
                      <select
                        value={activeItem.floor_id || 1}
                        onChange={(e) => setActiveItem({ ...activeItem, floor_id: Number(e.target.value) })}
                        className="sim-select"
                      >
                        <option value="1">Campus 1</option>
                        <option value="2">Campus 2</option>
                      </select>
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Seating Capacity</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={activeItem.capacity !== undefined && activeItem.capacity !== null ? activeItem.capacity : ''}
                        onChange={(e) => setActiveItem({ ...activeItem, capacity: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div className="sim-field-group">
                    <label className="sim-field-label">Digital Twin Map Placement</label>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary, #888)', margin: '0 0 0.75rem' }}>
                      Optional. Leave coordinates blank to keep this room unplaced.
                      Canvas size: <strong>780 × 570</strong>. Allowed max:{' '}
                      <strong>X ≤ {Math.max(0, 780 - (Number(activeItem.map_width) || 0))}</strong> (780 − width),{' '}
                      <strong>Y ≤ {Math.max(0, 570 - (Number(activeItem.map_height) || 0))}</strong> (570 − height).
                    </p>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.75rem' }}>
                      {[
                        { key: 'map_x', label: 'X Position' },
                        { key: 'map_y', label: 'Y Position' },
                        { key: 'map_width', label: 'Width' },
                        { key: 'map_height', label: 'Height' }
                      ].map(({ key, label }) => (
                        <div className="sim-field-group" key={key}>
                          <label className="sim-field-label">{label}</label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={activeItem[key] ?? ''}
                            onChange={(e) => setActiveItem({
                              ...activeItem,
                              [key]: e.target.value === '' ? null : Number(e.target.value)
                            })}
                            className="sim-input"
                            placeholder="Unplaced"
                          />
                        </div>
                      ))}
                    </div>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.75rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={activeItem.map_visible !== false}
                        onChange={(e) => setActiveItem({
                          ...activeItem,
                          map_visible: e.target.checked
                        })}
                      />
                      <span className="sim-field-label">Show this room on the floor map</span>
                    </label>
                  </div>

                  <div className="sim-field-group">
                    <label className="sim-field-label">Status</label>
                    <select
                      value={activeItem.status || 'Active'}
                      onChange={(e) => setActiveItem({ ...activeItem, status: e.target.value })}
                      className="sim-select"
                    >
                      <option value="Active">Active</option>
                      <option value="Maintenance">Maintenance</option>
                      <option value="Available">Available</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </>
              )}

              {/* FACULTY FIELDS */}
              {subTab === 'faculty' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Employee Code</label>
                      <input
                        type="text"
                        required
                        value={activeItem.employee_code || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, employee_code: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Full Name</label>
                      <input
                        type="text"
                        required
                        value={activeItem.full_name || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, full_name: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Designation</label>
                      <input
                        type="text"
                        value={activeItem.designation || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, designation: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Domain Specialization</label>
                      <input
                        type="text"
                        value={activeItem.specialization || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, specialization: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Email Address</label>
                      <input
                        type="email"
                        value={activeItem.email || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, email: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Phone</label>
                      <input
                        type="text"
                        value={activeItem.phone || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, phone: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Status</label>
                      <select
                        value={activeItem.availability_status || 'Available'}
                        onChange={(e) => setActiveItem({ ...activeItem, availability_status: e.target.value })}
                        className="sim-select"
                      >
                        <option value="Available">Available</option>
                        <option value="On Leave">On Leave</option>
                        <option value="Busy">Busy</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* EQUIPMENT FIELDS */}
              {subTab === 'equipment' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Asset Code (Unique)</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. PC-005"
                        value={activeItem.asset_code || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, asset_code: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Equipment Name</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Workstation Node 05"
                        value={activeItem.equipment_name || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, equipment_name: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Category</label>
                      <select
                        value={activeItem.category || 'Computer'}
                        onChange={(e) => setActiveItem({ ...activeItem, category: e.target.value })}
                        className="sim-select"
                      >
                        <option value="Computer">Computer</option>
                        <option value="Smart Board">Smart Board</option>
                        <option value="Projector">Projector</option>
                        <option value="UPS">UPS</option>
                        <option value="Server">Server</option>
                        <option value="Networking">Networking</option>
                        <option value="IoT Kit">IoT Kit</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Brand</label>
                      <input
                        type="text"
                        placeholder="e.g. Dell / Acer / Epson"
                        value={activeItem.brand || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, brand: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Model</label>
                      <input
                        type="text"
                        placeholder="e.g. OptiPlex 7090"
                        value={activeItem.model || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, model: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: '1rem' }}>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Assigned Room / Lab</label>
                      <select
                        value={activeItem.room_id ?? ''}
                        onChange={(e) => setActiveItem({ ...activeItem, room_id: e.target.value ? Number(e.target.value) : null })}
                        className="sim-select"
                      >
                        <option value="">Unassigned (Central Store)</option>
                        {rooms.map(r => (
                          <option key={r.id} value={r.id}>
                            {r.room_number} — {r.room_name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Purchase Date</label>
                      <input
                        type="date"
                        value={activeItem.purchase_date || ''}
                        onChange={(e) => setActiveItem({ ...activeItem, purchase_date: e.target.value })}
                        className="sim-input"
                      />
                    </div>
                    <div className="sim-field-group">
                      <label className="sim-field-label">Asset Status</label>
                      <select
                        value={activeItem.status || 'Active'}
                        onChange={(e) => setActiveItem({ ...activeItem, status: e.target.value })}
                        className="sim-select"
                      >
                        <option value="Active">Active</option>
                        <option value="Under Maintenance">Under Maintenance</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Retired">Retired</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* Form Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  style={{
                    padding: '0.6rem 1.2rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: '0.6rem 1.4rem',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#4f46e5',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(79, 70, 229, 0.3)'
                  }}
                >
                  {modalMode === 'create' ? 'Insert' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
