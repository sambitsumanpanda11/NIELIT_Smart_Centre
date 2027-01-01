import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import nielitLogo from '../assets/logo1.jpg';
import NielitOfficialBanner from '../components/NielitOfficialBanner';
import { API_BASE } from '../utils/apiClient';
import { useAuth } from '../context/authContextStore';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconInfo,
  IconLock,
  IconMail,
  IconPhone,
  IconRotate,
  IconShield,
  IconUser,
  IconUserPlus,
} from '../components/Icons';
import './AuthPages.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,40}$/;

const DEPARTMENTS = [
  'Computer Science & AI',
  'Web & Full-Stack Engineering',
  'Internet of Things (IoT)',
  'VLSI & Embedded Systems',
  'Cyber Security & Networking',
  'Data Science & Analytics',
  'Academic Coordination',
  'Centre Administration',
  'Other',
];

const INITIAL_FORM = {
  full_name: '',
  email: '',
  mobile_number: '',
  gender: '',
  employee_or_student_id: '',
  username: '',
  password: '',
  confirm_password: '',
  role: '',
  department: '',
  designation_or_course: '',
};

function getPasswordStrength(pw) {
  if (!pw) return { score: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  const label = score <= 1 ? 'Weak' : score <= 3 ? 'Moderate' : 'Strong';
  return { score, label };
}

export default function RegisterPage() {
  const { isAuthenticated, isInitializing } = useAuth();
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successResult, setSuccessResult] = useState(null);

  // Pre-registration Email OTP states (validated BEFORE final form submission)
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [otpNotice, setOtpNotice] = useState('');
  const [otpResendCooldown, setOtpResendCooldown] = useState(0);

  useEffect(() => {
    if (otpResendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setOtpResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpResendCooldown]);

  if (!isInitializing && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError) setServerError('');
  };

  const validate = () => {
    const next = {};
    const nameClean = form.full_name.trim();
    const emailClean = form.email.trim();
    const mobileDigits = form.mobile_number.replace(/[\s\-()+]/g, '');
    const empIdClean = form.employee_or_student_id.trim();
    const userClean = form.username.trim();
    const deptClean = form.department.trim();
    const desigClean = form.designation_or_course.trim();

    if (!nameClean || nameClean.length < 2) {
      next.full_name = 'Full Name is required (minimum 2 characters).';
    }
    if (!emailClean) {
      next.email = 'Email Address is required.';
    } else if (!EMAIL_PATTERN.test(emailClean)) {
      next.email = 'Enter a valid email address.';
    }
    if (!form.mobile_number.trim()) {
      next.mobile_number = 'Mobile Number is required.';
    } else if (!/^\d{10,15}$/.test(mobileDigits)) {
      next.mobile_number = 'Mobile Number must contain 10 to 15 digits.';
    }
    if (!form.gender) {
      next.gender = 'Gender selection is required.';
    }
    if (!empIdClean) {
      next.employee_or_student_id = 'Employee ID is required.';
    } else if (empIdClean.length < 2) {
      next.employee_or_student_id = 'Employee ID must be at least 2 characters.';
    }

    if (!userClean) {
      next.username = 'Username is required.';
    } else if (!USERNAME_PATTERN.test(userClean)) {
      next.username = '3–40 chars (letters, numbers, dots, underscores, or hyphens).';
    }

    if (!form.password) {
      next.password = 'Password is required.';
    } else if (
      form.password.length < 8 ||
      !/[A-Z]/.test(form.password) ||
      !/[a-z]/.test(form.password) ||
      !/[0-9]/.test(form.password) ||
      !/[^A-Za-z0-9]/.test(form.password)
    ) {
      next.password =
        'Must be 8+ chars with uppercase, lowercase, number, and special character.';
    }

    if (!form.confirm_password) {
      next.confirm_password = 'Confirm Password is required.';
    } else if (form.password !== form.confirm_password) {
      next.confirm_password = 'Passwords do not match.';
    }

    if (!['Faculty', 'Staff'].includes(form.role)) {
      next.role = 'Please select Staff or Faculty.';
    }
    if (!deptClean) {
      next.department = 'Department is required.';
    }
    if (!desigClean || desigClean.length < 2) {
      next.designation_or_course = 'Designation is required.';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleReset = () => {
    setForm(INITIAL_FORM);
    setErrors({});
    setServerError('');
    setOtpStep(false);
    setOtpCode('');
    setOtpError('');
    setOtpNotice('');
    setOtpResendCooldown(0);
  };

  const buildRegistrationPayload = (otpToken = null) => {
    const payload = {
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      mobile_number: form.mobile_number.trim(),
      gender: form.gender,
      employee_or_student_id: form.employee_or_student_id.trim(),
      username: form.username.trim(),
      password: form.password,
      confirm_password: form.confirm_password,
      role: form.role,
      department: form.department.trim(),
      designation_or_course: form.designation_or_course.trim(),
    };
    if (otpToken) {
      payload.email_otp_token = otpToken;
    }
    return payload;
  };

  const submitFinalRegistration = async (otpToken = null) => {
    const payload = buildRegistrationPayload(otpToken);
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      let msg = 'Registration could not be completed.';
      if (typeof data?.detail === 'string') {
        msg = data.detail;
        if (msg.toLowerCase().includes('email')) {
          setErrors((p) => ({ ...p, email: msg }));
        } else if (msg.toLowerCase().includes('username')) {
          setErrors((p) => ({ ...p, username: msg }));
        } else if (msg.toLowerCase().includes('employee')) {
          setErrors((p) => ({ ...p, employee_or_student_id: msg }));
        }
      } else if (Array.isArray(data?.detail)) {
        msg = data.detail.map((d) => d.msg).join(' ');
      }
      if (otpStep) {
        setOtpError(msg);
      } else {
        setServerError(msg);
      }
      return false;
    }

    setOtpStep(false);
    setSuccessResult(data);
    return true;
  };

  const requestPreRegistrationOtp = async () => {
    const res = await fetch(`${API_BASE}/auth/register/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: form.email.trim(),
        full_name: form.full_name.trim(),
        username: form.username.trim(),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof data?.detail === 'string'
        ? data.detail
        : 'Unable to send email verification OTP.';
      if (msg.toLowerCase().includes('email')) {
        setErrors((p) => ({ ...p, email: msg }));
      } else if (msg.toLowerCase().includes('username')) {
        setErrors((p) => ({ ...p, username: msg }));
      }
      if (otpStep) {
        setOtpError(msg);
      } else {
        setServerError(msg);
      }
      return null;
    }
    return data;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setServerError('');

    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const otpRes = await requestPreRegistrationOtp();
      if (!otpRes) return;

      if (otpRes.otp_required === false) {
        await submitFinalRegistration(null);
        return;
      }

      setOtpStep(true);
      setOtpCode('');
      setOtpError('');
      setOtpNotice(
        otpRes.message ||
        `A 6-digit verification OTP has been sent to ${form.email.trim()}.`
      );
      setOtpResendCooldown(60);
    } catch {
      setServerError(
        'Unable to connect to the registration server. Verify the backend is running.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtpAndSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpError('Please enter the 6-digit numeric OTP sent to your email.');
      return;
    }

    setOtpError('');
    setIsSubmitting(true);
    try {
      const verifyRes = await fetch(`${API_BASE}/auth/register/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email.trim(),
          otp: cleanOtp,
        }),
      });
      const verifyData = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok) {
        setOtpError(
          typeof verifyData?.detail === 'string'
            ? verifyData.detail
            : 'Invalid or expired verification code.'
        );
        return;
      }

      await submitFinalRegistration(verifyData.verification_token);
    } catch {
      setOtpError(
        'Unable to connect to the server while validating your OTP. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (isSubmitting || otpResendCooldown > 0) return;
    setOtpError('');
    setIsSubmitting(true);
    try {
      const otpRes = await requestPreRegistrationOtp();
      if (otpRes?.sent) {
        setOtpNotice(otpRes.message || `New OTP sent to ${form.email.trim()}.`);
        setOtpResendCooldown(60);
      }
    } catch {
      setOtpError('Network error while resending OTP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pwStrength = getPasswordStrength(form.password);

  if (successResult) {
    return (
      <div className="auth-page-shell">
        <div className="auth-single-card" style={{ maxWidth: '540px' }}>
          <div className="auth-single-logo-row">
            <img src={nielitLogo} alt="NIELIT Bhubaneswar Logo" />
          </div>
          <div className="auth-status-icon-box success">
            <IconCheck size={28} />
          </div>
          <h1 className="auth-form-title" style={{ fontSize: '1.5rem' }}>
            Registration Submitted
          </h1>
          <p className="auth-form-subtitle" style={{ marginBottom: '1.15rem' }}>
            {successResult.message}
          </p>

          <div className="auth-alert auth-alert-info">
            <IconInfo size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <div>
                <strong>Applicant:</strong> {successResult.user?.full_name} (@
                {successResult.user?.username})
              </div>
              <div>
                <strong>Employee ID:</strong> {successResult.user?.employee_or_student_id} |{' '}
                <strong>Requested Role:</strong> {successResult.user?.requested_role}
              </div>
              <div>
                <strong>Status:</strong> {successResult.account_status}
              </div>
              {successResult.email_verification_sent && (
                <div style={{ marginTop: '0.3rem' }}>
                  A registration request confirmation email was sent to{' '}
                  <strong>{successResult.user?.email}</strong>.
                </div>
              )}
            </div>
          </div>

          <div className="auth-actions-row">
            <Link
              to="/login"
              className="auth-submit-btn"
              style={{ flex: 1, textDecoration: 'none' }}
            >
              <IconArrowLeft size={16} />
              <span>Return to Login</span>
            </Link>
            <button
              type="button"
              className="auth-secondary-btn"
              onClick={() => {
                setSuccessResult(null);
                handleReset();
              }}
            >
              <span>Register Another User</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (otpStep) {
    return (
      <div className="auth-page-shell">
        <div className="auth-single-frame">
          <NielitOfficialBanner compact />

          <div className="auth-single-body">
            <div className="auth-status-icon-box navy">
              <IconMail size={26} />
            </div>

            <h1 className="auth-form-title" style={{ fontSize: '1.45rem' }}>
              Verify Email Before Submitting
            </h1>
            <p className="auth-form-subtitle" style={{ marginBottom: '1.15rem' }}>
              Enter the 6-digit verification OTP sent to <strong>{form.email.trim()}</strong>.
              Your {form.role} registration request will be submitted once the OTP is validated.
            </p>

            {otpNotice && (
              <div className="auth-alert auth-alert-info" role="status" style={{ marginBottom: '1rem' }}>
                <IconInfo size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{otpNotice}</span>
              </div>
            )}

            {otpError && (
              <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: '1rem' }}>
                <IconAlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{otpError}</span>
              </div>
            )}

            <form className="auth-form" onSubmit={handleVerifyOtpAndSubmit} noValidate>
              <div className="auth-field">
                <label htmlFor="reg-otp-input" className="auth-label">
                  6-Digit Email Verification OTP *
                </label>
                <input
                  id="reg-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="Enter 6-digit OTP"
                  value={otpCode}
                  disabled={isSubmitting}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setOtpCode(digitsOnly);
                    if (otpError) setOtpError('');
                  }}
                  className={`auth-input-plain ${otpError ? 'is-invalid' : ''}`}
                  style={{
                    fontSize: '1.2rem',
                    fontWeight: 700,
                    letterSpacing: '0.35em',
                    textAlign: 'center',
                  }}
                />
              </div>

              <button type="submit" className="auth-submit-btn" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <span className="auth-spinner" aria-hidden="true" />
                    <span>Validating OTP &amp; Submitting...</span>
                  </>
                ) : (
                  <>
                    <IconCheck size={17} />
                    <span>Verify OTP &amp; Submit Registration</span>
                  </>
                )}
              </button>
            </form>

            <div className="auth-actions-row" style={{ marginTop: '1rem' }}>
              <button
                type="button"
                className="auth-secondary-btn"
                style={{ flex: 1 }}
                onClick={handleResendOtp}
                disabled={isSubmitting || otpResendCooldown > 0}
              >
                <IconRotate size={15} />
                <span>
                  {otpResendCooldown > 0 ? `Resend OTP (${otpResendCooldown}s)` : 'Resend OTP'}
                </span>
              </button>

              <button
                type="button"
                className="auth-secondary-btn"
                style={{ flex: 1 }}
                disabled={isSubmitting}
                onClick={() => {
                  setOtpStep(false);
                  setOtpError('');
                }}
              >
                <IconArrowLeft size={15} />
                <span>Edit Form / Email</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page-shell">
      <div className="reg-card">
        <NielitOfficialBanner />

        <div className="reg-header-banner">
          <div className="reg-header-brand">
            <div>
              <h1 className="reg-header-title">Create New Account</h1>
              <p className="reg-header-subtitle">
                Register to access the NIELIT Smart Centre Management System.
              </p>
            </div>
          </div>

          <Link to="/login" className="auth-secondary-btn reg-back-login-btn">
            <IconArrowLeft size={15} className="reg-back-login-icon" />
            <span>Back to Login</span>
          </Link>
        </div>

        <div className="reg-body">
          <div className="auth-alert auth-alert-info" role="note">
            <IconShield size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              All new Staff and Faculty registrations begin as <strong>Pending</strong> until reviewed
              and approved by a NIELIT Administrator. Public registration cannot create
              Administrator accounts.
            </span>
          </div>

          {serverError && (
            <div className="auth-alert auth-alert-error" role="alert">
              <IconAlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            {/* Section 1: Personal Information */}
            <div className="reg-section">
              <h2 className="reg-section-title">
                <span className="reg-section-badge">1</span>
                <span>Personal Information</span>
              </h2>
              <div className="reg-grid">
                <div className="auth-field">
                  <label htmlFor="reg-fullname" className="auth-label">
                    Full Name *
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">
                      <IconUser size={16} />
                    </span>
                    <input
                      id="reg-fullname"
                      type="text"
                      placeholder="Enter your full name"
                      value={form.full_name}
                      disabled={isSubmitting}
                      onChange={(e) => setField('full_name', e.target.value)}
                      className={`auth-input ${errors.full_name ? 'is-invalid' : ''}`}
                    />
                  </div>
                  {errors.full_name && <span className="auth-field-error">{errors.full_name}</span>}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-email" className="auth-label">
                    Email Address *
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">
                      <IconMail size={16} />
                    </span>
                    <input
                      id="reg-email"
                      type="email"
                      placeholder="Enter your email address"
                      value={form.email}
                      disabled={isSubmitting}
                      onChange={(e) => setField('email', e.target.value)}
                      className={`auth-input ${errors.email ? 'is-invalid' : ''}`}
                    />
                  </div>
                  {errors.email && <span className="auth-field-error">{errors.email}</span>}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-mobile" className="auth-label">
                    Mobile Number *
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">
                      <IconPhone size={16} />
                    </span>
                    <input
                      id="reg-mobile"
                      type="tel"
                      placeholder="Enter your mobile number"
                      value={form.mobile_number}
                      disabled={isSubmitting}
                      onChange={(e) => setField('mobile_number', e.target.value)}
                      className={`auth-input ${errors.mobile_number ? 'is-invalid' : ''}`}
                    />
                  </div>
                  {errors.mobile_number && (
                    <span className="auth-field-error">{errors.mobile_number}</span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-gender" className="auth-label">
                    Gender *
                  </label>
                  <select
                    id="reg-gender"
                    value={form.gender}
                    disabled={isSubmitting}
                    onChange={(e) => setField('gender', e.target.value)}
                    className={`auth-input-plain ${errors.gender ? 'is-invalid' : ''}`}
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                  {errors.gender && <span className="auth-field-error">{errors.gender}</span>}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-empid" className="auth-label">
                    Employee ID *
                  </label>
                  <input
                    id="reg-empid"
                    name="employee_or_student_id"
                    type="text"
                    required
                    placeholder="Enter your Employee ID"
                    value={form.employee_or_student_id}
                    disabled={isSubmitting}
                    onChange={(e) => setField('employee_or_student_id', e.target.value)}
                    className={`auth-input-plain ${errors.employee_or_student_id ? 'is-invalid' : ''
                      }`}
                    aria-invalid={Boolean(errors.employee_or_student_id)}
                    aria-describedby={errors.employee_or_student_id ? 'reg-empid-error' : undefined}
                  />
                  {errors.employee_or_student_id && (
                    <span id="reg-empid-error" className="auth-field-error">
                      {errors.employee_or_student_id}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Section 2: Account Information */}
            <div className="reg-section">
              <h2 className="reg-section-title">
                <span className="reg-section-badge">2</span>
                <span>Account Information</span>
              </h2>
              <div className="reg-grid">
                <div className="auth-field">
                  <label htmlFor="reg-username" className="auth-label">
                    Username *
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">
                      <IconUser size={16} />
                    </span>
                    <input
                      id="reg-username"
                      type="text"
                      placeholder="Enter your username"
                      value={form.username}
                      disabled={isSubmitting}
                      onChange={(e) => setField('username', e.target.value)}
                      className={`auth-input ${errors.username ? 'is-invalid' : ''}`}
                    />
                  </div>
                  {errors.username && <span className="auth-field-error">{errors.username}</span>}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-role" className="auth-label">
                    User Role *
                  </label>
                  <select
                    id="reg-role"
                    value={form.role}
                    disabled={isSubmitting}
                    onChange={(e) => setField('role', e.target.value)}
                    className={`auth-input-plain ${errors.role ? 'is-invalid' : ''}`}
                  >
                    <option value="">Select Role</option>
                    <option value="Faculty">Faculty (Requires Admin Approval)</option>
                    <option value="Staff">Staff (Requires Admin Approval)</option>
                  </select>
                  <span className="reg-role-note">
                    {form.role
                      ? `${form.role} accounts require Administrator verification before activation.`
                      : 'Account requires Admin Approval'}
                  </span>
                  {errors.role && <span className="auth-field-error">{errors.role}</span>}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-password" className="auth-label">
                    Password *
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">
                      <IconLock size={16} />
                    </span>
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="8+ chars (Aa1@)"
                      value={form.password}
                      disabled={isSubmitting}
                      onChange={(e) => setField('password', e.target.value)}
                      className={`auth-input has-toggle ${errors.password ? 'is-invalid' : ''}`}
                    />
                    <button
                      type="button"
                      className="auth-pw-toggle"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                    </button>
                  </div>
                  {form.password && (
                    <div className="reg-pw-meter" aria-label={`Password strength: ${pwStrength.label}`}>
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className={`reg-pw-bar ${pwStrength.score >= step
                            ? pwStrength.score <= 1
                              ? 'weak'
                              : pwStrength.score <= 3
                                ? 'fair'
                                : 'strong'
                            : ''
                            }`}
                        />
                      ))}
                      <span style={{ fontSize: '0.73rem', fontWeight: 600, color: '#475569' }}>
                        {pwStrength.label}
                      </span>
                    </div>
                  )}
                  {errors.password && <span className="auth-field-error">{errors.password}</span>}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-confirm" className="auth-label">
                    Confirm Password *
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon">
                      <IconLock size={16} />
                    </span>
                    <input
                      id="reg-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      placeholder="Re-enter password"
                      value={form.confirm_password}
                      disabled={isSubmitting}
                      onChange={(e) => setField('confirm_password', e.target.value)}
                      className={`auth-input has-toggle ${errors.confirm_password ? 'is-invalid' : ''
                        }`}
                    />
                    <button
                      type="button"
                      className="auth-pw-toggle"
                      onClick={() => setShowConfirm((p) => !p)}
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirm ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                    </button>
                  </div>
                  {errors.confirm_password && (
                    <span className="auth-field-error">{errors.confirm_password}</span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-dept" className="auth-label">
                    Department *
                  </label>
                  <select
                    id="reg-dept"
                    value={form.department}
                    disabled={isSubmitting}
                    onChange={(e) => setField('department', e.target.value)}
                    className={`auth-input-plain ${errors.department ? 'is-invalid' : ''}`}
                  >
                    <option value="">Select Department</option>
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                  {errors.department && (
                    <span className="auth-field-error">{errors.department}</span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-desig" className="auth-label">
                    Designation *
                  </label>
                  <input
                    id="reg-desig"
                    type="text"
                    placeholder="Enter your designation"
                    value={form.designation_or_course}
                    disabled={isSubmitting}
                    onChange={(e) => setField('designation_or_course', e.target.value)}
                    className={`auth-input-plain ${errors.designation_or_course ? 'is-invalid' : ''
                      }`}
                  />
                  {errors.designation_or_course && (
                    <span className="auth-field-error">{errors.designation_or_course}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Form Actions */}
            <div className="reg-actions-bar">
              <div className="reg-actions-left">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={isSubmitting}
                  className="auth-secondary-btn"
                >
                  <IconRotate size={15} />
                  <span>Reset Form</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="auth-submit-btn"
                style={{ width: 'auto', minWidth: '210px', padding: '0 1.5rem' }}
              >
                {isSubmitting ? (
                  <>
                    <span className="auth-spinner" aria-hidden="true" />
                    <span>Creating Account...</span>
                  </>
                ) : (
                  <>
                    <IconUserPlus size={17} />
                    <span>Create Account</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
