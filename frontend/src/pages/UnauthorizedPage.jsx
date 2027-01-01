import { Link, useLocation, useNavigate } from 'react-router-dom';
import nielitLogo from '../assets/logo1.jpg';
import { useAuth } from '../context/authContextStore';
import { IconArrowLeft, IconLogOut, IconShield } from '../components/Icons';
import './AuthPages.css';

export default function UnauthorizedPage() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const attemptedPath = location.state?.attemptedPath;

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="auth-page-shell">
      <div className="auth-single-card">
        <div className="auth-single-logo-row">
          <img src={nielitLogo} alt="NIELIT Logo" />
        </div>

        <div className="auth-status-icon-box danger">
          <IconShield size={28} />
        </div>

        <h1 className="auth-form-title" style={{ fontSize: '1.5rem' }}>
          Unauthorized Access (403)
        </h1>
        <p className="auth-form-subtitle" style={{ marginBottom: '1rem' }}>
          You do not have permission to view this section
          {attemptedPath ? ` (${attemptedPath})` : ''}. Administrative privileges are required for
          system configuration and resource write operations.
        </p>

        {isAuthenticated && user && (
          <div className="auth-alert auth-alert-info">
            <span>
              Signed in as <strong>{user.full_name}</strong> ({user.role})
            </span>
          </div>
        )}

        <div className="auth-actions-row">
          <Link
            to={isAuthenticated ? '/dashboard' : '/login'}
            className="auth-submit-btn"
            style={{ flex: 1, textDecoration: 'none' }}
          >
            <IconArrowLeft size={16} />
            <span>{isAuthenticated ? 'Back to Dashboard' : 'Go to Sign In'}</span>
          </Link>

          {isAuthenticated && (
            <button type="button" className="auth-secondary-btn" onClick={handleLogout}>
              <IconLogOut size={16} />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
