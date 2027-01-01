import { Link } from 'react-router-dom';
import nielitLogo from '../assets/logo1.jpg';
import { useAuth } from '../context/authContextStore';
import { IconAlertCircle, IconArrowLeft } from '../components/Icons';
import './AuthPages.css';

export default function NotFoundPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="auth-page-shell">
      <div className="auth-single-card">
        <div className="auth-single-logo-row">
          <img src={nielitLogo} alt="NIELIT Logo" />
        </div>

        <div className="auth-status-icon-box navy">
          <IconAlertCircle size={28} />
        </div>

        <h1 className="auth-form-title" style={{ fontSize: '1.55rem' }}>
          404 — Page Not Found
        </h1>
        <p className="auth-form-subtitle" style={{ marginBottom: '1.4rem' }}>
          The page or route you requested does not exist within the NIELIT Smart Centre
          platform.
        </p>

        <Link
          to={isAuthenticated ? '/dashboard' : '/login'}
          className="auth-submit-btn"
          style={{ textDecoration: 'none' }}
        >
          <IconArrowLeft size={16} />
          <span>{isAuthenticated ? 'Return to Dashboard' : 'Return to Sign In'}</span>
        </Link>
      </div>
    </div>
  );
}
