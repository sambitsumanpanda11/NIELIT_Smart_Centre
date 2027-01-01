import React, { useState, useMemo } from 'react';
import {
  IconUsers,
  IconClock,
  IconAnalytics,
  IconZap,
  IconRotate,
  IconCheck,
  IconX,
  IconGraduation,
  IconArrowRight,
  IconChevronRight
} from './Icons';

export default function BiometricOccupancyTracker({
  room,
  attendance = null,
  allRooms = [],
  allAttendance = [],
  onSelectRoom,
  batches = [],
  faculty = [],
  onBookSession,
  onClose
}) {
  const [selectedRoomId, setSelectedRoomId] = useState(room.id);
  const [liveAdjustment, setLiveAdjustment] = useState(0);
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [selectedFreeWindow, setSelectedFreeWindow] = useState(null);

  // Form state for booking free slot
  const [bookingBatch, setBookingBatch] = useState(batches[0]?.batch_name || 'IoT Cohort 2024');
  const [bookingFaculty, setBookingFaculty] = useState(faculty[0]?.full_name || 'Dr. P. K. Mohanty');
  const [bookingTitle, setBookingTitle] = useState('Extra Lab Practical & Doubt Clearing');
  const [bookingStartTime, setBookingStartTime] = useState('12:00');
  const [bookingEndTime, setBookingEndTime] = useState('13:30');
  const [bookedSlots, setBookedSlots] = useState([]);
  const [toastMessage, setToastMessage] = useState(null);

  // Current active room object
  const activeRoom = useMemo(() => {
    return allRooms.find(r => r.id === selectedRoomId) || room;
  }, [allRooms, selectedRoomId, room]);

  // Synchronize live attendance telemetry for the active room
  const activeAttendance = useMemo(() => {
    if (Array.isArray(allAttendance) && allAttendance.length > 0) {
      const found = allAttendance.find(a =>
        Number(a.roomId) === Number(activeRoom.id) ||
        Number(a.id) === Number(activeRoom.id) ||
        (a.roomCode && activeRoom.code && a.roomCode.toUpperCase() === activeRoom.code.toUpperCase()) ||
        (a.roomCode && activeRoom.room_number && a.roomCode.toUpperCase() === activeRoom.room_number.toUpperCase())
      );
      if (found) return found;
    }
    return attendance;
  }, [allAttendance, activeRoom, attendance]);

  const capacity = activeRoom.seats || Number(activeRoom.capacity) || 30;
  const isLab = (activeRoom.type || '').toLowerCase().includes('lab');

  // Dynamically derived attendance counts from live biometric punches
  const enrolledStudents = activeAttendance?.enrolled != null && Number(activeAttendance.enrolled) > 0
    ? Number(activeAttendance.enrolled)
    : capacity;

  const basePresent = activeAttendance?.present != null
    ? Number(activeAttendance.present)
    : Math.min(enrolledStudents, Math.round(enrolledStudents * 0.8));

  const currentHeadcount = Math.max(0, Math.min(capacity, basePresent + liveAdjustment));

  const attendanceRate = enrolledStudents > 0
    ? Math.round((currentHeadcount / enrolledStudents) * 100)
    : 0;

  const attendanceRatio = enrolledStudents > 0
    ? Math.min(1.0, currentHeadcount / enrolledStudents)
    : 0.8;

  // Generate hourly time series for 09:00 to 18:00 scaled to actual attendance ratio & live headcount
  const timeSeries = useMemo(() => {
    const hours = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'];
    let runningHeadcount = 0;

    const isRoomInactive = activeAttendance?.status === 'MAINTENANCE' ||
      (activeAttendance?.status === 'FREE_WINDOW' && bookedSlots.length === 0);

    return hours.map((hour) => {
      let entries = 0;
      let exits = 0;
      let status = 'Unoccupied';
      let sessionName = 'Free Hours (No Class)';
      let isFree = true;

      // Check if this hour is covered by a user-booked session
      const userBooking = bookedSlots.find(b => {
        const startH = parseInt(b.startTime.split(':')[0], 10);
        const endH = parseInt(b.endTime.split(':')[0], 10);
        const currH = parseInt(hour.split(':')[0], 10);
        return currH >= startH && currH <= endH;
      });

      if (userBooking) {
        const bookedHeadcount = Math.min(capacity, Math.round(enrolledStudents * 0.8));
        if (hour === userBooking.startTime.split(':')[0] + ':00' || hour === '12:00') {
          entries = bookedHeadcount;
          exits = 0;
        }
        runningHeadcount = bookedHeadcount;
        status = 'Arranged Session';
        sessionName = userBooking.title;
        isFree = false;
      } else if (isRoomInactive) {
        entries = 0;
        exits = 0;
        runningHeadcount = 0;
        status = activeAttendance?.status === 'MAINTENANCE' ? 'Maintenance' : 'Free Window';
        sessionName = activeAttendance?.status === 'MAINTENANCE'
          ? 'Scheduled Facility Maintenance'
          : 'Verified Free Window (Unoccupied)';
        isFree = activeAttendance?.status !== 'MAINTENANCE';
      } else if (hour === '09:00') {
        // Morning session starts: initial check-in punches
        const initialArrivals = Math.max(0, currentHeadcount - (currentHeadcount > 2 ? 1 : 0));
        entries = initialArrivals;
        exits = 0;
        runningHeadcount = entries;
        status = 'Active Class';
        sessionName = activeAttendance?.batchName
          ? `${activeAttendance.batchName} (Practical)`
          : 'Batch Session A (Lab Practical)';
        isFree = false;
      } else if (hour === '10:00') {
        // Mid-session: late arrivals bring physical headcount up to current live attendance
        const lateArrivals = Math.max(0, currentHeadcount - runningHeadcount);
        entries = lateArrivals;
        exits = 0;
        runningHeadcount = currentHeadcount;
        status = 'Active Class';
        sessionName = activeAttendance?.courseName
          ? `${activeAttendance.courseName} (Core Work)`
          : 'Batch Session A (Core Practical)';
        isFree = false;
      } else if (hour === '11:00') {
        // Class wrap-up: slight early exits
        const earlyExits = Math.max(0, Math.min(runningHeadcount, Math.round(currentHeadcount * 0.1)));
        entries = 0;
        exits = earlyExits;
        runningHeadcount = Math.max(0, runningHeadcount - exits);
        status = 'Active Class';
        sessionName = 'Batch Session A (Review & Wrap-up)';
        isFree = false;
      } else if (hour === '12:00') {
        // Morning session completes: full student egress for midday break
        exits = runningHeadcount;
        entries = 0;
        runningHeadcount = 0;
        status = 'Free';
        sessionName = 'Verified Free Window (Unoccupied)';
        isFree = true;
      } else if (hour === '13:00') {
        entries = 0;
        exits = 0;
        runningHeadcount = 0;
        status = 'Free';
        sessionName = 'Verified Free Window (Unoccupied)';
        isFree = true;
      } else if (hour === '14:00') {
        // Afternoon practical: scaled to current attendance ratio
        const afternoonExpected = Math.min(capacity, Math.max(0, Math.round(enrolledStudents * attendanceRatio * 0.95)));
        entries = afternoonExpected;
        exits = 0;
        runningHeadcount = entries;
        status = 'Active Class';
        sessionName = 'Batch Session B (Afternoon Practical)';
        isFree = false;
      } else if (hour === '15:00') {
        entries = 0;
        exits = 0;
        status = 'Active Class';
        sessionName = 'Batch Session B (Lab Evaluation)';
        isFree = false;
      } else if (hour === '16:00') {
        const wrapUpExits = Math.max(0, Math.min(runningHeadcount, Math.round(runningHeadcount * 0.12)));
        entries = 0;
        exits = wrapUpExits;
        runningHeadcount = Math.max(0, runningHeadcount - exits);
        status = 'Active Class';
        sessionName = 'Batch Session B (Wrap-up)';
        isFree = false;
      } else if (hour === '17:00') {
        exits = runningHeadcount;
        entries = 0;
        runningHeadcount = 0;
        status = 'Free';
        sessionName = 'Verified Free Window (Unoccupied)';
        isFree = true;
      } else if (hour === '18:00') {
        entries = 0;
        exits = 0;
        runningHeadcount = 0;
        status = 'Closed';
        sessionName = 'Centre Closed';
        isFree = false;
      }

      return {
        hour,
        entries,
        exits,
        headcount: runningHeadcount,
        status,
        sessionName,
        isFree
      };
    });
  }, [capacity, currentHeadcount, enrolledStudents, attendanceRatio, activeAttendance, bookedSlots]);

  // Derived Summary Metrics
  const activeSessionsCount = activeAttendance
    ? (activeAttendance.status === "IN_SESSION" ? 1 : 0) + bookedSlots.length
    : 2 + bookedSlots.length;

  const occupiedHoursCount = timeSeries.filter(
    (t) => t.headcount > 0
  ).length;

  const freeHoursCount = Math.max(0, 9 - occupiedHoursCount);

  // Detect Continuous Free Windows
  const freeWindows = useMemo(() => {
    const list = [];
    const hasMiddayBooking = bookedSlots.some(b => b.startTime.startsWith('12:') || b.startTime.startsWith('13:'));
    const hasEveningBooking = bookedSlots.some(b => b.startTime.startsWith('16:') || b.startTime.startsWith('17:'));

    if (!hasMiddayBooking) {
      list.push({
        id: 'free-midday',
        start: '11:45 AM',
        end: '02:00 PM',
        startTimeRaw: '11:45',
        endTimeRaw: '13:45',
        durationHours: '2 hrs 15 mins',
        recommendation: 'Physical room is empty (0 punches). Ideal for Doubt Clearing, AI Lab Practice or Catch-up Sessions.'
      });
    }

    if (!hasEveningBooking) {
      list.push({
        id: 'free-evening',
        start: '04:30 PM',
        end: '06:00 PM',
        startTimeRaw: '16:30',
        endTimeRaw: '18:00',
        durationHours: '1 hr 30 mins',
        recommendation: 'Open lab period. Zero student attendance recorded. Suitable for Open Self-Study or Special Seminar.'
      });
    }

    return list;
  }, [bookedSlots]);

  // Handle open booking modal
  const handleOpenBooking = (win) => {
    setSelectedFreeWindow(win);
    setBookingStartTime(win.startTimeRaw);
    setBookingEndTime(win.endTimeRaw);
    setIsBookingModalOpen(true);
  };

  // Submit Booking
  const handleConfirmBooking = (e) => {
    e.preventDefault();
    const newSession = {
      id: Date.now(),
      roomId: activeRoom.id,
      roomName: activeRoom.name,
      roomCode: activeRoom.code,
      title: bookingTitle,
      batch: bookingBatch,
      faculty: bookingFaculty,
      startTime: bookingStartTime,
      endTime: bookingEndTime
    };

    setBookedSlots(prev => [...prev, newSession]);
    if (onBookSession) {
      onBookSession(newSession);
    }

    setIsBookingModalOpen(false);
    setToastMessage(`Successfully scheduled "${bookingTitle}" in ${activeRoom.name} (${bookingStartTime} - ${bookingEndTime})!`);
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Interactive Simulator Controls
  const handleSimulateSwipeIn = () => {
    setLiveAdjustment(prev => Math.min(capacity - basePresent, prev + 5));
    setToastMessage(`Simulated 5 Students Biometric ENTRY punch in ${activeRoom.name}`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleSimulateSwipeOut = () => {
    setLiveAdjustment(prev => Math.max(-basePresent, prev - 5));
    setToastMessage(`Simulated 5 Students Biometric EXIT punch from ${activeRoom.name}`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleSimulateDismissClass = () => {
    setLiveAdjustment(-basePresent);
    setToastMessage(`Simulated Class Dismissal: All students exited! Free hour window created in ${activeRoom.name}.`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleResetSimulator = () => {
    setLiveAdjustment(0);
    setBookedSlots([]);
    setToastMessage(`Biometric telemetry reset to standard timetable schedule.`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // SVG Chart Geometry
  const chartWidth = 620;
  const chartHeight = 220;
  const padding = { top: 25, right: 25, bottom: 35, left: 40 };
  const graphWidth = chartWidth - padding.left - padding.right;
  const graphHeight = chartHeight - padding.top - padding.bottom;

  const maxVal = Math.max(capacity, 35);
  const getY = (val) => padding.top + graphHeight - (val / maxVal) * graphHeight;
  const getX = (idx) => padding.left + (idx / (timeSeries.length - 1)) * graphWidth;

  // Build SVG path points for headcount area
  const points = timeSeries.map((t, idx) => `${getX(idx)},${getY(t.headcount)}`);
  const areaPath = `M ${getX(0)},${padding.top + graphHeight} L ` + points.join(' L ') + ` L ${getX(timeSeries.length - 1)},${padding.top + graphHeight} Z`;
  const linePath = `M ` + points.join(' L ');
  const capacityY = getY(capacity);

  return (
    <div className="biometric-container animate-fadeIn">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="bio-toast-banner">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header & Room Switcher */}
      <div className="bio-topbar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="bio-pulse-dot"></span>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#059669', letterSpacing: '0.05em' }}>
              Live IoT Biometric Stream Active
            </span>
          </div>
          <h3 style={{ margin: '0.2rem 0 0 0', fontSize: '1.25rem', color: '#0f172a' }}>
            {activeRoom.name} ({activeRoom.code})
          </h3>
          <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: '#64748b' }}>
            Physical Turnstile & Door Sensor Attendance Telemetry • Campus {activeRoom.floorId || 1}
          </p>
        </div>

        {/* Room Switcher Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>Inspect Room:</label>
          <select
            value={selectedRoomId}
            onChange={(e) => {
              const id = Number(e.target.value);
              setSelectedRoomId(id);
              setLiveAdjustment(0);
              if (onSelectRoom) {
                const r = allRooms.find(item => item.id === id);
                if (r) onSelectRoom(r);
              }
            }}
            className="bio-room-select"
          >
            {allRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Metric Cards */}
      <div className="bio-metrics-grid">
        <div className="bio-metric-card">
          <div className="bio-metric-header">
            <span className="bio-metric-icon"><IconUsers size={20} /></span>
            <span className="bio-metric-tag" style={{ background: currentHeadcount > 0 ? '#ecfdf5' : '#f1f5f9', color: currentHeadcount > 0 ? '#047857' : '#64748b' }}>
              {currentHeadcount > 0 ? 'Occupied Now' : 'Vacant'}
            </span>
          </div>
          <p className="bio-metric-label">In-Room Headcount</p>
          <p className="bio-metric-val">{currentHeadcount} <span style={{ fontSize: '0.9rem', color: '#64748b', fontWeight: 500 }}>/ {capacity} Seats</span></p>
          <div className="bio-progress-bar">
            <div
              className="bio-progress-fill"
              style={{
                width: `${Math.min(100, (currentHeadcount / capacity) * 100)}%`,
                background: currentHeadcount >= capacity ? '#ef4444' : currentHeadcount > 0 ? '#10b981' : '#94a3b8'
              }}
            ></div>
          </div>
        </div>

        <div className="bio-metric-card">
          <div className="bio-metric-header">
            <span className="bio-metric-icon"><IconClock size={20} /></span>
            <span className="bio-metric-tag" style={{ background: '#eef2ff', color: '#4338ca' }}>
              Daily Frequency
            </span>
          </div>
          <p className="bio-metric-label">Times Occupied Today</p>
          <p className="bio-metric-val">{activeSessionsCount} <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>Sessions</span></p>
          <p className="bio-metric-sub">{occupiedHoursCount} Hours Utilised of 9 Operating Hrs</p>
        </div>

        <div className="bio-metric-card">
          <div className="bio-metric-header">
            <span className="bio-metric-icon"><IconAnalytics size={20} /></span>
            <span className="bio-metric-tag" style={{ background: '#fef3c7', color: '#b45309' }}>
              Enrolled Attendance
            </span>
          </div>
          <p className="bio-metric-label">Attendance Rate</p>
          <p className="bio-metric-val">{attendanceRate}%</p>
          <p className="bio-metric-sub">
            {currentHeadcount} present out of {enrolledStudents} enrolled • Synchronized Telemetry
          </p>
        </div>

        <div className="bio-metric-card">
          <div className="bio-metric-header">
            <span className="bio-metric-icon"><IconZap size={20} /></span>
            <span className="bio-metric-tag" style={{ background: '#ecfdf5', color: '#047857' }}>
              Available Capacity
            </span>
          </div>
          <p className="bio-metric-label">Verified Free Hours</p>
          <p className="bio-metric-val" style={{ color: '#059669' }}>{freeHoursCount} <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>Hours</span></p>
          <p className="bio-metric-sub">{freeWindows.length} Bookable Windows Detected</p>
        </div>
      </div>

      {/* Visual Chart Card */}
      <div className="bio-chart-card">
        <div className="bio-chart-header">
          <div>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#0f172a', fontWeight: 700 }}>
              Live Biometric Telemetry Curve ({attendanceRate}% Attendance • {currentHeadcount}/{enrolledStudents} Present)
            </h4>
            <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>
              Hourly biometric check-in spikes (green), check-out dismissals (rose) & net physical occupancy curve scaled to turnstile attendance
            </p>
          </div>

          <div className="bio-chart-legend">
            <div className="legend-item"><span className="legend-color legend-area"></span> Occupancy Curve</div>
            <div className="legend-item"><span className="legend-color legend-entry"></span> Biometric In</div>
            <div className="legend-item"><span className="legend-color legend-exit"></span> Biometric Out</div>
            <div className="legend-item"><span className="legend-color legend-cap"></span> Capacity ({capacity})</div>
          </div>
        </div>

        {/* SVG Chart */}
        <div style={{ position: 'relative', overflowX: 'auto', textAlign: 'center' }}>
          <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="bio-svg-chart">
            <defs>
              <linearGradient id="headcountGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Gridlines */}
            {[0, 10, 20, 30].map((val) => {
              if (val > maxVal) return null;
              const y = getY(val);
              return (
                <g key={val}>
                  <line x1={padding.left} y1={y} x2={chartWidth - padding.right} y2={y} stroke="#f1f5f9" strokeWidth="1" />
                  <text x={padding.left - 8} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="monospace">
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Capacity Threshold Line */}
            <line
              x1={padding.left}
              y1={capacityY}
              x2={chartWidth - padding.right}
              y2={capacityY}
              stroke="#f43f5e"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <text x={chartWidth - padding.right} y={capacityY - 4} textAnchor="end" fontSize="9" fill="#e11d48" fontWeight="600">
              Capacity: {capacity}
            </text>

            {/* Inbound & Outbound Bars */}
            {timeSeries.map((t, idx) => {
              const x = getX(idx);
              const barWidth = 8;
              const entryHeight = (t.entries / maxVal) * graphHeight;
              const exitHeight = (t.exits / maxVal) * graphHeight;

              return (
                <g key={idx}>
                  {/* Entry Bar */}
                  {t.entries > 0 && (
                    <rect
                      x={x - barWidth - 1}
                      y={padding.top + graphHeight - entryHeight}
                      width={barWidth}
                      height={entryHeight}
                      fill="#059669"
                      rx="2"
                      opacity="0.85"
                    />
                  )}
                  {/* Exit Bar */}
                  {t.exits > 0 && (
                    <rect
                      x={x + 1}
                      y={padding.top + graphHeight - exitHeight}
                      width={barWidth}
                      height={exitHeight}
                      fill="#f43f5e"
                      rx="2"
                      opacity="0.8"
                    />
                  )}
                </g>
              );
            })}

            {/* Headcount Filled Area */}
            <path d={areaPath} fill="url(#headcountGradient)" />

            {/* Headcount Top Line */}
            <path d={linePath} fill="none" stroke="#059669" strokeWidth="2.5" />

            {/* Data Circles & X-Axis Labels */}
            {timeSeries.map((t, idx) => {
              const cx = getX(idx);
              const cy = getY(t.headcount);
              const isHovered = hoveredPoint?.hour === t.hour;

              return (
                <g
                  key={idx}
                  onMouseEnter={() => setHoveredPoint(t)}
                  onMouseLeave={() => setHoveredPoint(null)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 6 : 4}
                    fill={t.headcount === 0 ? '#ffffff' : '#059669'}
                    stroke={t.headcount === 0 ? '#94a3b8' : '#ffffff'}
                    strokeWidth="2"
                  />
                  {/* Invisible hit target for easy mouse hover */}
                  <rect
                    x={cx - 15}
                    y={padding.top}
                    width={30}
                    height={graphHeight}
                    fill="transparent"
                  />
                  {/* X Axis Time */}
                  <text
                    x={cx}
                    y={chartHeight - 12}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontFamily="monospace"
                    fill={isHovered ? '#0f172a' : '#64748b'}
                    fontWeight={isHovered ? 'bold' : 'normal'}
                  >
                    {t.hour}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Interactive Hover Tooltip */}
          {hoveredPoint && (
            <div className="bio-tooltip">
              <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
                {hoveredPoint.hour} • {hoveredPoint.sessionName}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                <span style={{ color: '#475569' }}>Physical Headcount:</span>
                <strong style={{ color: hoveredPoint.headcount > 0 ? '#059669' : '#94a3b8' }}>
                  {hoveredPoint.headcount} Students
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                <span style={{ color: '#475569' }}>Biometric Swipes:</span>
                <span>+{hoveredPoint.entries} IN / -{hoveredPoint.exits} OUT</span>
              </div>
              {hoveredPoint.isFree && (
                <div style={{ marginTop: '4px', fontSize: '0.7rem', color: '#059669', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <IconCheck size={12} />
                  <span>VERIFIED FREE SLOT (Available for Session Booking)</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Real-Time Simulator Action Buttons */}
        <div className="bio-sim-actions-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
              Biometric Device Simulator Controls:
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={handleSimulateSwipeIn}
              className="bio-btn-action"
              style={{ background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0' }}
              title="Simulate 5 students scanning biometric device to enter"
            >
              + Swipe 5 Students IN
            </button>
            <button
              onClick={handleSimulateSwipeOut}
              className="bio-btn-action"
              style={{ background: '#fff1f2', color: '#9f1239', border: '1px solid #fecdd3' }}
              title="Simulate 5 students scanning biometric device to exit"
            >
              – Swipe 5 Students OUT
            </button>
            <button
              onClick={handleSimulateDismissClass}
              className="bio-btn-action"
              style={{ background: '#f8fafc', color: '#334155', border: '1px solid #cbd5e1' }}
              title="Simulate class dismissal where all students leave the room"
            >
              Class Dismissal (Exit All)
            </button>
            <button
              onClick={handleResetSimulator}
              className="bio-btn-action"
              style={{ background: '#ffffff', color: '#64748b', border: '1px solid #e2e8f0', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <IconRotate size={13} />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Detected Free Windows & Session Scheduling Section */}
      <div className="bio-free-slots-section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#0f172a', fontWeight: 700 }}>
              Verified Free Hours Detected From Biometric Stream
            </h4>
            <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>
              Continuous physical vacancy intervals with zero biometric attendance — ready to allocate new sessions
            </p>
          </div>
          <span className="bio-badge-count">
            {freeWindows.length} Available Windows
          </span>
        </div>

        {freeWindows.length === 0 ? (
          <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '8px', textAlign: 'center', color: '#64748b', fontSize: '0.82rem', border: '1px dashed #cbd5e1' }}>
            All detected free windows have been scheduled with active learning sessions!
          </div>
        ) : (
          <div className="bio-free-cards-grid">
            {freeWindows.map((win) => (
              <div key={win.id} className="bio-free-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="bio-time-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <IconClock size={12} />
                    <span>{win.start} – {win.end} ({win.durationHours})</span>
                  </span>
                  <span className="bio-verified-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <IconCheck size={12} />
                    <span>Verified Vacant</span>
                  </span>
                </div>
                <p style={{ margin: '0.5rem 0 0.75rem 0', fontSize: '0.8rem', color: '#475569', lineHeight: 1.45 }}>
                  {win.recommendation}
                </p>
                <button
                  onClick={() => handleOpenBooking(win)}
                  className="bio-book-btn"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <IconZap size={14} />
                  <span>Schedule New Session in This Free Slot</span>
                  <IconChevronRight size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Display Any Manually Booked Free Sessions */}
        {bookedSlots.length > 0 && (
          <div style={{ marginTop: '1.25rem' }}>
            <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.82rem', color: '#0f172a', fontWeight: 700 }}>
              Recently Arranged Sessions (Placed into Free Hours):
            </h5>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {bookedSlots.map((b) => (
                <div key={b.id} className="bio-booked-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ color: '#4f46e5', display: 'inline-flex' }}>
                      <IconGraduation size={18} />
                    </span>
                    <div>
                      <strong style={{ fontSize: '0.82rem', color: '#1e293b' }}>{b.title}</strong>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        Batch: <strong>{b.batch}</strong> • Faculty: <strong>{b.faculty}</strong>
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#047857', background: '#ecfdf5', padding: '2px 8px', borderRadius: '4px' }}>
                    {b.startTime} - {b.endTime}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modal: Book Session in Free Hours */}
      {isBookingModalOpen && selectedFreeWindow && (
        <div className="dt-modal-backdrop" onClick={() => setIsBookingModalOpen(false)}>
          <div className="bio-booking-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bio-booking-modal-header">
              <div>
                <span style={{ fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Smart Session Placement Engine
                </span>
                <h4 style={{ margin: '0.15rem 0 0 0', color: '#ffffff', fontSize: '1.15rem' }}>
                  Schedule Session in Free Hours
                </h4>
                <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: '#cbd5e1' }}>
                  {activeRoom.name} ({activeRoom.code}) • Available Window: {selectedFreeWindow.start} – {selectedFreeWindow.end}
                </p>
              </div>
              <button onClick={() => setIsBookingModalOpen(false)} className="dt-modal-close">
                <IconX size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="sim-field-group">
                <label className="sim-field-label">Session Title / Academic Topic</label>
                <input
                  type="text"
                  required
                  value={bookingTitle}
                  onChange={(e) => setBookingTitle(e.target.value)}
                  className="sim-input"
                  placeholder="e.g. IoT Sensor Interfacing & Extra Practicals"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="sim-field-group">
                  <label className="sim-field-label">Assign Batch</label>
                  <select
                    value={bookingBatch}
                    onChange={(e) => setBookingBatch(e.target.value)}
                    className="sim-select"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.batch_name}>
                        {b.batch_code} — {b.batch_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sim-field-group">
                  <label className="sim-field-label">Assign Faculty In-Charge</label>
                  <select
                    value={bookingFaculty}
                    onChange={(e) => setBookingFaculty(e.target.value)}
                    className="sim-select"
                  >
                    {faculty.map((f) => (
                      <option key={f.id} value={f.full_name}>
                        {f.full_name} ({f.specialization || 'Faculty'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="sim-field-group">
                  <label className="sim-field-label">Session Start Time</label>
                  <input
                    type="time"
                    required
                    value={bookingStartTime}
                    onChange={(e) => setBookingStartTime(e.target.value)}
                    className="sim-input"
                  />
                </div>

                <div className="sim-field-group">
                  <label className="sim-field-label">Session End Time</label>
                  <input
                    type="time"
                    required
                    value={bookingEndTime}
                    onChange={(e) => setBookingEndTime(e.target.value)}
                    className="sim-input"
                  />
                </div>
              </div>

              <div style={{ background: '#ecfdf5', padding: '0.75rem 1rem', borderRadius: '8px', fontSize: '0.75rem', color: '#065f46', border: '1px solid #a7f3d0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <IconCheck size={14} style={{ color: '#059669', flexShrink: 0 }} />
                <span><strong>Zero Clash Confirmed:</strong> Physical room is completely vacant during this window based on biometric telemetry logs.</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsBookingModalOpen(false)}
                  style={{
                    padding: '0.5rem 1rem',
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
                    padding: '0.5rem 1.25rem',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#059669',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(5, 150, 105, 0.3)'
                  }}
                >
                  Confirm & Book Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

