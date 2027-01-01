import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch } from '../utils/apiClient';
import { isTeachingRoom } from '../utils/roomClassification';
import { useAuth } from '../context/authContextStore';
import {
  IconAiAutoSchedule,
  IconAlertTriangle,
  IconBuilding,
  IconCalendar,
  IconCheck,
  IconClock,
  IconEdit,
  IconGrid,
  IconInfo,
  IconPlus,
  IconRotate,
  IconSearch,
  IconUsers,
  IconX,
} from './Icons';

function formatTimeShort(t) {
  if (!t) return '';
  return String(t).slice(0, 5);
}

function calcHours(start, end) {
  if (!start || !end) return 2;
  const [sh, sm] = String(start).split(':').map(Number);
  const [eh, em] = String(end).split(':').map(Number);
  const diff = (eh * 60 + em - (sh * 60 + sm)) / 60;
  return diff > 0 ? Math.round(diff * 100) / 100 : 1;
}

export default function TimetableScheduler({
  batches = [],
  rooms = [],
  faculty = [],
  courses = [],
}) {
  const { isAdmin } = useAuth();

  const [schedules, setSchedules] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // View & Filters
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  const [selectedDate, setSelectedDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [roomFilter, setRoomFilter] = useState('all');
  const [facultyFilter, setFacultyFilter] = useState('all');

  // Create / Edit Schedule Modal
  const [isSlotModalOpen, setIsSlotModalOpen] = useState(false);
  const [slotMode, setSlotMode] = useState('create');
  const [slotForm, setSlotForm] = useState(null);
  const [slotError, setSlotError] = useState('');
  const [slotBusy, setSlotBusy] = useState(false);

  // AI Auto-Scheduling & OR-Tools Optimization Modal
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiTab, setAiTab] = useState('single'); // 'single' | 'ortools'
  const [aiDate, setAiDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [aiBatchId, setAiBatchId] = useState(() => batches[0]?.id || 1);
  const [aiFacultyId, setAiFacultyId] = useState(() => faculty[0]?.id || 1);
  const [aiDuration, setAiDuration] = useState(2);
  const [aiStart, setAiStart] = useState('09:00');
  const [aiEnd, setAiEnd] = useState('17:00');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiRecommendations, setAiRecommendations] = useState([]);

  // OR-Tools Multi-Session Queue
  const [orSessions, setOrSessions] = useState(() => [
    {
      session_name: batches[0]?.batch_name || 'Session 1',
      batch_id: batches[0]?.id || 1,
      faculty_id: faculty[0]?.id || 1,
      duration_hours: 2,
    },
  ]);
  const [orResult, setOrResult] = useState(null);

  // Weekly Timetable Generator state
  const [wkStartDate, setWkStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [wkEndDate, setWkEndDate] = useState(() => new Date(Date.now() + 4 * 86400000).toISOString().split('T')[0]);
  const [wkHolidays, setWkHolidays] = useState('');
  const [wkPreview, setWkPreview] = useState(null);
  const [wkLoading, setWkLoading] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchAllData = useCallback(async () => {
    const [resSched, resConf] = await Promise.allSettled([
      apiFetch('/schedules/'),
      apiFetch('/analytics/conflicts'),
    ]);

    let nextSchedules = [];
    if (resSched.status === 'fulfilled' && resSched.value.ok) {
      nextSchedules = await resSched.value.json();
    }

    let nextConflicts = [];
    if (resConf.status === 'fulfilled' && resConf.value.ok) {
      const confData = await resConf.value.json();
      nextConflicts = confData?.conflicts || [];
    }

    return { nextSchedules, nextConflicts };
  }, []);

  const refreshTimetable = useCallback(async () => {
    setLoading(true);
    try {
      const { nextSchedules, nextConflicts } = await fetchAllData();
      setSchedules(Array.isArray(nextSchedules) ? nextSchedules : []);
      setConflicts(Array.isArray(nextConflicts) ? nextConflicts : []);
    } catch {
      showToast('Unable to refresh schedules from server.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fetchAllData]);

  useEffect(() => {
    let active = true;
    fetchAllData()
      .then(({ nextSchedules, nextConflicts }) => {
        if (!active) return;
        const safeSchedules = Array.isArray(nextSchedules) ? nextSchedules : [];
        setSchedules(safeSchedules);
        setConflicts(Array.isArray(nextConflicts) ? nextConflicts : []);
        if (safeSchedules.length > 0) {
          const uniqueDates = Array.from(
            new Set(safeSchedules.map((s) => s.schedule_date).filter(Boolean))
          ).sort();
          setSelectedDate((prev) => prev || uniqueDates[uniqueDates.length - 1] || '');
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAllData]);

  // Lookup Maps
  const batchMap = useMemo(() => new Map(batches.map((b) => [Number(b.id), b])), [batches]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [Number(r.id), r])), [rooms]);
  const teachingRooms = useMemo(
    () => rooms.filter((r) => isTeachingRoom(r.room_type || r.type)),
    [rooms]
  );
  const teachingRoomIdSet = useMemo(
    () => new Set(teachingRooms.map((r) => Number(r.id))),
    [teachingRooms]
  );
  const facultyMap = useMemo(() => new Map(faculty.map((f) => [Number(f.id), f])), [faculty]);
  const courseMap = useMemo(() => new Map(courses.map((c) => [Number(c.id), c])), [courses]);

  const conflictingScheduleIds = useMemo(() => {
    const ids = new Set();
    conflicts.forEach((c) => {
      if (c.schedule_id) ids.add(Number(c.schedule_id));
      if (c.schedule_1_id) ids.add(Number(c.schedule_1_id));
      if (c.schedule_2_id) ids.add(Number(c.schedule_2_id));
    });
    return ids;
  }, [conflicts]);

  const enrichedSchedules = useMemo(() => {
    return schedules.map((s) => {
      const b = batchMap.get(Number(s.batch_id));
      const r = roomMap.get(Number(s.room_id));
      const f = facultyMap.get(Number(s.faculty_id));
      const c = b ? courseMap.get(Number(b.course_id)) : null;
      return {
        ...s,
        startShort: formatTimeShort(s.start_time),
        endShort: formatTimeShort(s.end_time),
        batchCode: b?.batch_code || `B-${s.batch_id}`,
        batchName: b?.batch_name || `Batch #${s.batch_id}`,
        courseName: c?.course_name || '',
        roomNumber: r?.room_number || `RM-${s.room_id}`,
        roomName: r?.room_name || `Room #${s.room_id}`,
        roomCapacity: r?.capacity || 30,
        facultyName: f?.full_name || `Faculty #${s.faculty_id}`,
        hasConflict: conflictingScheduleIds.has(Number(s.id)),
      };
    });
  }, [schedules, batchMap, roomMap, facultyMap, courseMap, conflictingScheduleIds]);

  const filteredSchedules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedSchedules
      .filter((s) => {
        if (viewMode === 'grid' && selectedDate && s.schedule_date !== selectedDate) {
          return false;
        }
        if (viewMode === 'table' && selectedDate && s.schedule_date !== selectedDate) {
          return false;
        }
        if (roomFilter !== 'all' && Number(s.room_id) !== Number(roomFilter)) return false;
        if (facultyFilter !== 'all' && Number(s.faculty_id) !== Number(facultyFilter)) return false;
        if (q) {
          const hay = `${s.batchCode} ${s.batchName} ${s.roomNumber} ${s.roomName} ${s.facultyName} ${s.courseName} ${s.schedule_date}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dCmp = String(a.schedule_date).localeCompare(String(b.schedule_date));
        if (dCmp !== 0) return dCmp;
        return String(a.startShort).localeCompare(String(b.startShort));
      });
  }, [enrichedSchedules, viewMode, selectedDate, roomFilter, facultyFilter, searchQuery]);

  // Rooms displayed in Timetable Matrix (teaching classrooms and labs only)
  const matrixRooms = useMemo(() => {
    const list =
      roomFilter !== 'all'
        ? teachingRooms.filter((r) => Number(r.id) === Number(roomFilter))
        : teachingRooms;
    return [...list].sort((a, b) =>
      String(a.room_number || '').localeCompare(String(b.room_number || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
  }, [teachingRooms, roomFilter]);

  const totalHours = useMemo(
    () =>
      Math.round(
        schedules.reduce((acc, s) => acc + (Number(s.training_hours) || 0), 0) * 10
      ) / 10,
    [schedules]
  );

  // Open Create/Edit Schedule Modal (defaults to first teaching room)
  const openCreateSlot = () => {
    setSlotMode('create');
    setSlotError('');
    setSlotForm({
      batch_id: batches[0]?.id || '',
      room_id: teachingRooms[0]?.id || '',
      faculty_id: faculty[0]?.id || '',
      schedule_date: selectedDate || new Date().toISOString().split('T')[0],
      start_time: '09:00',
      end_time: '11:00',
      status: 'Scheduled',
    });
    setIsSlotModalOpen(true);
  };

  const openEditSlot = (item) => {
    setSlotMode('edit');
    setSlotError('');
    setSlotForm({
      id: item.id,
      batch_id: item.batch_id,
      room_id: item.room_id,
      faculty_id: item.faculty_id,
      schedule_date: item.schedule_date,
      start_time: formatTimeShort(item.start_time),
      end_time: formatTimeShort(item.end_time),
      status: item.status || 'Scheduled',
    });
    setIsSlotModalOpen(true);
  };

  const handleSaveSlot = async (e) => {
    e.preventDefault();
    if (!slotForm || slotBusy) return;
    setSlotError('');

    const hrs = calcHours(slotForm.start_time, slotForm.end_time);
    if (slotForm.end_time <= slotForm.start_time) {
      setSlotError('End time must be after start time.');
      return;
    }

    const payload = {
      batch_id: Number(slotForm.batch_id),
      room_id: Number(slotForm.room_id),
      faculty_id: Number(slotForm.faculty_id),
      schedule_date: slotForm.schedule_date,
      start_time: `${formatTimeShort(slotForm.start_time)}:00`,
      end_time: `${formatTimeShort(slotForm.end_time)}:00`,
      training_hours: hrs,
      status: slotForm.status || 'Scheduled',
    };

    setSlotBusy(true);
    try {
      const isEdit = slotMode === 'edit';
      const url = isEdit ? `/schedules/${slotForm.id}` : '/schedules/';
      const res = await apiFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSlotError(data?.detail || 'Schedule validation or conflict check failed.');
        return;
      }

      setIsSlotModalOpen(false);
      setSelectedDate(payload.schedule_date);
      showToast(
        isEdit
          ? 'Schedule slot updated cleanly.'
          : 'New conflict-free schedule slot saved.'
      );
      await refreshTimetable();
    } catch {
      setSlotError('Unable to reach scheduling service.');
    } finally {
      setSlotBusy(false);
    }
  };

  const handleDeleteSlot = async (scheduleId) => {
    if (!window.confirm('Please confirm the deletion of this scheduled class session. Once deleted, the session will no longer appear in the timetable.')) return;
    try {
      const res = await apiFetch(`/schedules/${scheduleId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.detail || 'Failed to delete schedule.', 'error');
        return;
      }
      showToast('Schedule deleted successfully.');
      await refreshTimetable();
    } catch {
      showToast('Network error deleting schedule.', 'error');
    }
  };

  // AI Auto-Schedule Single Slot Recommendation
  const handleRunAutoSchedule = async (e) => {
    e.preventDefault();
    if (aiLoading) return;
    setAiError('');
    setAiRecommendations([]);
    setAiLoading(true);
    try {
      const res = await apiFetch('/auto-scheduling/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batch_id: Number(aiBatchId),
          faculty_id: Number(aiFacultyId),
          schedule_date: aiDate,
          duration_hours: Number(aiDuration),
          preferred_start: `${formatTimeShort(aiStart)}:00`,
          preferred_end: `${formatTimeShort(aiEnd)}:00`,
          limit: 10,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(data?.detail || 'Failed to generate recommendations.');
        return;
      }
      setAiRecommendations(data?.recommendations || []);
      if (!data?.recommendations?.length) {
        setAiError(data?.message || 'No conflict-free slots available in this window.');
      }
    } catch {
      setAiError('Unable to reach auto-scheduling engine.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleBookRecommendedSlot = async (rec) => {
    setSlotBusy(true);
    setAiError('');
    try {
      const res = await apiFetch('/schedules/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batch_id: Number(rec.batch_id),
          room_id: Number(rec.room_id),
          faculty_id: Number(rec.faculty_id),
          schedule_date: rec.schedule_date,
          start_time: rec.start_time,
          end_time: rec.end_time,
          training_hours: Number(rec.duration_hours),
          status: 'Scheduled',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(data?.detail || 'Could not commit slot.');
        return;
      }
      setSelectedDate(rec.schedule_date);
      setIsAiModalOpen(false);
      showToast(`Scheduled ${rec.room_name} (${formatTimeShort(rec.start_time)}–${formatTimeShort(rec.end_time)}) cleanly!`);
      await refreshTimetable();
    } catch {
      setAiError('Network error committing recommended slot.');
    } finally {
      setSlotBusy(false);
    }
  };

  // OR-Tools CP-SAT Multi-Session Solver
  const handleRunOrTools = async (e) => {
    e.preventDefault();
    if (aiLoading) return;
    setAiError('');
    setOrResult(null);
    setAiLoading(true);
    try {
      const res = await apiFetch('/optimization/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schedule_date: aiDate,
          preferred_start: `${formatTimeShort(aiStart)}:00`,
          preferred_end: `${formatTimeShort(aiEnd)}:00`,
          slot_minutes: 30,
          time_limit: 10,
          sessions: orSessions.map((s) => ({
            session_name: s.session_name,
            batch_id: Number(s.batch_id),
            faculty_id: Number(s.faculty_id),
            duration_hours: Number(s.duration_hours),
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(data?.detail || 'OR-Tools optimization failed.');
        return;
      }
      setOrResult(data);
    } catch {
      setAiError('Unable to reach OR-Tools optimization service.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyOrToolsPlan = async () => {
    const recs = orResult?.recommendations || orResult?.recommended_schedule || [];
    if (!Array.isArray(recs) || recs.length === 0) return;

    setSlotBusy(true);
    setAiError('');
    const items = recs.map((item) => {
      const stTime = String(item.start_time || '').length === 5 ? `${item.start_time}:00` : item.start_time;
      const enTime = String(item.end_time || '').length === 5 ? `${item.end_time}:00` : item.end_time;
      const hrs = item.duration_minutes
        ? Math.round((Number(item.duration_minutes) / 60) * 100) / 100
        : Number(item.duration_hours || calcHours(item.start_time, item.end_time));
      return {
        batch_id: Number(item.batch_id),
        room_id: Number(item.room_id),
        faculty_id: Number(item.faculty_id),
        schedule_date: item.schedule_date || aiDate,
        start_time: stTime,
        end_time: enTime,
        training_hours: hrs,
        status: 'Scheduled',
      };
    });

    try {
      const res = await apiFetch('/schedules/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(`Plan rolled back (0 saved): ${data?.detail || `Failed (${res.status})`}`);
        showToast('Failed to apply OR-Tools plan — no sessions were saved.', 'error');
        return;
      }
      setSelectedDate(aiDate);
      setIsAiModalOpen(false);
      showToast(`Applied ${data.created_count || items.length} OR-Tools session(s) atomically.`);
      await refreshTimetable();
    } catch {
      setAiError('Network error applying bulk schedule plan — no sessions were saved.');
    } finally {
      setSlotBusy(false);
    }
  };

  const handlePreviewWeekly = async (e) => {
    if (e) e.preventDefault();
    setAiError('');
    setWkPreview(null);
    setWkLoading(true);
    try {
      const res = await apiFetch('/optimization/weekly/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start_date: wkStartDate,
          end_date: wkEndDate,
          holidays: wkHolidays,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(data?.detail || `Weekly preview failed (${res.status}).`);
        return;
      }
      setWkPreview(data);
    } catch {
      setAiError('Unable to reach weekly timetable generator.');
    } finally {
      setWkLoading(false);
    }
  };

  const handleApplyWeekly = async () => {
    const items = wkPreview?.proposed_sessions || [];
    if (items.length === 0) return;
    if (!window.confirm(`Confirm saving all ${items.length} weekly session(s) in one atomic transaction?`)) return;
    setSlotBusy(true);
    setAiError('');
    try {
      const res = await apiFetch('/optimization/weekly/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          holidays: wkHolidays,
          items: items.map((s) => ({
            schedule_date: s.schedule_date,
            start_time: s.start_time,
            end_time: s.end_time,
            batch_id: Number(s.batch_id),
            faculty_id: Number(s.faculty_id),
            room_id: Number(s.room_id),
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(`Weekly apply rolled back (0 saved): ${data?.detail || `Failed (${res.status})`}`);
        return;
      }
      setWkPreview(null);
      setSelectedDate(wkStartDate);
      setIsAiModalOpen(false);
      showToast(`Saved ${data.created_count || items.length} weekly session(s) atomically.`);
      await refreshTimetable();
    } catch {
      setAiError('Network error saving weekly timetable — nothing was saved.');
    } finally {
      setSlotBusy(false);
    }
  };

  const orAssignments = orResult?.recommendations || orResult?.recommended_schedule || [];

  return (
    <div className="animate-fadeIn" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header Banner */}
      <div
        className="dt-header-banner"
        style={{ background: 'linear-gradient(135deg, #091534 0%, #102a63 55%, #1d4ed8 100%)' }}
      >
        <div>
          <h2>Smart Class Timetable &amp; Conflict-Free AI Scheduler</h2>
          <p>
            Manage daily classroom &amp; lab allocations, inspect room/faculty/capacity conflicts,
            and compute optimal schedules with Google OR-Tools.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={refreshTimetable}
            style={{
              background: 'rgba(255, 255, 255, 0.14)',
              color: '#ffffff',
              border: '1px solid rgba(255, 255, 255, 0.3)',
              padding: '0.48rem 0.9rem',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <IconRotate size={14} />
            <span>Sync</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setAiError('');
                  setAiRecommendations([]);
                  setOrResult(null);
                  setWkPreview(null);
                  setAiDate(selectedDate || new Date().toISOString().split('T')[0]);
                  // Bug 2 fix: ensure aiBatchId, aiFacultyId, and orSessions reference valid loaded records
                  const validBatchIds = new Set(batches.map((b) => Number(b.id)));
                  const validFacultyIds = new Set(faculty.map((f) => Number(f.id)));
                  const firstBatch = batches[0];
                  const firstFaculty = faculty[0];
                  if (firstBatch && !validBatchIds.has(Number(aiBatchId))) {
                    setAiBatchId(firstBatch.id);
                  }
                  if (firstFaculty && !validFacultyIds.has(Number(aiFacultyId))) {
                    setAiFacultyId(firstFaculty.id);
                  }
                  if (firstBatch && firstFaculty) {
                    setOrSessions((prev) =>
                      prev.length === 0
                        ? [{
                            session_name: firstBatch.batch_name || 'Session 1',
                            batch_id: firstBatch.id,
                            faculty_id: firstFaculty.id,
                            duration_hours: 2,
                          }]
                        : prev.map((row) => ({
                            ...row,
                            batch_id: validBatchIds.has(Number(row.batch_id)) ? row.batch_id : firstBatch.id,
                            faculty_id: validFacultyIds.has(Number(row.faculty_id)) ? row.faculty_id : firstFaculty.id,
                          }))
                    );
                  }
                  setIsAiModalOpen(true);
                }}
                style={{
                  background: '#ffffff',
                  color: '#102a63',
                  border: 'none',
                  padding: '0.48rem 0.95rem',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.2)',
                }}
              >
                <IconAiAutoSchedule size={18} />
                <span>AI Auto-Schedule</span>
              </button>

              <button
                type="button"
                onClick={openCreateSlot}
                style={{
                  background: '#4f46e5',
                  color: '#ffffff',
                  border: '1px solid rgba(255,255,255,0.2)',
                  padding: '0.48rem 0.95rem',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <IconPlus size={15} />
                <span>Add Schedule Slot</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.85rem 1.1rem',
            borderRadius: '10px',
            fontSize: '0.85rem',
            fontWeight: 600,
            background: toast.type === 'error' ? '#fef2f2' : '#ecfdf5',
            color: toast.type === 'error' ? '#b91c1c' : '#047857',
            border: `1px solid ${toast.type === 'error' ? '#fecaca' : '#a7f3d0'}`,
          }}
        >
          {toast.type === 'error' ? <IconAlertTriangle size={16} /> : <IconCheck size={16} />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="bio-kpi-summary-strip">
        <div className="bio-summary-card">
          <div className="bio-summary-icon">
            <IconCalendar size={20} />
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">{schedules.length}</span>
            <span className="bio-summary-lbl">Total Scheduled Sessions</span>
          </div>
        </div>
        <div className="bio-summary-card">
          <div className="bio-summary-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
            <IconClock size={20} />
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">{totalHours} hrs</span>
            <span className="bio-summary-lbl">Allocated Training Hours</span>
          </div>
        </div>
        <div className="bio-summary-card">
          <div
            className="bio-summary-icon"
            style={{
              background: conflicts.length > 0 ? '#fff1f2' : '#ecfdf5',
              color: conflicts.length > 0 ? '#be123c' : '#047857',
            }}
          >
            {conflicts.length > 0 ? <IconAlertTriangle size={20} /> : <IconCheck size={20} />}
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">{conflicts.length}</span>
            <span className="bio-summary-lbl">Active Schedule Conflicts</span>
          </div>
        </div>
        <div className="bio-summary-card">
          <div className="bio-summary-icon" style={{ background: '#eef2ff', color: '#4338ca' }}>
            <IconBuilding size={20} />
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">
              {new Set(schedules.map((s) => Number(s.room_id)).filter((id) => teachingRoomIdSet.has(id))).size} / {teachingRooms.length}
            </span>
            <span className="bio-summary-lbl">Scheduled Facilities</span>
          </div>
        </div>
      </div>

      {/* Active Conflict Inspector */}
      {conflicts.length > 0 && (
        <div
          className="smart-card"
          style={{
            padding: '1rem 1.25rem',
            background: '#fff1f2',
            border: '1px solid #fecdd3',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.65rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: '#9f1239' }}>
              <IconAlertTriangle size={18} />
              <strong style={{ fontSize: '0.92rem' }}>
                {conflicts.length} Schedule Conflict{conflicts.length > 1 ? 's' : ''} Detected in
                Database
              </strong>
            </div>
            <span style={{ fontSize: '0.76rem', color: '#be123c', fontWeight: 600 }}>
              Conflicting cards are highlighted below
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {conflicts.map((c, idx) => {
              const roomObj = c.room_id ? roomMap.get(Number(c.room_id)) : null;
              const facObj = c.faculty_id ? facultyMap.get(Number(c.faculty_id)) : null;
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    background: '#ffffff',
                    border: '1px solid #fecdd3',
                    borderRadius: '8px',
                    padding: '0.55rem 0.85rem',
                    fontSize: '0.8rem',
                    color: '#334155',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <span
                      style={{
                        fontWeight: 700,
                        color: '#be123c',
                        marginRight: '0.5rem',
                      }}
                    >
                      [{c.conflict_type}]
                    </span>
                    <span>{c.message}</span>
                    {roomObj && (
                      <span style={{ color: '#475569' }}>
                        {' '}
                        ({roomObj.room_number} — {roomObj.room_name})
                      </span>
                    )}
                    {facObj && <span style={{ color: '#475569' }}> ({facObj.full_name})</span>}
                    {c.date && (
                      <span style={{ color: '#64748b', marginLeft: '0.4rem' }}>• {c.date}</span>
                    )}
                  </div>
                  {c.date && (
                    <button
                      type="button"
                      className="smart-action-btn"
                      onClick={() => setSelectedDate(c.date)}
                    >
                      Inspect Date
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Toolbar: View Mode + Date Chips + Filters */}
      <div className="smart-card" style={{ padding: '1rem 1.25rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.85rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`bio-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
            >
              <IconGrid size={16} />
              <span> Room Matrix Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`bio-view-btn ${viewMode === 'table' ? 'active' : ''}`}
            >
              <IconUsers size={16} />
              <span>Schedule List</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <span style={{ position: 'absolute', left: '0.65rem', color: '#64748b' }}>
                <IconSearch size={14} />
              </span>
              <input
                type="text"
                placeholder="Search batch, room, faculty..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="smart-table-search tt-toolbar-search"
                style={{ paddingLeft: '2rem' }}
              />
            </div>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="smart-table-search"
              title="Filter by date (clear to show all in table view)"
            />

            {selectedDate && (
              <button
                type="button"
                className="smart-action-btn"
                onClick={() => setSelectedDate('')}
              >
                All Dates
              </button>
            )}

            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="smart-table-search"
            >
              <option value="all">All Rooms / Labs</option>
              {teachingRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.room_number} — {r.room_name}
                </option>
              ))}
            </select>

            <select
              value={facultyFilter}
              onChange={(e) => setFacultyFilter(e.target.value)}
              className="smart-table-search"
            >
              <option value="all">All Faculty</option>
              {faculty.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* VIEW 1: ROOM MATRIX GRID */}
      {viewMode === 'grid' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
            gap: '1rem',
          }}
        >
          {loading ? (
            <div className="smart-card" style={{ padding: '2rem', gridColumn: '1 / -1', textAlign: 'center', color: '#64748b' }}>
              Loading campus timetable...
            </div>
          ) : (
            matrixRooms.map((r) => {
              const roomSessions = filteredSchedules.filter(
                (s) => Number(s.room_id) === Number(r.id)
              );
              return (
                <div key={r.id} className="smart-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #e2e8f0',
                      paddingBottom: '0.6rem',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a' }}>
                        {r.room_number} — {r.room_name}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                        {r.room_type} • {r.capacity} Seats
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: roomSessions.length > 0 ? '#eff6ff' : '#f1f5f9',
                        color: roomSessions.length > 0 ? '#1d4ed8' : '#64748b',
                      }}
                    >
                      {roomSessions.length} slot{roomSessions.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {roomSessions.length === 0 ? (
                    <div
                      style={{
                        padding: '1.1rem',
                        borderRadius: '8px',
                        background: '#f8fafc',
                        border: '1px dashed #cbd5e1',
                        fontSize: '0.78rem',
                        color: '#64748b',
                        textAlign: 'center',
                      }}
                    >
                      No sessions scheduled {selectedDate ? `on ${selectedDate}` : ''}.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                      {roomSessions.map((slot) => (
                        <div
                          key={slot.id}
                          style={{
                            padding: '0.7rem 0.8rem',
                            borderRadius: '10px',
                            background: slot.hasConflict ? '#fff1f2' : '#f8fafc',
                            border: slot.hasConflict
                              ? '1.5px solid #f43f5e'
                              : '1px solid #e2e8f0',
                            borderLeft: slot.hasConflict
                              ? '4px solid #e11d48'
                              : '4px solid #1d4ed8',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.5rem',
                            }}
                          >
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                color: slot.hasConflict ? '#be123c' : '#102a63',
                              }}
                            >
                              {slot.startShort} – {slot.endShort} ({slot.training_hours}h)
                            </span>
                            <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                              {slot.schedule_date}
                            </span>
                          </div>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0f172a', marginTop: '0.2rem' }}>
                            {slot.batchCode} — {slot.batchName}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '0.15rem' }}>
                            {slot.facultyName}
                          </div>
                          {slot.hasConflict && (
                            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#be123c', marginTop: '0.25rem' }}>
                              Conflict detected — click Edit to reassign
                            </div>
                          )}
                          {isAdmin && (
                            <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.45rem' }}>
                              <button
                                type="button"
                                className="smart-action-btn"
                                onClick={() => openEditSlot(slot)}
                              >
                                <IconEdit size={12} />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className="smart-action-btn"
                                style={{ color: '#be123c', borderColor: '#fecdd3' }}
                                onClick={() => handleDeleteSlot(slot.id)}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* VIEW 2: SCHEDULE DIRECTORY TABLE */}
      {viewMode === 'table' && (
        <div className="smart-table-wrapper">
          <div style={{ overflowX: 'auto' }}>
            <table className="smart-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Time Slot</th>
                  <th>Room / Lab</th>
                  <th>Batch &amp; Course</th>
                  <th>Assigned Faculty</th>
                  <th>Status</th>
                  {isAdmin && <th style={{ textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                      No schedule records match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredSchedules.map((s) => (
                    <tr key={s.id} style={s.hasConflict ? { background: '#fff1f2' } : undefined}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', fontWeight: 600 }}>
                        {s.schedule_date}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                        {s.startShort} – {s.endShort} ({s.training_hours}h)
                      </td>
                      <td>
                        <strong>{s.roomNumber}</strong> — {s.roomName}
                      </td>
                      <td>
                        <strong>{s.batchCode}</strong> — {s.batchName}
                        {s.courseName && (
                          <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{s.courseName}</div>
                        )}
                      </td>
                      <td>{s.facultyName}</td>
                      <td>
                        <span className={`smart-status-badge ${s.hasConflict ? 'high' : 'normal'}`}>
                          {s.hasConflict ? 'Conflict' : s.status || 'Scheduled'}
                        </span>
                      </td>
                      {isAdmin && (
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            <button
                              type="button"
                              className="smart-action-btn"
                              onClick={() => openEditSlot(s)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="smart-action-btn"
                              style={{ color: '#be123c', borderColor: '#fecdd3', background: '#fff1f2' }}
                              onClick={() => handleDeleteSlot(s.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE / EDIT SCHEDULE MODAL */}
      {isSlotModalOpen && slotForm && createPortal(
        <div className="dt-modal-backdrop" style={{ zIndex: 9999 }} onClick={() => setIsSlotModalOpen(false)}>
          <div className="dt-modal-card tt-modal-card" style={{ maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="dt-modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                  {slotMode === 'create' ? 'Schedule New Session' : `Edit Schedule #${slotForm.id}`}
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.78rem', color: '#cbd5e1' }}>
                  Automatic server-side room, faculty, and seating capacity conflict verification
                </p>
              </div>
              <button type="button" className="dt-modal-close" onClick={() => setIsSlotModalOpen(false)}>
                <IconX size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="dt-modal-body" style={{ gap: '0.9rem' }}>
              {slotError && (
                <div
                  style={{
                    padding: '0.7rem 0.9rem',
                    borderRadius: '8px',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                  }}
                >
                  {slotError}
                </div>
              )}

              <div className="tt-grid-2">
                <div>
                  <label className="sim-field-label">Training Batch</label>
                  <select
                    className="sim-select"
                    value={slotForm.batch_id}
                    onChange={(e) => setSlotForm((p) => ({ ...p, batch_id: Number(e.target.value) }))}
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batch_code} — {b.batch_name} ({b.student_count} students)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sim-field-label">Room / Lab</label>
                  <select
                    className="sim-select"
                    value={slotForm.room_id}
                    onChange={(e) => setSlotForm((p) => ({ ...p, room_id: Number(e.target.value) }))}
                  >
                    {teachingRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.room_number} — {r.room_name} ({r.capacity} seats)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="tt-grid-2-wide">
                <div>
                  <label className="sim-field-label">Assigned Faculty</label>
                  <select
                    className="sim-select"
                    value={slotForm.faculty_id}
                    onChange={(e) => setSlotForm((p) => ({ ...p, faculty_id: Number(e.target.value) }))}
                  >
                    {faculty.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.employee_code} — {f.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="sim-field-label">Schedule Date</label>
                  <input
                    type="date"
                    required
                    className="sim-input"
                    value={slotForm.schedule_date}
                    onChange={(e) => setSlotForm((p) => ({ ...p, schedule_date: e.target.value }))}
                  />
                </div>
              </div>

              <div className="tt-grid-3">
                <div>
                  <label className="sim-field-label">Start Time</label>
                  <input
                    type="time"
                    required
                    className="sim-input"
                    value={slotForm.start_time}
                    onChange={(e) => setSlotForm((p) => ({ ...p, start_time: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="sim-field-label">End Time</label>
                  <input
                    type="time"
                    required
                    className="sim-input"
                    value={slotForm.end_time}
                    onChange={(e) => setSlotForm((p) => ({ ...p, end_time: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="sim-field-label">Status</label>
                  <select
                    className="sim-select"
                    value={slotForm.status}
                    onChange={(e) => setSlotForm((p) => ({ ...p, status: e.target.value }))}
                  >
                    <option value="Scheduled">Scheduled</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button
                  type="button"
                  className="smart-action-btn"
                  onClick={() => setIsSlotModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={slotBusy}
                  style={{
                    background: '#102a63',
                    color: '#ffffff',
                    border: 'none',
                    padding: '0.55rem 1.2rem',
                    borderRadius: '8px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {slotBusy ? 'Saving...' : slotMode === 'create' ? 'Create Schedule' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* AI AUTO-SCHEDULING & OR-TOOLS OPTIMIZATION MODAL */}
      {isAiModalOpen && createPortal(
        <div className="dt-modal-backdrop" style={{ zIndex: 9999 }} onClick={() => setIsAiModalOpen(false)}>
          <div className="dt-modal-card tt-modal-card" style={{ maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="dt-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.14)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    flexShrink: 0,
                  }}
                >
                  <IconAiAutoSchedule size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#ffffff' }}>
                    AI Conflict-Free Scheduling &amp; OR-Tools Optimizer
                  </h3>
                  <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.78rem', color: '#cbd5e1' }}>
                    Find best-fit rooms with zero time, faculty, or seating clashes
                  </p>
                </div>
              </div>
              <button type="button" className="dt-modal-close" onClick={() => setIsAiModalOpen(false)}>
                <IconX size={18} />
              </button>
            </div>

            <div className="dt-modal-body" style={{ gap: '1rem', color: '#0f172a' }}>
              <div className="bio-view-toggle-group" style={{ alignSelf: 'flex-start' }}>
                <button
                  type="button"
                  onClick={() => { setAiTab('single'); setAiError(''); }}
                  className={`bio-view-btn ${aiTab === 'single' ? 'active' : ''}`}
                >
                  Single Slot Finder
                </button>
                <button
                  type="button"
                  onClick={() => { setAiTab('ortools'); setAiError(''); }}
                  className={`bio-view-btn ${aiTab === 'ortools' ? 'active' : ''}`}
                >
                  OR-Tools Multi-Session Solver
                </button>
                <button
                  type="button"
                  onClick={() => { setAiTab('weekly'); setAiError(''); }}
                  className={`bio-view-btn ${aiTab === 'weekly' ? 'active' : ''}`}
                >
                  Weekly Generator
                </button>
              </div>

              {aiError && (
                <div
                  style={{
                    padding: '0.7rem 0.9rem',
                    borderRadius: '8px',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                  }}
                >
                  {aiError}
                </div>
              )}

              {aiTab === 'single' && (
                <>
                  <form onSubmit={handleRunAutoSchedule} className="tt-grid-3">
                    <div>
                      <label className="sim-field-label">Batch</label>
                      <select
                        className="sim-select"
                        value={aiBatchId}
                        onChange={(e) => setAiBatchId(Number(e.target.value))}
                      >
                        {batches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.batch_code} ({b.student_count} seats)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="sim-field-label">Faculty</label>
                      <select
                        className="sim-select"
                        value={aiFacultyId}
                        onChange={(e) => setAiFacultyId(Number(e.target.value))}
                      >
                        {faculty.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.full_name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="sim-field-label">Target Date</label>
                      <input
                        type="date"
                        className="sim-input"
                        value={aiDate}
                        onChange={(e) => setAiDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="sim-field-label">Duration (Hours)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="8"
                        className="sim-input"
                        value={aiDuration}
                        onChange={(e) => setAiDuration(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label className="sim-field-label">Window Start</label>
                      <input
                        type="time"
                        className="sim-input"
                        value={aiStart}
                        onChange={(e) => setAiStart(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="sim-field-label">Window End</label>
                      <input
                        type="time"
                        className="sim-input"
                        value={aiEnd}
                        onChange={(e) => setAiEnd(e.target.value)}
                      />
                    </div>
                    <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="submit"
                        disabled={aiLoading}
                        style={{
                          background: '#102a63',
                          color: '#ffffff',
                          border: 'none',
                          padding: '0.52rem 1.15rem',
                          borderRadius: '8px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {aiLoading ? 'Analyzing Slots...' : 'Find Conflict-Free Slots'}
                      </button>
                    </div>
                  </form>

                  {aiRecommendations.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '240px', overflowY: 'auto' }}>
                      {aiRecommendations.map((rec, i) => (
                        <div
                          key={i}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '0.75rem',
                            padding: '0.65rem 0.85rem',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            background: i === 0 ? '#eff6ff' : '#ffffff',
                          }}
                        >
                          <div style={{ fontSize: '0.84rem', color: '#0f172a' }}>
                            <strong style={{ color: '#0f172a' }}>{rec.room_name}</strong>{' '}
                            <span style={{ color: '#475569' }}>
                              ({rec.capacity} seats, waste {rec.room_capacity_waste})
                            </span>{' '}
                            •{' '}
                            <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#1e3a8a' }}>
                              {formatTimeShort(rec.start_time)} – {formatTimeShort(rec.end_time)}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={slotBusy}
                            onClick={() => handleBookRecommendedSlot(rec)}
                            style={{
                              background: '#059669',
                              color: '#ffffff',
                              border: 'none',
                              padding: '0.38rem 0.85rem',
                              borderRadius: '6px',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Book Slot
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {aiTab === 'ortools' && (
                <>
                  <form onSubmit={handleRunOrTools} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div className="tt-grid-3">
                      <div>
                        <label className="sim-field-label">Target Date</label>
                        <input
                          type="date"
                          className="sim-input"
                          value={aiDate}
                          onChange={(e) => setAiDate(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="sim-field-label">Day Start</label>
                        <input
                          type="time"
                          className="sim-input"
                          value={aiStart}
                          onChange={(e) => setAiStart(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="sim-field-label">Day End</label>
                        <input
                          type="time"
                          className="sim-input"
                          value={aiEnd}
                          onChange={(e) => setAiEnd(e.target.value)}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {orSessions.map((sess, idx) => (
                        <div key={idx} className="tt-session-row">
                          <select
                            className="sim-select"
                            value={sess.batch_id}
                            onChange={(e) => {
                              const bid = Number(e.target.value);
                              const bObj = batchMap.get(bid);
                              setOrSessions((prev) =>
                                prev.map((row, rIdx) =>
                                  rIdx === idx
                                    ? { ...row, batch_id: bid, session_name: bObj?.batch_name || row.session_name }
                                    : row
                                )
                              );
                            }}
                          >
                            {batches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.batch_code} ({b.student_count} seats)
                              </option>
                            ))}
                          </select>
                          <select
                            className="sim-select"
                            value={sess.faculty_id}
                            onChange={(e) => {
                              const fid = Number(e.target.value);
                              setOrSessions((prev) =>
                                prev.map((row, rIdx) => (rIdx === idx ? { ...row, faculty_id: fid } : row))
                              );
                            }}
                          >
                            {faculty.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.full_name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            max="8"
                            className="sim-input"
                            value={sess.duration_hours}
                            onChange={(e) => {
                              const d = Number(e.target.value);
                              setOrSessions((prev) =>
                                prev.map((row, rIdx) => (rIdx === idx ? { ...row, duration_hours: d } : row))
                              );
                            }}
                          />
                          {orSessions.length > 1 && (
                            <button
                              type="button"
                              className="smart-action-btn"
                              onClick={() =>
                                setOrSessions((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                              }
                            >
                              <IconX size={13} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="smart-action-btn"
                        onClick={() =>
                          setOrSessions((prev) => [
                            ...prev,
                            {
                              session_name: `Session ${prev.length + 1}`,
                              batch_id: batches[prev.length % (batches.length || 1)]?.id || 1,
                              faculty_id: faculty[prev.length % (faculty.length || 1)]?.id || 1,
                              duration_hours: 2,
                            },
                          ])
                        }
                      >
                        <IconPlus size={13} />
                        <span>Add Session</span>
                      </button>

                      <button
                        type="submit"
                        disabled={aiLoading}
                        style={{
                          background: '#102a63',
                          color: '#ffffff',
                          border: 'none',
                          padding: '0.52rem 1.15rem',
                          borderRadius: '8px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {aiLoading ? 'Solving CP-SAT...' : 'Optimize Schedule'}
                      </button>
                    </div>
                  </form>

                  {orResult && (
                    <div style={{ border: '1px solid #bfdbfe', background: '#eff6ff', borderRadius: '10px', padding: '0.85rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <strong style={{ fontSize: '0.85rem', color: '#102a63' }}>
                          <IconInfo size={14} /> Solver Status: {orResult.solver_status || orResult.status || 'Optimal'} ({orAssignments.length} assigned)
                        </strong>
                        {orAssignments.length > 0 && (
                          <button
                            type="button"
                            disabled={slotBusy}
                            onClick={handleApplyOrToolsPlan}
                            style={{
                              background: '#059669',
                              color: '#ffffff',
                              border: 'none',
                              padding: '0.38rem 0.85rem',
                              borderRadius: '6px',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Apply All to Database
                          </button>
                        )}
                      </div>
                      {orAssignments.map((a, idx) => (
                        <div key={idx} style={{ fontSize: '0.8rem', color: '#1e293b', padding: '0.2rem 0' }}>
                          • {a.session_name || `Batch #${a.batch_id}`} →{' '}
                          <strong>{a.room_name || `Room #${a.room_id}`}</strong> ({formatTimeShort(a.start_time)} – {formatTimeShort(a.end_time)})
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {aiTab === 'weekly' && (
                <>
                  <form onSubmit={handlePreviewWeekly} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div className="tt-grid-3">
                      <div>
                        <label className="sim-field-label">Start Date</label>
                        <input type="date" required className="sim-input" value={wkStartDate} onChange={(e) => { setWkStartDate(e.target.value); setWkPreview(null); }} />
                      </div>
                      <div>
                        <label className="sim-field-label">End Date</label>
                        <input type="date" required className="sim-input" value={wkEndDate} onChange={(e) => { setWkEndDate(e.target.value); setWkPreview(null); }} />
                      </div>
                      <div>
                        <label className="sim-field-label">Holidays (optional, YYYY-MM-DD)</label>
                        <input type="text" className="sim-input" placeholder="2026-12-25, 2027-01-01" value={wkHolidays} onChange={(e) => { setWkHolidays(e.target.value); setWkPreview(null); }} />
                      </div>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#475569' }}>
                      Rules: Mon–Fri, 09:00–17:00, lunch 13:00–14:00 excluded (slots: 09:00–11:00, 11:00–13:00, 14:00–16:00). One 2-hour session per Active batch per day using its fixed faculty. Existing non-cancelled dates are skipped.
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="submit"
                        disabled={wkLoading}
                        style={{
                          background: '#102a63',
                          color: '#ffffff',
                          border: 'none',
                          padding: '0.52rem 1.15rem',
                          borderRadius: '8px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {wkLoading ? 'Generating Preview...' : 'Preview Weekly Plan'}
                      </button>
                    </div>
                  </form>

                  {wkPreview && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      <div style={{ border: '1px solid #bfdbfe', background: '#eff6ff', borderRadius: '10px', padding: '0.8rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                          <strong style={{ fontSize: '0.84rem', color: '#102a63' }}>
                            Proposed: {wkPreview.proposed_count} | Skipped (already scheduled): {wkPreview.skipped_existing_count} | Unscheduled: {wkPreview.unscheduled_count}
                          </strong>
                          {wkPreview.proposed_count > 0 && (
                            <button
                              type="button"
                              disabled={slotBusy}
                              onClick={handleApplyWeekly}
                              style={{
                                background: '#059669',
                                color: '#ffffff',
                                border: 'none',
                                padding: '0.4rem 0.9rem',
                                borderRadius: '6px',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {slotBusy ? 'Saving...' : `Confirm & Save All (${wkPreview.proposed_count})`}
                            </button>
                          )}
                        </div>
                        {wkPreview.proposed_sessions?.length > 0 && (
                          <div style={{ maxHeight: '190px', overflowY: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                              <thead>
                                <tr style={{ textAlign: 'left', color: '#334155', borderBottom: '1px solid #cbd5e1' }}>
                                  <th style={{ padding: '3px 6px' }}>Date</th>
                                  <th style={{ padding: '3px 6px' }}>Time</th>
                                  <th style={{ padding: '3px 6px' }}>Batch</th>
                                  <th style={{ padding: '3px 6px' }}>Room</th>
                                  <th style={{ padding: '3px 6px' }}>Faculty</th>
                                </tr>
                              </thead>
                              <tbody>
                                {wkPreview.proposed_sessions.map((s, i) => (
                                  <tr key={i} style={{ borderTop: '1px solid #dbeafe' }}>
                                    <td style={{ padding: '3px 6px', fontFamily: 'monospace' }}>{s.schedule_date}</td>
                                    <td style={{ padding: '3px 6px', fontFamily: 'monospace' }}>{formatTimeShort(s.start_time)}–{formatTimeShort(s.end_time)}</td>
                                    <td style={{ padding: '3px 6px' }}>{s.batch_code}</td>
                                    <td style={{ padding: '3px 6px' }}>{s.room_number}</td>
                                    <td style={{ padding: '3px 6px' }}>{s.faculty_name}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {wkPreview.skipped_existing?.length > 0 && (
                        <div style={{ border: '1px solid #cbd5e1', background: '#f8fafc', borderRadius: '8px', padding: '0.65rem 0.8rem', fontSize: '0.76rem', color: '#334155', maxHeight: '120px', overflowY: 'auto' }}>
                          <strong>Skipped — already has a non-cancelled session:</strong>
                          {wkPreview.skipped_existing.map((sk, i) => (
                            <div key={i}>• {sk.schedule_date} — {sk.batch_code}: {sk.reason}</div>
                          ))}
                        </div>
                      )}

                      {wkPreview.unscheduled?.length > 0 && (
                        <div style={{ border: '1px solid #fcd34d', background: '#fffbeb', borderRadius: '8px', padding: '0.65rem 0.8rem', fontSize: '0.76rem', color: '#92400e', maxHeight: '140px', overflowY: 'auto' }}>
                          <strong>Could not be scheduled:</strong>
                          {wkPreview.unscheduled.map((u, i) => (
                            <div key={i}>• {u.schedule_date} — {u.batch_code}: {u.reason}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
