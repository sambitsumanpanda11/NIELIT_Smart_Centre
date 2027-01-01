import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/authContextStore';

export default function ProtectedRoute({ children, allowedRoles = null }) {
  const { user, isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div className="auth-splash-screen" role="status" aria-live="polite">
        <div className="auth-splash-spinner" />
        <p style={{ margin: 0, fontWeight: 600, fontSize: '0.95rem' }}>
          Verifying NIELIT Smart Centre session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    const userRole = (user?.role || '').toLowerCase();
    const permitted = allowedRoles.some((r) => r.toLowerCase() === userRole);
    if (!permitted) {
      return <Navigate to="/unauthorized" replace state={{ attemptedPath: location.pathname }} />;
    }
  }

  return children;
}
