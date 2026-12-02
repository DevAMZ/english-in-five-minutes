import { ActionLink } from './components/ui';
import React, { lazy, Suspense } from 'react';
import AppTheme from './theme';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider, ProtectedRoute, useAuth } from './features/auth/AuthContext';
import PublicLayout from './layouts/PublicLayout';
import AdminLayout from './layouts/AdminLayout';
const HomePage = lazy(() => import('./features/home/HomePage'));
const AuthPage = lazy(() => import('./features/auth/AuthPage'));
const CoursesPage = lazy(() =>
  import('./features/courses/Courses').then((module) => ({ default: module.CoursesPage })),
);
const CoursePage = lazy(() =>
  import('./features/courses/Courses').then((module) => ({ default: module.CoursePage })),
);
const ProfilePage = lazy(() => import('./features/profile/ProfilePage'));
const DashboardPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.DashboardPage })),
);
const AdminCoursesPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminCoursesPage })),
);
const AdminUsersPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminUsersPage })),
);
const AuditPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AuditPage })),
);
import './styles/global.css';
import './styles/mui.css';
import './styles/responsive.css';
import './styles/assessments.css';
import './styles/documents.css';
const AdminSchedules = lazy(() => import('./features/booking/AdminSchedules'));
const AdminReservations = lazy(() => import('./features/booking/AdminReservations'));
const CheckoutPage = lazy(() => import('./features/payments/CheckoutPage'));
const AdminPayments = lazy(() =>
  import('./features/payments/Payments').then((module) => ({ default: module.AdminPayments })),
);
const PaymentPage = lazy(() =>
  import('./features/payments/Payments').then((module) => ({ default: module.PaymentPage })),
);
const MyCourses = lazy(() =>
  import('./features/learning/Learning').then((module) => ({ default: module.MyCourses })),
);
const ClassroomPage = lazy(() =>
  import('./features/learning/Learning').then((module) => ({ default: module.ClassroomPage })),
);
const AdminLearning = lazy(() => import('./features/learning/AdminLearning'));
const AdminAssessments = lazy(() => import('./features/assessments/AdminAssessments'));
const AssessmentPage = lazy(() => import('./features/assessments/Assessments'));
const CertificatePage = lazy(() =>
  import('./features/documents/Documents').then((m) => ({ default: m.CertificatePage })),
);
const VerifyCertificatePage = lazy(() =>
  import('./features/documents/Documents').then((m) => ({ default: m.VerifyCertificatePage })),
);
const AdminCertificates = lazy(() =>
  import('./features/documents/Documents').then((m) => ({ default: m.AdminCertificates })),
);
function NavigationEffects() {
  const { pathname, hash } = useLocation();
  const { loading } = useAuth();
  useEffect(() => {
    if (loading) return;
    if (!hash) window.scrollTo(0, 0);
    else
      document.getElementById(hash.slice(1))?.scrollIntoView({
        behavior: 'smooth',
      });
  }, [pathname, hash, loading]);
  return null;
}
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppTheme>
      <BrowserRouter>
        <AuthProvider>
          <NavigationEffects />
          <Suspense
            fallback={
              <div className="resource-state" role="status">
                Cargando tu siguiente paso…
              </div>
            }
          >
            <Routes>
              <Route element={<PublicLayout />}>
                <Route
                  path="constancias/:folio"
                  element={
                    <ProtectedRoute>
                      <CertificatePage />
                    </ProtectedRoute>
                  }
                />
                <Route path="verificar-constancia/:folio" element={<VerifyCertificatePage />} />
                <Route
                  path="mis-cursos/:courseId/evaluacion"
                  element={
                    <ProtectedRoute>
                      <AssessmentPage />
                    </ProtectedRoute>
                  }
                />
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
                      <ActionLink className="button button-primary" to="/">
                        Volver al inicio
                      </ActionLink>
                    </section>
                  }
                />
              </Route>
              <Route path="login" element={<AuthPage key="login" mode="login" />} />
              <Route path="registro" element={<AuthPage key="signup" mode="signup" />} />
              <Route
                path="recuperar-contrasena"
                element={<AuthPage key="forgot" mode="forgot" />}
              />
              <Route
                path="restablecer-contrasena"
                element={<AuthPage key="reset" mode="reset" />}
              />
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
                <Route path="evaluaciones" element={<AdminAssessments />} />
                <Route path="constancias" element={<AdminCertificates />} />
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
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </AppTheme>
  </React.StrictMode>,
);
