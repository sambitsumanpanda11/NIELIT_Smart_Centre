import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import NielitOfficialBanner from '../components/NielitOfficialBanner';
import { useAuth } from '../context/authContextStore';
import {
  IconAlertCircle,
  IconArrowRight,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconLock,
  IconShield,
  IconUser,
} from '../components/Icons';
import './AuthPages.css';

const NIELIT_CONTACT_URL =
  'https://nielitbhubaneswar.in/public/contact';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isInitializing, login, sessionMessage, clearSessionMessage } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const expiredFromQuery = searchParams.get('expired') === '1';

  if (!isInitializing && isAuthenticated) {
    const from = location.state?.from;
    const target = from?.pathname
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : '/dashboard';
    return <Navigate to={target} replace />;
  }

  const validateForm = () => {
    const errors = {};
    const trimmedId = identifier.trim();

    if (!trimmedId) {
      errors.identifier = 'Email address or username is required.';
    } else if (trimmedId.includes('@') && !EMAIL_PATTERN.test(trimmedId)) {
      errors.identifier = 'Please enter a valid institutional email address.';
    } else if (trimmedId.length < 2) {
      errors.identifier = 'Username must be at least 2 characters.';
    }

    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setServerError('');
    if (sessionMessage) clearSessionMessage();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const authenticatedUser = await login({
        identifier: identifier.trim(),
        password,
        rememberMe,
      });

      const fromPath = location.state?.from?.pathname;
      const role = (authenticatedUser?.role || '').toLowerCase();

      // Role-based landing redirection
      if (fromPath && fromPath !== '/login' && fromPath !== '/') {
        if (fromPath.startsWith('/admin') && role !== 'administrator') {
          navigate('/dashboard', { replace: true });
        } else {
          navigate(fromPath, { replace: true });
        }
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      setServerError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeBanner =
    serverError ||
    sessionMessage ||
    (expiredFromQuery ? 'Your session has expired. Please sign in again.' : '');

  return (
    <div className="auth-page-shell">
      <div className="auth-login-frame">
        {/* Official Institutional Header Board (NIELIT Bhubaneswar / MeitY, Govt. of India) */}
        <NielitOfficialBanner />

        <div className="auth-split-card auth-split-card-embedded">
          {/* Left Section: NIELIT Branding & Tech Infrastructure Illustration */}
          <section className="auth-brand-panel" aria-label="NIELIT Smart Centre Branding">
            <div className="auth-brand-pattern" />
            <div className="auth-brand-glow" />

            <div className="auth-brand-top">
              <div className="auth-portal-chip">
                <IconShield size={14} />
                <span>NIELIT Smart Centre • Bhubaneswar</span>
              </div>

              <h2 className="auth-brand-heading">Smart Resource Management &amp; Analytics Portal</h2>
              <p className="auth-brand-subtitle">
                Centralized Institutional Command &amp; Intelligence System
              </p>
              <p className="auth-brand-desc">
                Unified portal for real-time classroom biometric attendance, 2D digital twin campus
                monitoring, AI-driven scheduling optimization, and academic resource governance.
              </p>
            </div>

            <div className="auth-tech-visual" aria-hidden="true">
              <div className="auth-tech-header">
                <span>Campus Telemetry &amp; Access Grid</span>
                <span className="auth-tech-status">
                  <span className="auth-tech-dot" />
                  Authentication &amp; Password Protection
                </span>
              </div>

              <svg className="auth-tech-svg" viewBox="0 0 380 86" fill="none">
                <path
                  d="M12 64 L78 46 L142 54 L208 24 L274 36 L366 14"
                  stroke="#93C5FD"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 64 L78 46 L142 54 L208 24 L274 36 L366 14 L366 82 L12 82 Z"
                  fill="url(#nielitTechGrad)"
                  opacity="0.28"
                />
                <circle cx="78" cy="46" r="4.5" fill="#60A5FA" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx="142" cy="54" r="4.5" fill="#60A5FA" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx="208" cy="24" r="5" fill="#34D399" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx="274" cy="36" r="4.5" fill="#60A5FA" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx="366" cy="14" r="5" fill="#93C5FD" stroke="#ffffff" strokeWidth="1.5" />
                <defs>
                  <linearGradient id="nielitTechGrad" x1="0" y1="14" x2="0" y2="82" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#60A5FA" />
                    <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0" />
                  </linearGradient>
                </defs>
              </svg>

              <div className="auth-tech-metrics">
                <div className="auth-metric-item">
                  <span className="auth-metric-label">Sync</span>

                </div>
                <div className="auth-metric-item">
                  <span className="auth-metric-label">Access</span>

                </div>
                <div className="auth-metric-item">
                  <span className="auth-metric-label">Persistence</span>

                </div>
              </div>
            </div>
          </section>

          {/* Right Section: Login Form */}
          <section className="auth-form-panel" aria-label="Sign In Form">
            <div className="auth-form-header">
              <span className="auth-form-badge">
                <IconShield size={14} />
                Authorized Institutional Portal
              </span>
              <h2 className="auth-form-title">Welcome Back</h2>
              <p className="auth-form-subtitle">Sign in to NIELIT Bhubaneswar Smart Centre</p>
            </div>

            {activeBanner && (
              <div className="auth-alert auth-alert-error" role="alert">
                <IconAlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{activeBanner}</span>
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="auth-field">
                <label htmlFor="login-identifier" className="auth-label">
                  Email Address / Username
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon">
                    <IconUser size={17} />
                  </span>
                  <input
                    id="login-identifier"
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="Enter Username or Email ID"
                    value={identifier}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (fieldErrors.identifier) {
                        setFieldErrors((prev) => ({ ...prev, identifier: '' }));
                      }
                      if (serverError) setServerError('');
                    }}
                    className={`auth-input ${fieldErrors.identifier ? 'is-invalid' : ''}`}
                    aria-invalid={Boolean(fieldErrors.identifier)}
                    aria-describedby={fieldErrors.identifier ? 'identifier-error' : undefined}
                  />
                </div>
                {fieldErrors.identifier && (
                  <span id="identifier-error" className="auth-field-error">
                    {fieldErrors.identifier}
                  </span>
                )}
              </div>

              <div className="auth-field">
                <label htmlFor="login-password" className="auth-label">
                  Password
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon">
                    <IconLock size={17} />
                  </span>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({ ...prev, password: '' }));
                      }
                      if (serverError) setServerError('');
                    }}
                    className={`auth-input has-toggle ${fieldErrors.password ? 'is-invalid' : ''}`}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  />
                  <button
                    type="button"
                    className="auth-pw-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    disabled={isSubmitting}
                  >
                    {showPassword ? <IconEyeOff size={17} /> : <IconEye size={17} />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <span id="password-error" className="auth-field-error">
                    {fieldErrors.password}
                  </span>
                )}
              </div>

              <div className="auth-options-row">
                <label className="auth-checkbox-label">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={isSubmitting}
                  />
                  <span>Remember Me</span>
                </label>

                <Link to="/forgot-password" className="auth-link">
                  Forgot Password?
                </Link>
              </div>

              <button type="submit" className="auth-submit-btn" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <span className="auth-spinner" aria-hidden="true" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <IconArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            <div className="auth-footer-help">
              <div style={{ marginBottom: '0.45rem' }}>
                <span>New to NIELIT Smart Centre? </span>
                <Link to="/register" className="auth-link">
                  Create New Account
                </Link>
              </div>
              <span>Trouble accessing your account?</span>
              <a
                href={NIELIT_CONTACT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="auth-admin-link"
              >
                <span>Contact Us</span>
                <IconExternalLink size={14} />
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
