import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconBell,
  IconCheck,
  IconInfo,
  IconMail,
  IconRotate,
  IconSend,
  IconX
} from './Icons';

function formatErrorDetail(detail, fallback) {
  if (!detail) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const msgs = detail.map((item) => item?.msg || JSON.stringify(item)).filter(Boolean);
    return msgs.length ? msgs.join('; ') : fallback;
  }
  if (typeof detail === 'object') {
    return detail.msg || detail.message || JSON.stringify(detail);
  }
  return fallback;
}

function formatDispatchTimestamp(ts) {
  if (!ts) return '';
  const raw = String(ts).trim();
  const hasOffset = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw);
  const parsed = new Date(hasOffset ? raw : `${raw}Z`);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleString();
}

export default function NotificationBell({
  user,
  onNavigateTab,
  sharedAlertsData = null,
  onRefreshSharedAlerts = null,
}) {
  const isShared = sharedAlertsData !== null;
  const isAdmin = (user?.role || '').toLowerCase() === 'administrator';
  const [isOpen, setIsOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState('inbox'); // 'inbox' | 'smtp'
  const [severityFilter, setSeverityFilter] = useState('all'); // 'all' | 'High' | 'Medium' | 'Low'

  const [localAlertsData, setLocalAlertsData] = useState({
    unread_count: 0,
    total_alerts: 0,
    smtp_configured: false,
    alerts: []
  });
  const alertsData = isShared ? sharedAlertsData : localAlertsData;
  const [settingsData, setSettingsData] = useState(null);
  const [dispatches, setDispatches] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [actionBanner, setActionBanner] = useState({ type: '', text: '' });

  // Editable preferences state for Admin
  const [prefForm, setPrefForm] = useState({
    recipient_email: '',
    email_alerts_enabled: true,
    min_severity: 'Medium',
    notify_equipment_maintenance: true,
    notify_pending_users: true,
    notify_schedule_conflicts: true
  });
  const [isSavingPref, setIsSavingPref] = useState(false);
  const [isDispatching, setIsDispatching] = useState(false);

  const containerRef = useRef(null);

  const fetchAlerts = useCallback(async () => {
    if (typeof onRefreshSharedAlerts === 'function') {
      await onRefreshSharedAlerts();
      return;
    }
    try {
      const response = await apiFetch('/alerts/');
      if (response.ok) {
        const json = await response.json();
        setLocalAlertsData({
          unread_count: Number(json?.unread_count || 0),
          total_alerts: Number(json?.total_alerts || 0),
          smtp_configured: Boolean(json?.smtp_configured),
          alerts: Array.isArray(json?.alerts) ? json.alerts : []
        });
      }
    } catch {
      // Offline / network guard
    }
  }, [onRefreshSharedAlerts]);

  const fetchAdminSettings = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const response = await apiFetch('/alerts/settings');
      if (response.ok) {
        const json = await response.json();
        setSettingsData(json);
        if (json?.preferences) {
          setPrefForm({
            recipient_email: json.preferences.recipient_email || '',
            email_alerts_enabled: Boolean(json.preferences.email_alerts_enabled),
            min_severity: json.preferences.min_severity || 'Medium',
            notify_equipment_maintenance: Boolean(json.preferences.notify_equipment_maintenance),
            notify_pending_users: Boolean(json.preferences.notify_pending_users),
            notify_schedule_conflicts: Boolean(json.preferences.notify_schedule_conflicts)
          });
        }
        setDispatches(Array.isArray(json?.recent_dispatches) ? json.recent_dispatches : []);
      }
    } catch {
      // Ignore if unreachable
    }
  }, [isAdmin]);

  // Initial load & periodic background refresh (skipped when parent shares one 60s request)
  useEffect(() => {
    if (!user || isShared) return undefined;
    let active = true;
    const load = async () => {
      if (!active) return;
      await fetchAlerts();
    };
    load();
    const timer = setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, isShared, fetchAlerts]);

  // Close popover on click-outside or Escape key
  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const handleToggleOpen = async () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      setIsLoading(true);
      await fetchAlerts();
      if (isAdmin) {
        await fetchAdminSettings();
      }
      setIsLoading(false);
    }
  };

  const handleMarkRead = async (alertId) => {
    try {
      const response = await apiFetch(`/alerts/${encodeURIComponent(alertId)}/read`, {
        method: 'POST'
      });
      if (response.ok) {
        await fetchAlerts();
      }
    } catch {
      // Ignore
    }
  };

  const handleDismiss = async (alertId) => {
    try {
      const response = await apiFetch(`/alerts/${encodeURIComponent(alertId)}/dismiss`, {
        method: 'POST'
      });
      if (response.ok) {
        await fetchAlerts();
      }
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const response = await apiFetch('/alerts/read-all', { method: 'POST' });
      if (response.ok) {
        await fetchAlerts();
        setActionBanner({ type: 'success', text: 'All active alerts marked as read.' });
      }
    } catch {
      // Ignore
    }
  };

  const handleAlertNavigate = async (alert) => {
    if (!alert.is_read) {
      await handleMarkRead(alert.alert_id);
    }
    if (onNavigateTab && alert.route_target) {
      onNavigateTab(alert.route_target);
      setIsOpen(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setIsSavingPref(true);
    setActionBanner({ type: '', text: '' });
    try {
      const response = await apiFetch('/alerts/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prefForm)
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        setActionBanner({
          type: 'error',
          text: formatErrorDetail(json?.detail, 'Could not save notification preferences.')
        });
      } else {
        setActionBanner({ type: 'success', text: 'Notification preferences saved.' });
        await fetchAdminSettings();
      }
    } catch {
      setActionBanner({ type: 'error', text: 'Network error saving preferences.' });
    } finally {
      setIsSavingPref(false);
    }
  };

  const handleDispatchDigest = async (singleAlertId = null, dryRun = false) => {
    if (!dryRun) {
      const confirmed = window.confirm(
        'This will send a real email using the configured SMTP account. Continue?'
      );
      if (!confirmed) return;
    }

    setIsDispatching(true);
    setActionBanner({ type: '', text: '' });
    try {
      const response = await apiFetch('/alerts/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert_id: singleAlertId,
          recipient_email: prefForm.recipient_email,
          dry_run: dryRun
        })
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        setActionBanner({
          type: 'error',
          text: formatErrorDetail(json?.detail, 'Alert dispatch failed.')
        });
      } else if (dryRun && json?.dispatch) {
        setActionBanner({
          type: 'success',
          text: `Preview generated - no email was sent. ${json.dispatch.detail || ''}`
        });
        await fetchAdminSettings();
      } else if (json?.status === 'duplicate_skipped') {
        setActionBanner({
          type: 'success',
          text: 'Duplicate skipped: An identical email was already sent. No additional email was sent.'
        });
        await fetchAdminSettings();
      } else if (json?.dispatch) {
        const d = json.dispatch;
        setActionBanner({
          type: d.status === 'Failed' ? 'error' : 'success',
          text: `${d.status}: ${d.detail}`
        });
        await fetchAdminSettings();
      } else {
        setActionBanner({ type: 'success', text: 'Email alert dispatch completed.' });
        await fetchAdminSettings();
      }
    } catch {
      setActionBanner({ type: 'error', text: 'Network error while dispatching alert email.' });
    } finally {
      setIsDispatching(false);
    }
  };

  const filteredAlerts = useMemo(() => {
    if (severityFilter === 'all') return alertsData.alerts;
    return alertsData.alerts.filter((a) => a.severity === severityFilter);
  }, [alertsData.alerts, severityFilter]);

  if (!user) return null;

  return (
    <div className="notif-bell-wrap" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggleOpen}
        className={`notif-bell-btn ${isOpen ? 'active' : ''}`}
        aria-label="Open Notification Center"
        aria-expanded={isOpen}
        title={
          alertsData.unread_count > 0
            ? `${alertsData.unread_count} unread alerts`
            : 'Notification Center'
        }
      >
        <IconBell size={18} />
        {alertsData.unread_count > 0 && (
          <span className="notif-unread-badge">
            {alertsData.unread_count > 99 ? '99+' : alertsData.unread_count}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notif-popover" role="dialog" aria-label="NIELIT Notification Center">
          <div className="notif-popover-header">
            <div>
              <div className="notif-popover-title">Notification Center</div>
              <div className="notif-popover-sub">
                {alertsData.unread_count} unread of {alertsData.total_alerts} active alert(s)
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => {
                  fetchAlerts();
                  if (isAdmin) fetchAdminSettings();
                }}
                className="notif-icon-btn"
                title="Refresh alerts"
              >
                <IconRotate size={14} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="notif-icon-btn"
                title="Close"
              >
                <IconX size={14} />
              </button>
            </div>
          </div>

          {isAdmin && (
            <div className="notif-tabs-bar">
              <button
                type="button"
                onClick={() => setActiveSubTab('inbox')}
                className={`notif-tab-btn ${activeSubTab === 'inbox' ? 'active' : ''}`}
              >
                Live Alerts ({alertsData.total_alerts})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('smtp')}
                className={`notif-tab-btn ${activeSubTab === 'smtp' ? 'active' : ''}`}
              >
                Email Alerts
              </button>
            </div>
          )}

          {actionBanner.text && (
            <div className={`notif-banner ${actionBanner.type}`}>
              <span>{actionBanner.text}</span>
              <button
                type="button"
                onClick={() => setActionBanner({ type: '', text: '' })}
                className="notif-banner-close"
              >
                <IconX size={12} />
              </button>
            </div>
          )}

          {activeSubTab === 'inbox' && (
            <div>
              <div className="notif-filter-row">
                <div className="notif-severity-pills">
                  {['all', 'High', 'Medium', 'Low'].map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`notif-sev-pill ${severityFilter === sev ? 'active' : ''}`}
                    >
                      {sev === 'all' ? 'All' : sev}
                    </button>
                  ))}
                </div>
                {alertsData.unread_count > 0 && (
                  <button type="button" onClick={handleMarkAllRead} className="notif-mark-all-btn">
                    <IconCheck size={12} />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              <div className="notif-list">
                {isLoading && alertsData.alerts.length === 0 ? (
                  <div className="notif-empty">Checking live alerts...</div>
                ) : filteredAlerts.length === 0 ? (
                  <div className="notif-empty">No active notifications match this filter.</div>
                ) : (
                  filteredAlerts.map((alert) => {
                    const sevClass = (alert.severity || 'Low').toLowerCase();
                    return (
                      <div
                        key={alert.alert_id}
                        className={`notif-item ${sevClass} ${alert.is_read ? 'read' : 'unread'}`}
                      >
                        <div className="notif-item-top">
                          <span className={`notif-sev-badge ${sevClass}`}>
                            {alert.severity === 'High' ? (
                              <IconAlertCircle size={12} />
                            ) : alert.severity === 'Medium' ? (
                              <IconAlertTriangle size={12} />
                            ) : (
                              <IconInfo size={12} />
                            )}
                            <span>{alert.alert_type}</span>
                          </span>
                          {!alert.is_read && <span className="notif-unread-dot" title="Unread" />}
                        </div>

                        <p className="notif-item-msg">{alert.message}</p>
                        {alert.recommendation && (
                          <p className="notif-item-rec">{alert.recommendation}</p>
                        )}

                        <div className="notif-item-actions">
                          {alert.route_target && (
                            <button
                              type="button"
                              onClick={() => handleAlertNavigate(alert)}
                              className="notif-action-link"
                            >
                              Open Module
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDispatchDigest(alert.alert_id)}
                              disabled={isDispatching}
                              className="notif-action-btn"
                              title="Send or preview SMTP email for this alert"
                            >
                              <IconMail size={12} />
                              <span>Email</span>
                            </button>
                          )}
                          {!alert.is_read && (
                            <button
                              type="button"
                              onClick={() => handleMarkRead(alert.alert_id)}
                              className="notif-action-btn"
                            >
                              Read
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDismiss(alert.alert_id)}
                            className="notif-action-btn muted"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {isAdmin && activeSubTab === 'smtp' && (
            <div className="notif-smtp-panel">
              <div className={`notif-smtp-status ${settingsData?.smtp_status?.configured ? 'ok' : 'warn'}`}>
                <strong>
                  {settingsData?.smtp_status?.configured
                    ? 'Gmail SMTP Ready'
                    : 'SMTP Credentials Not Set in .env'}
                </strong>
                <span>
                  {settingsData?.smtp_status?.configured
                    ? 'Live TLS email dispatch enabled.'
                    : 'Digest preview & audit logging active until SMTP env keys are added.'}
                </span>
              </div>

              <form onSubmit={handleSaveSettings} className="notif-smtp-form">
                <label className="notif-field-label">
                  <span>Alert Recipient Email</span>
                  <input
                    type="email"
                    value={prefForm.recipient_email}
                    onChange={(e) => setPrefForm({ ...prefForm, recipient_email: e.target.value })}
                    required
                  />
                </label>

                <div className="notif-form-row">
                  <label className="notif-field-label" style={{ flex: 1 }}>
                    <span>Min Severity</span>
                    <select
                      value={prefForm.min_severity}
                      onChange={(e) => setPrefForm({ ...prefForm, min_severity: e.target.value })}
                    >
                      <option value="High">High Only</option>
                      <option value="Medium">Medium & High</option>
                      <option value="Low">All Severities</option>
                    </select>
                  </label>

                  <label className="notif-checkbox-label" style={{ marginTop: '1rem' }}>
                    <input
                      type="checkbox"
                      checked={prefForm.email_alerts_enabled}
                      onChange={(e) =>
                        setPrefForm({ ...prefForm, email_alerts_enabled: e.target.checked })
                      }
                    />
                    <span>Enable Email Alerts</span>
                  </label>
                </div>

                <div className="notif-toggles-group">
                  <label className="notif-checkbox-label">
                    <input
                      type="checkbox"
                      checked={prefForm.notify_equipment_maintenance}
                      onChange={(e) =>
                        setPrefForm({
                          ...prefForm,
                          notify_equipment_maintenance: e.target.checked
                        })
                      }
                    />
                    <span>Equipment Maintenance</span>
                  </label>
                  <label className="notif-checkbox-label">
                    <input
                      type="checkbox"
                      checked={prefForm.notify_schedule_conflicts}
                      onChange={(e) =>
                        setPrefForm({
                          ...prefForm,
                          notify_schedule_conflicts: e.target.checked
                        })
                      }
                    />
                    <span>Schedule Conflicts</span>
                  </label>
                  <label className="notif-checkbox-label">
                    <input
                      type="checkbox"
                      checked={prefForm.notify_pending_users}
                      onChange={(e) =>
                        setPrefForm({
                          ...prefForm,
                          notify_pending_users: e.target.checked
                        })
                      }
                    />
                    <span>Pending Users</span>
                  </label>
                </div>

                <div className="notif-smtp-actions">
                  <button type="submit" disabled={isSavingPref} className="notif-save-btn">
                    {isSavingPref ? 'Saving...' : 'Save Preferences'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDispatchDigest(null, true)}
                    disabled={isDispatching}
                    className="notif-dispatch-btn"
                  >
                    <IconMail size={13} />
                    <span>{isDispatching ? 'Please wait...' : 'Preview Digest'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDispatchDigest(null, false)}
                    disabled={isDispatching}
                    className="notif-dispatch-btn"
                  >
                    <IconSend size={13} />
                    <span>{isDispatching ? 'Sending...' : 'Send Digest Email'}</span>
                  </button>
                </div>
              </form>

              <div className="notif-dispatch-history">
                <div className="notif-history-heading">Recent Email Dispatch Log</div>
                {dispatches.length === 0 ? (
                  <div className="notif-empty" style={{ padding: '0.75rem' }}>
                    No email dispatches recorded yet.
                  </div>
                ) : (
                  dispatches.slice(0, 5).map((d) => (
                    <div key={d.id} className="notif-dispatch-row">
                      <span className={`notif-dispatch-status ${String(d.status).toLowerCase()}`}>
                        {d.status}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="notif-dispatch-subj">{d.subject}</div>
                        <div className="notif-dispatch-meta">
                          To: {d.recipient_email} • {formatDispatchTimestamp(d.created_at)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
