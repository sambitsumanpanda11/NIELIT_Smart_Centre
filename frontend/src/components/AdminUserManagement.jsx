import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../utils/apiClient';
import { useAuth } from '../context/authContextStore';
import {
  IconAlertCircle,
  IconBan,
  IconCheck,
  IconClipboard,
  IconEdit,
  IconEye,
  IconInfo,
  IconSearch,
  IconShield,
  IconTrash,
  IconUsers,
  IconX,
} from './Icons';

const ROLES = ['Administrator', 'Faculty', 'Staff'];
const STATUSES = ['Pending', 'Approved', 'Rejected', 'Suspended'];
const DEPARTMENTS = [
  'Centre Administration',
  'Computer Science & AI',
  'Web & Full-Stack Engineering',
  'Internet of Things (IoT)',
  'VLSI & Embedded Systems',
  'Cyber Security & Networking',
  'Data Science & Analytics',
  'Academic Coordination',
  'Other',
];

const STATUS_BADGE_STYLES = {
  Approved: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  Pending: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  Rejected: { bg: '#fff1f2', color: '#be123c', border: '#fecdd3' },
  Suspended: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
};

export default function AdminUserManagement() {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({
    total_users: 0,
    active_users: 0,
    pending_approvals: 0,
    suspended_users: 0,
    rejected_users: 0,
  });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 8;

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  // Modals & Audit Logs
  const [viewUser, setViewUser] = useState(null);
  const [userAuditLogs, setUserAuditLogs] = useState([]);
  const [editUser, setEditUser] = useState(null);
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [confirmAction, setConfirmAction] = useState(null);
  // { type: 'approve'|'reject'|'suspend'|'activate'|'delete', user, reason, assignedRole }
  const [actionBusy, setActionBusy] = useState(false);

  const [showAuditDrawer, setShowAuditDrawer] = useState(false);
  const [globalAuditLogs, setGlobalAuditLogs] = useState([]);

  const showToast = (text, type = 'success') => {
    setBanner({ text, type });
    setTimeout(() => setBanner(null), 4000);
  };

  const loadUsersFromApi = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
    });
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (roleFilter !== 'all') params.set('role', roleFilter);
    if (deptFilter !== 'all') params.set('department', deptFilter);
    if (statusFilter !== 'all') params.set('account_status', statusFilter);

    const res = await apiFetch(`/users?${params.toString()}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.detail || 'Failed to load users list.');
    }
    return res.json();
  }, [page, searchQuery, roleFilter, deptFilter, statusFilter]);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadUsersFromApi();
      setUsers(data.items || []);
      setStats(
        data.stats || {
          total_users: 0,
          active_users: 0,
          pending_approvals: 0,
          suspended_users: 0,
          rejected_users: 0,
        }
      );
      setTotalPages(data.total_pages || 1);
      setTotalCount(data.total || 0);
    } catch (err) {
      showToast(err.message || 'Network error loading user management records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [loadUsersFromApi]);

  useEffect(() => {
    let active = true;
    loadUsersFromApi()
      .then((data) => {
        if (!active) return;
        setUsers(data.items || []);
        setStats(
          data.stats || {
            total_users: 0,
            active_users: 0,
            pending_approvals: 0,
            suspended_users: 0,
            rejected_users: 0,
          }
        );
        setTotalPages(data.total_pages || 1);
        setTotalCount(data.total || 0);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        showToast(err.message || 'Network error loading user management records.', 'error');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadUsersFromApi]);

  const fetchGlobalAuditLogs = async () => {
    try {
      const res = await apiFetch('/users/audit-logs?limit=40');
      if (res.ok) {
        setGlobalAuditLogs(await res.json());
      }
    } catch {
      // Ignore quietly
    }
  };

  const handleOpenView = async (target) => {
    setViewUser(target);
    setUserAuditLogs([]);
    try {
      const res = await apiFetch(`/users/audit-logs?limit=15&user_id=${target.id}`);
      if (res.ok) {
        setUserAuditLogs(await res.json());
      }
    } catch {
      // Ignore
    }
  };

  const handleOpenEdit = (target) => {
    setEditUser({
      id: target.id,
      full_name: target.full_name || '',
      email: target.email || '',
      mobile_number: target.mobile_number || '',
      username: target.username || '',
      role: target.role || 'Staff',
      department: target.department || '',
      designation_or_course: target.designation_or_course || '',
      address: target.address || '',
      employee_or_student_id: target.employee_or_student_id || '',
      account_status: target.account_status || 'Approved',
      status_reason: target.status_reason || '',
      is_email_verified: Boolean(target.is_email_verified),
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editUser || editSubmitting) return;
    setEditSubmitting(true);
    try {
      const res = await apiFetch(`/users/${editUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: editUser.full_name,
          email: editUser.email,
          mobile_number: editUser.mobile_number || null,
          username: editUser.username,
          role: editUser.role,
          department: editUser.department || null,
          designation_or_course: editUser.designation_or_course || null,
          address: editUser.address || null,
          employee_or_student_id: editUser.employee_or_student_id || null,
          account_status: editUser.account_status,
          status_reason: editUser.status_reason || null,
          is_email_verified: editUser.is_email_verified,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.detail || 'Failed to update user details.', 'error');
        return;
      }
      setEditUser(null);
      showToast(`Updated user '${data.full_name}' successfully.`);
      fetchUsers();
    } catch {
      showToast('Network error while saving user update.', 'error');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleExecuteConfirmAction = async () => {
    if (!confirmAction || actionBusy) return;
    const { type, user: target, reason, assignedRole } = confirmAction;
    setActionBusy(true);
    try {
      let res;
      if (type === 'delete') {
        res = await apiFetch(`/users/${target.id}`, { method: 'DELETE' });
      } else {
        res = await apiFetch(`/users/${target.id}/${type}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status_reason: reason || null,
            assigned_role: type === 'approve' ? assignedRole || target.requested_role || target.role : null,
          }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.detail || `Failed to ${type} user.`, 'error');
        return;
      }
      setConfirmAction(null);
      const verbMap = {
        approve: 'approved',
        reject: 'rejected',
        suspend: 'suspended',
        activate: 'activated',
        delete: 'deleted',
      };
      showToast(`User '${target.full_name}' ${verbMap[type]} successfully.`);
      fetchUsers();
    } catch {
      showToast('Network error executing administrative action.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const departmentOptions = Array.from(
    new Set([
      ...DEPARTMENTS,
      ...users.map((u) => u.department).filter(Boolean),
    ])
  );

  return (
    <div className="animate-fadeIn" style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* Header Banner */}
      <div
        className="dt-header-banner"
        style={{ background: 'linear-gradient(135deg, #091534 0%, #102a63 55%, #1d4ed8 100%)' }}
      >
        <div>
          <h2>Administrator User Management &amp; Approval Portal</h2>
          <p>
            Review registration applications, assign institutional roles, manage account statuses,
            and inspect administrative security audit logs.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              setShowAuditDrawer((prev) => {
                const next = !prev;
                if (next) fetchGlobalAuditLogs();
                return next;
              });
            }}
            style={{
              background: 'rgba(255, 255, 255, 0.16)',
              color: '#ffffff',
              border: '1px solid rgba(255, 255, 255, 0.35)',
              padding: '0.5rem 0.95rem',
              borderRadius: '9px',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <IconClipboard size={15} />
            <span>{showAuditDrawer ? 'Hide Audit Log' : 'Security Audit Log'}</span>
          </button>
        </div>
      </div>

      {/* Pending Approvals Notification Alert */}
      {stats.pending_approvals > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            padding: '0.9rem 1.15rem',
            borderRadius: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <IconInfo size={18} />
            <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
              {stats.pending_approvals} pending user registration application
              {stats.pending_approvals > 1 ? 's require' : ' requires'} Administrator review.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('Pending');
              setPage(1);
            }}
            style={{
              background: '#d97706',
              color: '#ffffff',
              border: 'none',
              padding: '0.42rem 0.9rem',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Filter Pending Approvals
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.85rem 1.1rem',
            borderRadius: '10px',
            fontSize: '0.86rem',
            fontWeight: 600,
            background: banner.type === 'error' ? '#fef2f2' : '#ecfdf5',
            color: banner.type === 'error' ? '#b91c1c' : '#047857',
            border: `1px solid ${banner.type === 'error' ? '#fecaca' : '#a7f3d0'}`,
          }}
        >
          {banner.type === 'error' ? <IconAlertCircle size={17} /> : <IconCheck size={17} />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <div className="bio-kpi-summary-strip">
        <div className="bio-summary-card">
          <div className="bio-summary-icon">
            <IconUsers size={20} />
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">{stats.total_users}</span>
            <span className="bio-summary-lbl">Total Users</span>
          </div>
        </div>
        <div className="bio-summary-card">
          <div className="bio-summary-icon" style={{ background: '#ecfdf5', color: '#059669' }}>
            <IconCheck size={20} />
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">{stats.active_users}</span>
            <span className="bio-summary-lbl">Active Users</span>
          </div>
        </div>
        <div className="bio-summary-card">
          <div className="bio-summary-icon" style={{ background: '#fffbeb', color: '#d97706' }}>
            <IconShield size={20} />
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">{stats.pending_approvals}</span>
            <span className="bio-summary-lbl">Pending Approvals</span>
          </div>
        </div>
        <div className="bio-summary-card">
          <div className="bio-summary-icon" style={{ background: '#f1f5f9', color: '#475569' }}>
            <IconBan size={20} />
          </div>
          <div className="bio-summary-info">
            <span className="bio-summary-val">{stats.suspended_users}</span>
            <span className="bio-summary-lbl">Suspended Users</span>
          </div>
        </div>
      </div>

      {/* Audit Log Panel (Expandable) */}
      {showAuditDrawer && (
        <div className="smart-card" style={{ padding: '1.25rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.85rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
              Administrative Audit Trail
            </h3>
            <button
              type="button"
              onClick={() => setShowAuditDrawer(false)}
              className="smart-action-btn"
            >
              Close
            </button>
          </div>
          <div style={{ overflowX: 'auto', maxHeight: '260px' }}>
            <table className="smart-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Details</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {globalAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: '#64748b' }}>
                      No administrative audit records yet.
                    </td>
                  </tr>
                ) : (
                  globalAuditLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            background: '#eff6ff',
                            color: '#1d4ed8',
                          }}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.82rem', fontWeight: 600 }}>{log.admin_name}</td>
                      <td style={{ fontSize: '0.8rem', color: '#334155' }}>{log.details}</td>
                      <td style={{ fontSize: '0.76rem', color: '#64748b' }}>{log.ip_address}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Search & Filters + User Table Card */}
      <div className="smart-card" style={{ padding: '1.25rem' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(220px, 1.5fr) repeat(3, minmax(150px, 1fr))',
            gap: '0.75rem',
            marginBottom: '1.15rem',
          }}
        >
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <span style={{ position: 'absolute', left: '0.75rem', color: '#64748b' }}>
              <IconSearch size={15} />
            </span>
            <input
              type="text"
              placeholder="Search by name, email, username, or ID..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              style={{
                width: '100%',
                height: '38px',
                padding: '0 0.75rem 0 2.2rem',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                fontSize: '0.84rem',
              }}
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            style={{
              height: '38px',
              padding: '0 0.7rem',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              fontSize: '0.84rem',
              background: '#ffffff',
            }}
          >
            <option value="all">All Roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            style={{
              height: '38px',
              padding: '0 0.7rem',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              fontSize: '0.84rem',
              background: '#ffffff',
            }}
          >
            <option value="all">All Departments</option>
            {departmentOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            style={{
              height: '38px',
              padding: '0 0.7rem',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              fontSize: '0.84rem',
              background: '#ffffff',
            }}
          >
            <option value="all">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="smart-table">
            <thead>
              <tr>
                <th>User ID</th>
                <th>Full Name</th>
                <th>Email</th>
                <th>Mobile</th>
                <th>Role</th>
                <th>Department</th>
                <th>Registration Date</th>
                <th>Account Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    Loading user registry...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    No user accounts match the current search and filter criteria.
                  </td>
                </tr>
              ) : (
                users.map((item) => {
                  const badge = STATUS_BADGE_STYLES[item.account_status] || STATUS_BADGE_STYLES.Pending;
                  const isSelf = currentUser?.id === item.id;
                  return (
                    <tr key={item.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', fontWeight: 600 }}>
                        #{item.id}
                        {item.employee_or_student_id && (
                          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                            {item.employee_or_student_id}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{item.full_name}</div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b' }}>@{item.username}</div>
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>{item.email}</td>
                      <td style={{ fontSize: '0.8rem', color: '#475569' }}>
                        {item.mobile_number || '—'}
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#1e3a8a',
                            background: '#eff6ff',
                            padding: '2px 8px',
                            borderRadius: '6px',
                          }}
                        >
                          {item.role}
                        </span>
                        {item.account_status === 'Pending' &&
                          item.requested_role &&
                          item.requested_role !== item.role && (
                            <div style={{ fontSize: '0.7rem', color: '#b45309', marginTop: '2px' }}>
                              Req: {item.requested_role}
                            </div>
                          )}
                      </td>
                      <td style={{ fontSize: '0.8rem', color: '#334155' }}>
                        {item.department || '—'}
                      </td>
                      <td style={{ fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}
                      </td>
                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            background: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                          }}
                        >
                          {item.account_status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            gap: '4px',
                            flexWrap: 'wrap',
                            justifyContent: 'flex-end',
                          }}
                        >
                          <button
                            type="button"
                            className="smart-action-btn"
                            title="View User Details"
                            onClick={() => handleOpenView(item)}
                          >
                            <IconEye size={13} />
                          </button>
                          <button
                            type="button"
                            className="smart-action-btn"
                            title="Edit User"
                            onClick={() => handleOpenEdit(item)}
                          >
                            <IconEdit size={13} />
                          </button>

                          {item.account_status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                className="smart-action-btn"
                                style={{ color: '#047857', borderColor: '#a7f3d0', background: '#ecfdf5' }}
                                title="Approve User"
                                onClick={() =>
                                  setConfirmAction({
                                    type: 'approve',
                                    user: item,
                                    reason: 'Approved after verification',
                                    assignedRole: item.requested_role || item.role,
                                  })
                                }
                              >
                                <IconCheck size={13} />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                className="smart-action-btn"
                                style={{ color: '#be123c', borderColor: '#fecdd3', background: '#fff1f2' }}
                                title="Reject User"
                                onClick={() =>
                                  setConfirmAction({
                                    type: 'reject',
                                    user: item,
                                    reason: '',
                                    assignedRole: item.role,
                                  })
                                }
                              >
                                <IconX size={13} />
                                <span>Reject</span>
                              </button>
                            </>
                          )}

                          {item.account_status === 'Approved' && !isSelf && (
                            <button
                              type="button"
                              className="smart-action-btn"
                              style={{ color: '#b45309', borderColor: '#fde68a', background: '#fffbeb' }}
                              title="Suspend User"
                              onClick={() =>
                                setConfirmAction({
                                  type: 'suspend',
                                  user: item,
                                  reason: '',
                                  assignedRole: item.role,
                                })
                              }
                            >
                              <IconBan size={13} />
                              <span>Suspend</span>
                            </button>
                          )}

                          {(item.account_status === 'Suspended' || item.account_status === 'Rejected') && (
                            <button
                              type="button"
                              className="smart-action-btn"
                              style={{ color: '#047857', borderColor: '#a7f3d0', background: '#ecfdf5' }}
                              title="Activate User"
                              onClick={() =>
                                setConfirmAction({
                                  type: 'activate',
                                  user: item,
                                  reason: 'Reactivated by Administrator',
                                  assignedRole: item.role,
                                })
                              }
                            >
                              <IconCheck size={13} />
                              <span>Activate</span>
                            </button>
                          )}

                          {!isSelf && (
                            <button
                              type="button"
                              className="smart-action-btn"
                              style={{ color: '#be123c', borderColor: '#fecaca', background: '#fef2f2' }}
                              title="Delete User"
                              onClick={() =>
                                setConfirmAction({
                                  type: 'delete',
                                  user: item,
                                  reason: '',
                                  assignedRole: item.role,
                                })
                              }
                            >
                              <IconTrash size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: '1rem',
            paddingTop: '0.85rem',
            borderTop: '1px solid #e2e8f0',
            fontSize: '0.82rem',
            color: '#475569',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <span>
            Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalCount}{' '}
            matching user{totalCount === 1 ? '' : 's'})
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="smart-action-btn"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="smart-action-btn"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* View User Modal */}
      {viewUser && (
        <div className="dt-modal-backdrop" onClick={() => setViewUser(null)}>
          <div
            className="dt-modal-card"
            style={{ maxWidth: '640px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dt-modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                  User Profile #{viewUser.id} — {viewUser.full_name}
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#cbd5e1' }}>
                  @{viewUser.username} • {viewUser.role}
                </p>
              </div>
              <button type="button" className="dt-modal-close" onClick={() => setViewUser(null)}>
                <IconX size={18} />
              </button>
            </div>
            <div className="dt-modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', fontSize: '0.84rem' }}>
              <div><strong>Username:</strong> @{viewUser.username}</div>
              <div><strong>Email:</strong> {viewUser.email}</div>
              <div><strong>Mobile:</strong> {viewUser.mobile_number || '—'}</div>
              <div><strong>Role:</strong> {viewUser.role} {viewUser.requested_role && viewUser.requested_role !== viewUser.role ? `(Requested: ${viewUser.requested_role})` : ''}</div>
              <div><strong>Status:</strong> {viewUser.account_status}</div>
              <div><strong>Email Verified:</strong> {viewUser.is_email_verified ? 'Yes' : 'No'}</div>
              <div><strong>Department:</strong> {viewUser.department || '—'}</div>
              <div><strong>Designation / Course:</strong> {viewUser.designation_or_course || '—'}</div>
              <div><strong>Gender:</strong> {viewUser.gender || '—'}</div>
              <div><strong>Date of Birth:</strong> {viewUser.date_of_birth || '—'}</div>
              <div><strong>Emp / Student ID:</strong> {viewUser.employee_or_student_id || '—'}</div>
              <div><strong>Last Login:</strong> {viewUser.last_login_at ? new Date(viewUser.last_login_at).toLocaleString() : 'Never'}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>Address:</strong> {viewUser.address || '—'}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>Status Reason:</strong> {viewUser.status_reason || '—'}</div>

              {userAuditLogs.length > 0 && (
                <div style={{ gridColumn: '1 / -1', marginTop: '0.5rem' }}>
                  <strong style={{ display: 'block', marginBottom: '0.4rem' }}>Recent Activity Log:</strong>
                  <div style={{ maxHeight: '140px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem' }}>
                    {userAuditLogs.map((al) => (
                      <div key={al.id} style={{ fontSize: '0.76rem', padding: '0.25rem 0', borderBottom: '1px solid #f1f5f9' }}>
                        <strong>{al.action}</strong> — {al.details} ({new Date(al.created_at).toLocaleString()})
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editUser && (
        <div className="dt-modal-backdrop" onClick={() => setEditUser(null)}>
          <div
            className="dt-modal-card"
            style={{ maxWidth: '620px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dt-modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                  Edit User #{editUser.id}
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#cbd5e1' }}>
                  Update profile attributes, role privileges, or account status
                </p>
              </div>
              <button type="button" className="dt-modal-close" onClick={() => setEditUser(null)}>
                <IconX size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="dt-modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.9rem' }}>
              <div>
                <label className="auth-label">Full Name</label>
                <input
                  className="auth-input-plain"
                  value={editUser.full_name}
                  onChange={(e) => setEditUser((p) => ({ ...p, full_name: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label className="auth-label">Email</label>
                <input
                  type="email"
                  className="auth-input-plain"
                  value={editUser.email}
                  onChange={(e) => setEditUser((p) => ({ ...p, email: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label className="auth-label">Username</label>
                <input
                  className="auth-input-plain"
                  value={editUser.username}
                  onChange={(e) => setEditUser((p) => ({ ...p, username: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label className="auth-label">Mobile Number</label>
                <input
                  className="auth-input-plain"
                  value={editUser.mobile_number}
                  onChange={(e) => setEditUser((p) => ({ ...p, mobile_number: e.target.value }))}
                />
              </div>
              <div>
                <label className="auth-label">Assigned Role</label>
                <select
                  className="auth-input-plain"
                  value={editUser.role}
                  onChange={(e) => setEditUser((p) => ({ ...p, role: e.target.value }))}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="auth-label">Account Status</label>
                <select
                  className="auth-input-plain"
                  value={editUser.account_status}
                  onChange={(e) => setEditUser((p) => ({ ...p, account_status: e.target.value }))}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="auth-label">Department</label>
                <input
                  className="auth-input-plain"
                  value={editUser.department}
                  onChange={(e) => setEditUser((p) => ({ ...p, department: e.target.value }))}
                />
              </div>
              <div>
                <label className="auth-label">Designation / Course</label>
                <input
                  className="auth-input-plain"
                  value={editUser.designation_or_course}
                  onChange={(e) =>
                    setEditUser((p) => ({ ...p, designation_or_course: e.target.value }))
                  }
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label className="auth-label">Status Note / Reason</label>
                <input
                  className="auth-input-plain"
                  value={editUser.status_reason}
                  onChange={(e) => setEditUser((p) => ({ ...p, status_reason: e.target.value }))}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label className="auth-checkbox-label">
                  <input
                    type="checkbox"
                    checked={editUser.is_email_verified}
                    onChange={(e) =>
                      setEditUser((p) => ({ ...p, is_email_verified: e.target.checked }))
                    }
                  />
                  <span>Email Verified</span>
                </label>
              </div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button type="button" className="auth-secondary-btn" onClick={() => setEditUser(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="auth-submit-btn"
                  disabled={editSubmitting}
                  style={{ width: 'auto', padding: '0 1.35rem', marginTop: 0 }}
                >
                  {editSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sensitive Action Confirmation Modal */}
      {confirmAction && (
        <div className="dt-modal-backdrop" onClick={() => setConfirmAction(null)}>
          <div
            className="dt-modal-card"
            style={{ maxWidth: '460px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dt-modal-header">
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, textTransform: 'capitalize' }}>
                Confirm {confirmAction.type} User
              </h3>
              <button
                type="button"
                className="dt-modal-close"
                onClick={() => setConfirmAction(null)}
              >
                <IconX size={18} />
              </button>
            </div>
            <div className="dt-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.55, color: '#e2e8f0' }}>
                {confirmAction.type === 'delete' ? (
                  <>
                    Please confirm the permanent deletion of{' '}
                    <strong style={{ color: '#ffffff' }}>
                      {confirmAction.user.full_name} (@{confirmAction.user.username})
                    </strong>
                    . Once deleted, this user&apos;s account will no longer be available in the system.
                  </>
                ) : (
                  <>
                    Are you sure you want to{' '}
                    <strong style={{ color: '#ffffff' }}>{confirmAction.type}</strong> user{' '}
                    <strong style={{ color: '#ffffff' }}>{confirmAction.user.full_name}</strong>{' '}
                    (@{confirmAction.user.username})?
                  </>
                )}
              </p>

              {confirmAction.type === 'approve' && (
                <div>
                  <label className="auth-label">Assign Final Role</label>
                  <select
                    className="auth-input-plain"
                    value={confirmAction.assignedRole}
                    onChange={(e) =>
                      setConfirmAction((p) => ({ ...p, assignedRole: e.target.value }))
                    }
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {confirmAction.type !== 'delete' && (
                <div>
                  <label className="auth-label">Reason / Administrative Note (Optional)</label>
                  <input
                    className="auth-input-plain"
                    placeholder="Enter review note..."
                    value={confirmAction.reason}
                    onChange={(e) => setConfirmAction((p) => ({ ...p, reason: e.target.value }))}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.3rem' }}>
                <button
                  type="button"
                  className="auth-secondary-btn"
                  onClick={() => setConfirmAction(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleExecuteConfirmAction}
                  style={{
                    height: '42px',
                    padding: '0 1.15rem',
                    borderRadius: '10px',
                    border: 'none',
                    fontWeight: 600,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    color: '#ffffff',
                    background:
                      confirmAction.type === 'approve' || confirmAction.type === 'activate'
                        ? '#059669'
                        : '#dc2626',
                  }}
                >
                  {actionBusy ? 'Processing...' : `Confirm ${confirmAction.type}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
