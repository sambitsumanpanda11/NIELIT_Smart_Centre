import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import nielitLogo from '../assets/logo1.jpg';
import { API_BASE } from '../utils/apiClient';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconKey,
  IconLock,
} from '../components/Icons';
import './AuthPages.css';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [statusMsg, setStatusMsg] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = () => {
    const errors = {};
    if (!tokenFromUrl) {
      errors.token = 'Reset token is missing from the URL.';
    }
    if (!newPassword) {
      errors.newPassword = 'New password is required.';
    } else if (newPassword.length < 8) {
      errors.newPassword = 'Password must be at least 8 characters long.';
    } else if (!/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      errors.newPassword = 'Password must include both letters and numbers.';
    }
    if (confirmPassword !== newPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setStatusMsg(null);
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: tokenFromUrl,
          new_password: newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg({
          type: 'error',
          text: data?.detail || 'Invalid or expired reset token.',
        });
      } else {
        setStatusMsg({
          type: 'success',
          text: data?.message || 'Password reset successfully.',
        });
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Unable to reach the server. Please verify the backend is running.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page-shell">
      <div className="auth-single-card">
        <div className="auth-single-logo-row">
          <img src={nielitLogo} alt="NIELIT Logo" />
        </div>

        <div className="auth-status-icon-box navy">
          <IconKey size={26} />
        </div>

        <h1 className="auth-form-title" style={{ fontSize: '1.45rem' }}>
          Reset Password
        </h1>
        <p className="auth-form-subtitle" style={{ marginBottom: '1.35rem' }}>
          Create a new strong password for your NIELIT Smart Centre account.
        </p>

        {!tokenFromUrl && (
          <div className="auth-alert auth-alert-warning" role="alert">
            <IconAlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>
              No password reset token was detected in this link. Please request a fresh reset
              link from the Forgot Password page.
            </span>
          </div>
        )}

        {statusMsg && (
          <div
            className={`auth-alert ${
              statusMsg.type === 'success' ? 'auth-alert-success' : 'auth-alert-error'
            }`}
            role="alert"
          >
            {statusMsg.type === 'success' ? (
              <IconCheck size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            ) : (
              <IconAlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="reset-password" className="auth-label">
              New Password
            </label>
            <div className="auth-input-wrap">
              <span className="auth-input-icon">
                <IconLock size={17} />
              </span>
              <input
                id="reset-password"
                type={showNewPw ? 'text' : 'password'}
                placeholder="Minimum 8 chars (letters + numbers)"
                value={newPassword}
                disabled={isSubmitting || !tokenFromUrl}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (fieldErrors.newPassword) {
                    setFieldErrors((p) => ({ ...p, newPassword: '' }));
                  }
                }}
                className={`auth-input has-toggle ${fieldErrors.newPassword ? 'is-invalid' : ''}`}
              />
              <button
                type="button"
                className="auth-pw-toggle"
                onClick={() => setShowNewPw((prev) => !prev)}
                aria-label={showNewPw ? 'Hide password' : 'Show password'}
              >
                {showNewPw ? <IconEyeOff size={17} /> : <IconEye size={17} />}
              </button>
            </div>
            {fieldErrors.newPassword && (
              <span className="auth-field-error">{fieldErrors.newPassword}</span>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="reset-confirm" className="auth-label">
              Confirm New Password
            </label>
            <div className="auth-input-wrap">
              <span className="auth-input-icon">
                <IconLock size={17} />
              </span>
              <input
                id="reset-confirm"
                type={showNewPw ? 'text' : 'password'}
                placeholder="Re-enter your new password"
                value={confirmPassword}
                disabled={isSubmitting || !tokenFromUrl}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                  }
                }}
                className={`auth-input ${fieldErrors.confirmPassword ? 'is-invalid' : ''}`}
              />
            </div>
            {fieldErrors.confirmPassword && (
              <span className="auth-field-error">{fieldErrors.confirmPassword}</span>
            )}
          </div>

          <button
            type="submit"
            className="auth-submit-btn"
            disabled={isSubmitting || !tokenFromUrl}
          >
            {isSubmitting ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                <span>Updating Password...</span>
              </>
            ) : (
              <span>Update Password</span>
            )}
          </button>
        </form>

        <div className="auth-footer-help">
          <Link
            to="/login"
            className="auth-link"
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
          >
            <IconArrowLeft size={15} />
            <span>Back to Sign In</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
