import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE } from '../utils/apiClient';
import NielitOfficialBanner from '../components/NielitOfficialBanner';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconExternalLink,
  IconInfo,
  IconKey,
  IconMail,
} from '../components/Icons';
import './AuthPages.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NIELIT_CONTACT_URL =
  'https://nielitbhubaneswar.in/public/contact';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [statusMsg, setStatusMsg] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/auth/config-status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.email_service_configured === 'boolean') {
          setSmtpConfigured(data.email_service_configured);
        }
      })
      .catch(() => { });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const clean = email.trim();
    if (!clean) {
      setFieldError('Email address is required.');
      return;
    }
    if (!EMAIL_PATTERN.test(clean)) {
      setFieldError('Please enter a valid email address.');
      return;
    }

    setFieldError('');
    setStatusMsg(null);
    setIsSubmitting(true);

    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg({
          type: 'error',
          text: data?.detail || 'Unable to process password reset request.',
        });
      } else {
        setStatusMsg({
          type: 'success',
          text:
            data?.message ||
            'If an active account matches that email, reset instructions have been sent.',
        });
      }
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Unable to reach the authentication server. Please verify the backend is running.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page-shell">
      <div className="auth-single-frame">
        <NielitOfficialBanner compact />

        <div className="auth-single-body">
          <div className="auth-status-icon-box navy">
            <IconKey size={26} />
          </div>

          <h1 className="auth-form-title" style={{ fontSize: '1.45rem' }}>
            Forgot Password
          </h1>
          <p className="auth-form-subtitle" style={{ marginBottom: '1.35rem' }}>
            Enter your registered NIELIT institutional email address to receive password reset
            instructions.
          </p>

        {!smtpConfigured && (
          <div className="auth-alert auth-alert-warning" role="status">
            <IconInfo size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>
              Automated SMTP email delivery is not configured on this server. Please contact the
              NIELIT Administrator directly for password assistance.
            </span>
          </div>
        )}

        {statusMsg && (
          <div
            className={`auth-alert ${statusMsg.type === 'success' ? 'auth-alert-success' : 'auth-alert-error'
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
            <label htmlFor="forgot-email" className="auth-label">
              Registered Email Address
            </label>
            <div className="auth-input-wrap">
              <span className="auth-input-icon">
                <IconMail size={17} />
              </span>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                placeholder="name@nielit.gov.in"
                value={email}
                disabled={isSubmitting}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldError) setFieldError('');
                }}
                className={`auth-input ${fieldError ? 'is-invalid' : ''}`}
              />
            </div>
            {fieldError && <span className="auth-field-error">{fieldError}</span>}
          </div>

          <button type="submit" className="auth-submit-btn" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                <span>Submitting...</span>
              </>
            ) : (
              <span>Send Reset Link</span>
            )}
          </button>
        </form>

        <div className="auth-footer-help">
          <Link to="/login" className="auth-link" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
            <IconArrowLeft size={15} />
            <span>Back to Sign In</span>
          </Link>
          <a
            href={NIELIT_CONTACT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="auth-admin-link"
            style={{ marginTop: '0.45rem' }}
          >
            <span>Contact Us| NIELIT</span>
            <IconExternalLink size={14} />
          </a>
        </div>
        </div>
      </div>
    </div>
  );
}
