import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider, ProtectedRoute, useAuth } from './features/auth/AuthContext';
import PublicLayout from './layouts/PublicLayout';
import AdminLayout from './layouts/AdminLayout';
import HomePage from './features/home/HomePage';
import AuthPage from './features/auth/AuthPage';
import { CoursesPage, CoursePage } from './features/courses/Courses';
import ProfilePage from './features/profile/ProfilePage';
import {
  DashboardPage,
  AdminCoursesPage,
  AdminUsersPage,
  AuditPage,
} from './features/admin/AdminPages';
import './styles/global.css';
import AdminSchedules from './features/booking/AdminSchedules';
import AdminReservations from './features/booking/AdminReservations';
import CheckoutPage from './features/payments/CheckoutPage';
import { AdminPayments, PaymentPage } from './features/payments/Payments';
import { MyCourses, ClassroomPage } from './features/learning/Learning';
import AdminLearning from './features/learning/AdminLearning';

function NavigationEffects() {
  const { pathname, hash } = useLocation();
  const { loading } = useAuth();
  useEffect(() => {
    if (loading) return;
    if (!hash) window.scrollTo(0, 0);
    else document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, [pathname, hash, loading]);
  return null;
}
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <NavigationEffects />
        <Routes>
          <Route element={<PublicLayout />}>
            <Route
              path="mis-cursos"
              element={
                <ProtectedRoute>
                  <MyCourses />
                </ProtectedRoute>
              }
            />
            <Route
              path="mis-cursos/:courseId"
              element={
                <ProtectedRoute>
                  <ClassroomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="checkout/:id"
              element={
                <ProtectedRoute>
                  <CheckoutPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="pagos/:orderId"
              element={
                <ProtectedRoute>
                  <PaymentPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="pagos/:orderId/comprobante"
              element={
                <ProtectedRoute>
                  <PaymentPage receipt />
                </ProtectedRoute>
              }
            />
            <Route index element={<HomePage />} />
            <Route path="cursos" element={<CoursesPage />} />
            <Route path="cursos/:slug" element={<CoursePage />} />
            <Route
              path="mi-cuenta"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="*"
              element={
                <section className="container section-space">
                  <h1>Este camino todavía no existe.</h1>
                  <p>Vuelve al inicio para encontrar tu siguiente paso.</p>
                  <Link className="button button-primary" to="/">
                    Volver al inicio
                  </Link>
                </section>
              }
            />
          </Route>
          <Route path="login" element={<AuthPage key="login" mode="login" />} />
          <Route path="registro" element={<AuthPage key="signup" mode="signup" />} />
          <Route path="recuperar-contrasena" element={<AuthPage key="forgot" mode="forgot" />} />
          <Route path="restablecer-contrasena" element={<AuthPage key="reset" mode="reset" />} />
          <Route
            path="admin"
            element={
              <ProtectedRoute roles={['admin', 'superadmin']}>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="cursos" element={<AdminCoursesPage />} />
            <Route path="contenido" element={<AdminLearning />} />
            <Route path="horarios" element={<AdminSchedules />} />
            <Route path="reservas" element={<AdminReservations />} />
            <Route path="pagos" element={<AdminPayments />} />
            <Route
              path="usuarios"
              element={
                <ProtectedRoute roles={['superadmin']}>
                  <AdminUsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="bitacora"
              element={
                <ProtectedRoute roles={['superadmin']}>
                  <AuditPage />
                </ProtectedRoute>
              }
            />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
