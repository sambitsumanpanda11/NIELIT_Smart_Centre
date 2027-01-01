import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import DemoModeBanner from './components/DemoModeBanner';

const SmartCentreDashboard = lazy(() => import('./components/SmartCentreDashboard'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));
const UnauthorizedPage = lazy(() => import('./pages/UnauthorizedPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function RouteLoader() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', color: '#334155', fontSize: '0.95rem', fontWeight: 600 }}>
      Loading NIELIT Smart Centre...
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <DemoModeBanner />
        <Suspense fallback={<RouteLoader />}>
          <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['Administrator', 'Faculty', 'Staff']}>
                <SmartCentreDashboard initialTab="dashboard" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/analytics"
            element={
              <ProtectedRoute allowedRoles={['Administrator', 'Faculty', 'Staff']}>
                <SmartCentreDashboard initialTab="analytics" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/digital-twin"
            element={
              <ProtectedRoute allowedRoles={['Administrator', 'Faculty', 'Staff']}>
                <SmartCentreDashboard initialTab="digital-twin" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/digital-twin/:roomCode"
            element={
              <ProtectedRoute allowedRoles={['Administrator', 'Faculty', 'Staff']}>
                <SmartCentreDashboard initialTab="digital-twin" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/simulation"
            element={
              <ProtectedRoute allowedRoles={['Administrator']}>
                <SmartCentreDashboard initialTab="simulation" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/registry"
            element={
              <ProtectedRoute allowedRoles={['Administrator']}>
                <SmartCentreDashboard initialTab="registry" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/equipment"
            element={
              <ProtectedRoute allowedRoles={['Administrator']}>
                <SmartCentreDashboard initialTab="registry" initialSubTab="equipment" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/users"
            element={
              <ProtectedRoute allowedRoles={['Administrator']}>
                <SmartCentreDashboard initialTab="users" />
              </ProtectedRoute>
            }
          />

          {/* Alias redirects to single canonical URLs */}
          <Route path="/admin/management" element={<Navigate to="/registry" replace />} />
          <Route path="/admin/users" element={<Navigate to="/users" replace />} />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
