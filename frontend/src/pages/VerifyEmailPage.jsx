import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import nielitLogo from '../assets/logo1.jpg';
import { API_BASE } from '../utils/apiClient';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconInfo,
  IconMail,
} from '../components/Icons';
import './AuthPages.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get('token') || '';

  const [verifyState, setVerifyState] = useState(
    tokenFromUrl ? 'verifying' : 'idle'
  ); // 'idle' | 'verifying' | 'verified' | 'error'
  const [verifyMessage, setVerifyMessage] = useState('');

  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [resendStatus, setResendStatus] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/auth/config-status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.email_service_configured === 'boolean') {
          setSmtpConfigured(data.email_service_configured);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!tokenFromUrl) return;
    let active = true;

    async function verify() {
      try {
        const res = await fetch(`${API_BASE}/auth/verify-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: tokenFromUrl }),
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (res.ok) {
          setVerifyState('verified');
          setVerifyMessage(data?.message || 'Your email address has been verified.');
        } else {
          setVerifyState('error');
          setVerifyMessage(data?.detail || 'Verification link is invalid or expired.');
        }
      } catch {
        if (active) {
          setVerifyState('error');
          setVerifyMessage('Unable to connect to authentication server.');
        }
      }
    }

    verify();
    return () => {
      active = false;
    };
  }, [tokenFromUrl]);

  const handleResend = async (e) => {
    e.preventDefault();
    if (isSending) return;
    const clean = email.trim();
    if (!clean || !EMAIL_PATTERN.test(clean)) {
      setFieldError('Please enter a valid email address.');
      return;
    }

    setFieldError('');
    setResendStatus(null);
    setIsSending(true);
    try {
      const res = await fetch(`${API_BASE}/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResendStatus({
          type: 'error',
          text: data?.detail || 'Unable to resend verification email.',
        });
      } else {
        setResendStatus({
          type: 'success',
          text: data?.message || 'Verification instructions dispatched if eligible.',
        });
      }
    } catch {
      setResendStatus({
        type: 'error',
        text: 'Unable to reach the server.',
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="auth-page-shell">
      <div className="auth-single-card">
        <div className="auth-single-logo-row">
          <img src={nielitLogo} alt="NIELIT Logo" />
        </div>

        <div
          className={`auth-status-icon-box ${
            verifyState === 'verified'
              ? 'success'
              : verifyState === 'error'
              ? 'danger'
              : 'navy'
          }`}
        >
          {verifyState === 'verified' ? <IconCheck size={26} /> : <IconMail size={26} />}
        </div>

        <h1 className="auth-form-title" style={{ fontSize: '1.45rem' }}>
          Email Verification
        </h1>
        <p className="auth-form-subtitle" style={{ marginBottom: '1.35rem' }}>
          Verify your institutional email address to confirm account ownership.
        </p>

        {verifyState === 'verifying' && (
          <div className="auth-alert auth-alert-info" role="status">
            <span>Verifying your email token, please wait...</span>
          </div>
        )}

        {verifyState === 'verified' && (
          <div className="auth-alert auth-alert-success" role="status">
            <IconCheck size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>{verifyMessage}</span>
          </div>
        )}

        {verifyState === 'error' && (
          <div className="auth-alert auth-alert-error" role="alert">
            <IconAlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>{verifyMessage}</span>
          </div>
        )}

        {!tokenFromUrl && (
          <>
            {!smtpConfigured && (
              <div className="auth-alert auth-alert-warning" role="status">
                <IconInfo size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>
                  Automated email verification delivery is not configured on this server. Accounts
                  provisioned by NIELIT Administrator are pre-verified.
                </span>
              </div>
            )}

            {resendStatus && (
              <div
                className={`auth-alert ${
                  resendStatus.type === 'success' ? 'auth-alert-success' : 'auth-alert-error'
                }`}
                role="alert"
              >
                <span>{resendStatus.text}</span>
              </div>
            )}

            <form className="auth-form" onSubmit={handleResend} noValidate>
              <div className="auth-field">
                <label htmlFor="verify-email" className="auth-label">
                  Account Email Address
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon">
                    <IconMail size={17} />
                  </span>
                  <input
                    id="verify-email"
                    type="email"
                    placeholder="name@nielit.gov.in"
                    value={email}
                    disabled={isSending}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldError) setFieldError('');
                    }}
                    className={`auth-input ${fieldError ? 'is-invalid' : ''}`}
                  />
                </div>
                {fieldError && <span className="auth-field-error">{fieldError}</span>}
              </div>

              <button type="submit" className="auth-submit-btn" disabled={isSending}>
                {isSending ? 'Sending Verification Link...' : 'Resend Verification Email'}
              </button>
            </form>
          </>
        )}

        <div className="auth-footer-help">
          <Link
            to="/login"
            className="auth-link"
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
          >
            <IconArrowLeft size={15} />
            <span>Return to Sign In</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
