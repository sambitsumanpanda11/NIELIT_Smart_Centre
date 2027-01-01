import React, { useCallback, useEffect, useMemo, useState } from 'react';

const WEEKDAY_OPTIONS = [
  { value: 0, label: 'Mon' },
  { value: 1, label: 'Tue' },
  { value: 2, label: 'Wed' },
  { value: 3, label: 'Thu' },
  { value: 4, label: 'Fri' },
  { value: 5, label: 'Sat' },
  { value: 6, label: 'Sun' },
];

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `apply-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function BatchExpansionApplyPanel({
  apiFetch,
  batches = [],
  courses = [],
  facultyList = [],
  defaultStartDate = '',
  defaultEndDate = '',
  defaultHolidays = '',
  onScheduleChanged,
}) {
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [selectedFacultyId, setSelectedFacultyId] = useState('');
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [dailyStartTime, setDailyStartTime] = useState('09:00');
  const [dailyEndTime, setDailyEndTime] = useState('17:00');
  const [sessionsPerWeek, setSessionsPerWeek] = useState(3);
  const [hoursPerSession, setHoursPerSession] = useState(2);
  const [workingDays, setWorkingDays] = useState([0, 1, 2, 3, 4]);
  const [holidays, setHolidays] = useState(defaultHolidays);
  const [requiredRoomType, setRequiredRoomType] = useState('');

  const [previewData, setPreviewData] = useState(null);
  const [selectedKeys, setSelectedKeys] = useState({});
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [history, setHistory] = useState([]);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [undoingId, setUndoingId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { type: 'error'|'success'|'info', text: string }

  const selectedBatch = useMemo(
    () => batches.find((b) => String(b.id) === String(selectedBatchId)) || null,
    [batches, selectedBatchId]
  );

  const linkedCourse = useMemo(
    () => (selectedBatch ? courses.find((c) => Number(c.id) === Number(selectedBatch.course_id)) || null : null),
    [courses, selectedBatch]
  );

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch('/analytics/what-if/batch-expansion/history');
      if (res.ok) {
        const data = await res.json();
        setHistory(Array.isArray(data) ? data : []);
      }
    } catch {
      // Leave previous history visible on transient errors
    }
  }, [apiFetch]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Auto-populate batch date bounds and course required_lab_type when batch changes
  const handleBatchChange = (val) => {
    setSelectedBatchId(val);
    setPreviewData(null);
    setConfirmOpen(false);
    setFeedback(null);
    const b = batches.find((x) => String(x.id) === String(val));
    if (b) {
      if (b.start_date) setStartDate(String(b.start_date).slice(0, 10));
      if (b.end_date) setEndDate(String(b.end_date).slice(0, 10));
      const c = courses.find((x) => Number(x.id) === Number(b.course_id));
      setRequiredRoomType(c?.required_lab_type || '');
    }
  };

  const toggleWorkingDay = (dayVal) => {
    setPreviewData(null);
    setConfirmOpen(false);
    setWorkingDays((prev) =>
      prev.includes(dayVal) ? prev.filter((d) => d !== dayVal) : [...prev, dayVal].sort((a, b) => a - b)
    );
  };

  const rowKey = (row, idx) => `${row.schedule_date}|${row.start_time}|${row.end_time}|${row.room_id}|${idx}`;

  const selectedRows = useMemo(() => {
    if (!previewData?.proposed_classes) return [];
    return previewData.proposed_classes.filter((row, idx) => selectedKeys[rowKey(row, idx)] !== false);
  }, [previewData, selectedKeys]);

  const handlePreview = async () => {
    setFeedback(null);
    setConfirmOpen(false);
    setPreviewData(null);
    if (!selectedBatchId || !selectedFacultyId) {
      setFeedback({ type: 'error', text: 'Select an existing batch and an assigned faculty member first.' });
      return;
    }
    if (!startDate || !endDate) {
      setFeedback({ type: 'error', text: 'Select both start date and end date.' });
      return;
    }
    if (workingDays.length === 0) {
      setFeedback({ type: 'error', text: 'Select at least one working day.' });
      return;
    }

    setIsLoadingPreview(true);
    try {
      const res = await apiFetch('/analytics/what-if/batch-expansion/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batch_id: Number(selectedBatchId),
          faculty_id: Number(selectedFacultyId),
          start_date: startDate,
          end_date: endDate,
          sessions_per_week: Number(sessionsPerWeek),
          hours_per_session: Number(hoursPerSession),
          daily_start_time: dailyStartTime,
          daily_end_time: dailyEndTime,
          working_days: workingDays.join(','),
          holidays: holidays,
          required_room_type: requiredRoomType || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Preview failed (${res.status})`);
      }
      const initialSel = {};
      (data.proposed_classes || []).forEach((r, i) => {
        initialSel[rowKey(r, i)] = true;
      });
      setPreviewData(data);
      setSelectedKeys(initialSel);
      setIdempotencyKey(createIdempotencyKey());
      if ((data.proposed_classes || []).length === 0) {
        setFeedback({ type: 'info', text: 'No clash-free classes could be proposed in this window.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not generate preview.' });
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleConfirmApply = async () => {
    if (!previewData || selectedRows.length === 0) return;
    setIsApplying(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/analytics/what-if/batch-expansion/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: idempotencyKey || createIdempotencyKey(),
          batch_id: Number(selectedBatchId),
          faculty_id: Number(selectedFacultyId),
          start_date: startDate,
          end_date: endDate,
          sessions_per_week: Number(sessionsPerWeek),
          hours_per_session: Number(hoursPerSession),
          daily_start_time: dailyStartTime,
          daily_end_time: dailyEndTime,
          working_days: workingDays.join(','),
          holidays: holidays,
          required_room_type: requiredRoomType || null,
          items: selectedRows.map((r) => ({
            schedule_date: r.schedule_date,
            start_time: r.start_time,
            end_time: r.end_time,
            room_id: r.room_id,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Apply failed (${res.status})`);
      }
      setConfirmOpen(false);
      setPreviewData(null);
      setIdempotencyKey('');
      setFeedback({ type: 'success', text: data.message || `Saved ${data.created_schedule_count} classes.` });
      await loadHistory();
      if (typeof onScheduleChanged === 'function') {
        onScheduleChanged();
      }
    } catch (err) {
      setConfirmOpen(false);
      setFeedback({ type: 'error', text: err.message || 'Apply failed — no classes were saved.' });
    } finally {
      setIsApplying(false);
    }
  };

  const handleUndo = async (applyBatchId) => {
    if (!window.confirm(`Cancel all future (non-completed) classes created by apply action #${applyBatchId}? Past and completed classes will stay unchanged.`)) {
      return;
    }
    setUndoingId(applyBatchId);
    setFeedback(null);
    try {
      const res = await apiFetch(`/analytics/what-if/batch-expansion/${applyBatchId}/undo`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Undo failed (${res.status})`);
      }
      setFeedback({ type: 'success', text: data.message });
      await loadHistory();
      if (typeof onScheduleChanged === 'function') {
        onScheduleChanged();
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Undo failed.' });
    } finally {
      setUndoingId(null);
    }
  };

  return (
    <div
      style={{
        marginTop: '1.25rem',
        padding: '1.1rem',
        background: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '0.75rem' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#0f172a' }}>
            Apply Batch Expansion to Timetable (Admin Only)
          </h4>
          <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#475569' }}>
            Select an existing batch and assigned faculty. Preview clash-free slots, deselect unwanted rows, then confirm to save all in one transaction.
          </p>
        </div>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            background: '#fffbeb',
            color: '#92400e',
            border: '1px solid #fcd34d',
            padding: '4px 8px',
            borderRadius: '6px',
          }}
        >
          Not checked: equipment and software
        </span>
      </div>

      {/* Form Controls */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem', marginBottom: '0.85rem' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            Existing Batch
          </label>
          <select
            value={selectedBatchId}
            onChange={(e) => handleBatchChange(e.target.value)}
            style={{ width: '100%', padding: '0.45rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          >
            <option value="">-- Select batch --</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.batch_code} — {b.batch_name || 'Batch'} ({b.student_count} students)
              </option>
            ))}
          </select>
          {selectedBatch && (
            <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '3px' }}>
              Course: <strong>{linkedCourse ? `${linkedCourse.course_code} (${linkedCourse.required_lab_type || 'Unspecified'})` : `#${selectedBatch.course_id}`}</strong>
              {selectedBatch.start_date && selectedBatch.end_date && (
                <span> · Window: {String(selectedBatch.start_date).slice(0, 10)} to {String(selectedBatch.end_date).slice(0, 10)}</span>
              )}
            </div>
          )}
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            Assigned Faculty
          </label>
          <select
            value={selectedFacultyId}
            onChange={(e) => {
              setSelectedFacultyId(e.target.value);
              setPreviewData(null);
              setConfirmOpen(false);
            }}
            style={{ width: '100%', padding: '0.45rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          >
            <option value="">-- Select faculty --</option>
            {facultyList.map((f) => (
              <option key={f.id} value={f.id}>
                {f.full_name} ({f.employee_code}) — {f.availability_status || 'Available'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            Start Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setPreviewData(null); setConfirmOpen(false); }}
            style={{ width: '100%', padding: '0.42rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            End Date
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setPreviewData(null); setConfirmOpen(false); }}
            style={{ width: '100%', padding: '0.42rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            Daily Window
          </label>
          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
            <input
              type="time"
              value={dailyStartTime}
              onChange={(e) => { setDailyStartTime(e.target.value); setPreviewData(null); setConfirmOpen(false); }}
              style={{ flex: 1, padding: '0.38rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
            />
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>–</span>
            <input
              type="time"
              value={dailyEndTime}
              onChange={(e) => { setDailyEndTime(e.target.value); setPreviewData(null); setConfirmOpen(false); }}
              style={{ flex: 1, padding: '0.38rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            Sessions / Week
          </label>
          <input
            type="number"
            min="1"
            max="14"
            value={sessionsPerWeek}
            onChange={(e) => { setSessionsPerWeek(e.target.value); setPreviewData(null); setConfirmOpen(false); }}
            style={{ width: '100%', padding: '0.42rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            Hours / Session
          </label>
          <input
            type="number"
            min="0.5"
            max="12"
            step="0.5"
            value={hoursPerSession}
            onChange={(e) => { setHoursPerSession(e.target.value); setPreviewData(null); setConfirmOpen(false); }}
            style={{ width: '100%', padding: '0.42rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
            Holidays (YYYY-MM-DD, comma-separated)
          </label>
          <input
            type="text"
            value={holidays}
            placeholder="e.g. 2026-12-25"
            onChange={(e) => { setHolidays(e.target.value); setPreviewData(null); setConfirmOpen(false); }}
            style={{ width: '100%', padding: '0.42rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          />
        </div>
      </div>

      {/* Working Days Checkboxes */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '0.85rem' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155' }}>Working days:</span>
        {WEEKDAY_OPTIONS.map((opt) => (
          <label key={opt.value} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', cursor: 'pointer', color: '#1e293b' }}>
            <input
              type="checkbox"
              checked={workingDays.includes(opt.value)}
              onChange={() => toggleWorkingDay(opt.value)}
            />
            {opt.label}
          </label>
        ))}

        <button
          type="button"
          onClick={handlePreview}
          disabled={isLoadingPreview}
          style={{
            marginLeft: 'auto',
            padding: '0.48rem 1rem',
            borderRadius: '6px',
            border: 'none',
            background: '#2563eb',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: isLoadingPreview ? 'wait' : 'pointer',
          }}
        >
          {isLoadingPreview ? 'Checking clashes...' : 'Preview changes'}
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          style={{
            marginBottom: '0.75rem',
            padding: '0.55rem 0.8rem',
            borderRadius: '6px',
            fontSize: '0.8rem',
            background: feedback.type === 'error' ? '#fef2f2' : feedback.type === 'success' ? '#ecfdf5' : '#eff6ff',
            color: feedback.type === 'error' ? '#991b1b' : feedback.type === 'success' ? '#065f46' : '#1e40af',
            border: `1px solid ${feedback.type === 'error' ? '#fecaca' : feedback.type === 'success' ? '#a7f3d0' : '#bfdbfe'}`,
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Preview Table */}
      {previewData && (
        <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden', marginBottom: '0.85rem' }}>
          <div style={{ padding: '0.55rem 0.8rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: '0.78rem', color: '#334155', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
            <span>
              <strong>Room type mapping:</strong> {previewData.room_type_mapping?.mapping_explanation}
            </span>
            <span>
              Selected: <strong>{selectedRows.length}</strong> / {previewData.proposed_classes.length}
              {previewData.shortfall_count > 0 ? ` (Shortfall: ${previewData.shortfall_count})` : ''}
            </span>
          </div>

          <div style={{ maxHeight: '260px', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#334155' }}>
                  <th style={{ padding: '0.45rem 0.6rem' }}>Use</th>
                  <th style={{ padding: '0.45rem 0.6rem' }}>Date</th>
                  <th style={{ padding: '0.45rem 0.6rem' }}>Time</th>
                  <th style={{ padding: '0.45rem 0.6rem' }}>Room</th>
                  <th style={{ padding: '0.45rem 0.6rem' }}>Batch</th>
                  <th style={{ padding: '0.45rem 0.6rem' }}>Course</th>
                  <th style={{ padding: '0.45rem 0.6rem' }}>Faculty</th>
                </tr>
              </thead>
              <tbody>
                {previewData.proposed_classes.map((row, idx) => {
                  const k = rowKey(row, idx);
                  const checked = selectedKeys[k] !== false;
                  return (
                    <tr key={k} style={{ borderTop: '1px solid #e2e8f0', background: checked ? '#ffffff' : '#f8fafc', opacity: checked ? 1 : 0.6 }}>
                      <td style={{ padding: '0.4rem 0.6rem' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setConfirmOpen(false);
                            setSelectedKeys((prev) => ({ ...prev, [k]: e.target.checked }));
                          }}
                        />
                      </td>
                      <td style={{ padding: '0.4rem 0.6rem', fontFamily: 'monospace' }}>{row.schedule_date}</td>
                      <td style={{ padding: '0.4rem 0.6rem', fontFamily: 'monospace' }}>{row.start_time}–{row.end_time}</td>
                      <td style={{ padding: '0.4rem 0.6rem' }}>{row.room_number} ({row.room_type})</td>
                      <td style={{ padding: '0.4rem 0.6rem' }}>{row.batch_code}</td>
                      <td style={{ padding: '0.4rem 0.6rem' }}>{row.course_name}</td>
                      <td style={{ padding: '0.4rem 0.6rem' }}>{row.faculty_name}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Confirmation Bar */}
          <div style={{ padding: '0.65rem 0.8rem', background: '#fffbeb', borderTop: '1px solid #fcd34d', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '0.76rem', color: '#92400e' }}>
              <strong>Not checked:</strong> equipment and software. Backend will recheck all clashes, capacity, room type, working days, holidays, and past dates before saving.
            </span>

            {!confirmOpen ? (
              <button
                type="button"
                disabled={selectedRows.length === 0}
                onClick={() => setConfirmOpen(true)}
                style={{
                  padding: '0.45rem 0.95rem',
                  borderRadius: '6px',
                  border: 'none',
                  background: selectedRows.length === 0 ? '#94a3b8' : '#059669',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: selectedRows.length === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                Apply selected ({selectedRows.length})
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#065f46' }}>
                  Confirm saving {selectedRows.length} class(es)?
                </span>
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={handleConfirmApply}
                  style={{
                    padding: '0.42rem 0.85rem',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#047857',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: isApplying ? 'wait' : 'pointer',
                  }}
                >
                  {isApplying ? 'Saving...' : 'Confirm & Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  style={{
                    padding: '0.42rem 0.7rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Applied Actions History */}
      {history.length > 0 && (
        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
          <h5 style={{ margin: '0 0 0.45rem', fontSize: '0.82rem', color: '#0f172a' }}>
            Applied Batch Expansion History
          </h5>
          <div style={{ maxHeight: '180px', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '0.35rem 0.5rem' }}>#</th>
                  <th style={{ padding: '0.35rem 0.5rem' }}>Batch / Course</th>
                  <th style={{ padding: '0.35rem 0.5rem' }}>Faculty</th>
                  <th style={{ padding: '0.35rem 0.5rem' }}>Classes</th>
                  <th style={{ padding: '0.35rem 0.5rem' }}>Applied By</th>
                  <th style={{ padding: '0.35rem 0.5rem' }}>Status</th>
                  <th style={{ padding: '0.35rem 0.5rem' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} style={{ borderTop: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '0.35rem 0.5rem' }}>#{h.id}</td>
                    <td style={{ padding: '0.35rem 0.5rem' }}>{h.batch_code} / {h.course_code}</td>
                    <td style={{ padding: '0.35rem 0.5rem' }}>{h.faculty_name}</td>
                    <td style={{ padding: '0.35rem 0.5rem' }}>{h.created_schedule_count}</td>
                    <td style={{ padding: '0.35rem 0.5rem' }}>
                      {h.applied_by_name}
                      {h.applied_at && <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{new Date(h.applied_at).toLocaleString()}</div>}
                    </td>
                    <td style={{ padding: '0.35rem 0.5rem' }}>
                      <span style={{
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontWeight: 700,
                        background: h.status === 'Applied' ? '#dcfce7' : '#f1f5f9',
                        color: h.status === 'Applied' ? '#166534' : '#475569',
                      }}>
                        {h.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.35rem 0.5rem' }}>
                      {h.status === 'Applied' ? (
                        <button
                          type="button"
                          disabled={undoingId === h.id}
                          onClick={() => handleUndo(h.id)}
                          style={{
                            padding: '2px 8px',
                            borderRadius: '4px',
                            border: '1px solid #fca5a5',
                            background: '#fef2f2',
                            color: '#991b1b',
                            fontWeight: 600,
                            fontSize: '0.72rem',
                            cursor: undoingId === h.id ? 'wait' : 'pointer',
                          }}
                        >
                          {undoingId === h.id ? 'Undoing...' : 'Undo'}
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                          Undone by {h.undone_by_name || 'Admin'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
