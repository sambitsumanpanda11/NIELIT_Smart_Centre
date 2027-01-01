
import { isTeachingRoom, normalizeRoomType } from './roomClassification.js';

/**
 * Returns today's YYYY-MM-DD in India time (Asia/Kolkata).
 */
export function getTodayIST(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Returns the current week Monday..Friday date range in India time (Asia/Kolkata).
 */
export function getCurrentWeekMonFriIST(now = new Date()) {
  const todayStr = getTodayIST(now);
  const [y, m, d] = todayStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const day = utcDate.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(utcDate);
  mon.setUTCDate(utcDate.getUTCDate() + diffToMon);
  const fri = new Date(mon);
  fri.setUTCDate(mon.getUTCDate() + 4);
  const fmt = (dt) => dt.toISOString().slice(0, 10);
  return { startDate: fmt(mon), endDate: fmt(fri), todayIST: todayStr };
}

/**
 * True when room is a teaching room and NOT a Classroom (covers Computer Lab, IoT Lab, Lab / Drone Lab, etc.).
 */
export function isTeachingLab(roomType) {
  return isTeachingRoom(roomType) && normalizeRoomType(roomType) !== 'classroom';
}

/**
 * True when room is a teaching Classroom.
 */
export function isTeachingClassroom(roomType) {
  return normalizeRoomType(roomType) === 'classroom';
}

/**
 * Computes weighted group utilisation (total_scheduled / total_available * 100),
 * NEVER an average of room percentages.
 * Returns { state: 'unavailable' | 'no_data' | 'loading' | 'ok', overall, labs, classrooms, isPlanned, ... }
 */
export function computeDashboardUtilisation(liveData, { error = null, loading = false, todayIST = getTodayIST() } = {}) {
  if (error) {
    return { state: 'unavailable', error, isPlanned: false, overall: null, labs: null, classrooms: null, totalRooms: null };
  }
  if (loading || !liveData) {
    return { state: 'loading', error: null, isPlanned: false, overall: null, labs: null, classrooms: null, totalRooms: null };
  }

  const endDate = liveData.end_date || '';
  const isPlanned = Boolean(endDate && endDate > todayIST);

  if (!liveData.has_data) {
    return {
      state: 'no_data',
      error: null,
      isPlanned,
      startDate: liveData.start_date,
      endDate: liveData.end_date,
      totalRooms: liveData.total_rooms ?? 0,
      overall: null,
      labs: null,
      classrooms: null,
    };
  }

  const rooms = Array.isArray(liveData.rooms) ? liveData.rooms.filter((r) => isTeachingRoom(r.room_type)) : [];

  const sumGroup = (groupRooms) => {
    const scheduled = Math.round(groupRooms.reduce((s, r) => s + Number(r.scheduled_hours || 0), 0) * 100) / 100;
    const available = Math.round(groupRooms.reduce((s, r) => s + Number(r.available_hours || 0), 0) * 100) / 100;
    if (available <= 0) return { scheduled, available, percentage: null, count: groupRooms.length };
    return {
      scheduled,
      available,
      percentage: Math.round((scheduled / available) * 10000) / 100,
      count: groupRooms.length,
    };
  };

  const overallScheduled = Math.round(Number(liveData.total_scheduled_hours || 0) * 100) / 100;
  const overallAvailable = Math.round(Number(liveData.total_available_hours || 0) * 100) / 100;
  const overallPct = overallAvailable > 0
    ? Math.round((overallScheduled / overallAvailable) * 10000) / 100
    : null;

  return {
    state: 'ok',
    error: null,
    isPlanned,
    startDate: liveData.start_date,
    endDate: liveData.end_date,
    totalRooms: liveData.total_rooms ?? rooms.length,
    overall: {
      scheduled: overallScheduled,
      available: overallAvailable,
      percentage: overallPct,
      count: rooms.length,
    },
    labs: sumGroup(rooms.filter((r) => isTeachingLab(r.room_type))),
    classrooms: sumGroup(rooms.filter((r) => isTeachingClassroom(r.room_type))),
  };
}
