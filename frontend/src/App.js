import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ProtectedRoute, RoleRoute, ApprovedStudentRoute, PublicOnlyRoute } from "@/components/routing/guards";
import AppLayout from "@/components/layout/AppLayout";
import { Spinner } from "@/components/common/States";
import { routesForRole, ROLE_BASE } from "@/config/navigation";
import { homePathForRole } from "@/config/roleMeta";
import Login from "@/pages/auth/Login";
import Register from "@/pages/auth/Register";
import ForgotPassword from "@/pages/auth/ForgotPassword";
import ResetPassword from "@/pages/auth/ResetPassword";
import { RegistrationSubmitted, AccountSuspended, AccessDenied, SessionExpired } from "@/pages/auth/StatusPages";
import StudentDashboard from "@/pages/dashboards/StudentDashboard";
import { AdminDashboard, FacultyDashboard, RepresentativeDashboard } from "@/pages/dashboards/RoleDashboards";
import StudentStatus from "@/pages/student/StudentStatus";
import AdminRegistrations from "@/pages/admin/AdminRegistrations";
import { ModulePlaceholder, NotFound } from "@/pages/common/Placeholders";

const DASHBOARDS = { student: StudentDashboard, super_admin: AdminDashboard, faculty: FacultyDashboard, representative: RepresentativeDashboard };
const EXTRA = [["notifications", "Notification Preferences"], ["help-and-support", "Help & Support"], ["my-profile", "My Profile"], ["settings", "Settings"]];

function pageFor(role, r) {
  if (r.dashboard) {
    const D = DASHBOARDS[role];
    return <D />;
  }
  if (role === "super_admin" && r.slug === "student-registrations") return <AdminRegistrations />;
  if (role === "super_admin" && r.slug === "pending-approvals") return <AdminRegistrations key="pending" defaultFilter="pending_verification" />;
  return <ModulePlaceholder key={r.path} label={r.label} description={r.description} />;
}

function roleChildren(role) {
  const routes = routesForRole(role);
  const slugs = new Set(routes.map((r) => r.slug));
  const extras = EXTRA.filter(([s]) => !slugs.has(s)).map(([slug, label]) => ({ slug, label, description: `${label} will be available in a later development phase.` }));
  const wrap = (el) => (role === "student" ? <ApprovedStudentRoute>{el}</ApprovedStudentRoute> : el);
  return [...routes, ...extras].map((r) => <Route key={r.slug} path={r.slug} element={wrap(pageFor(role, r))} />);
}

function RootRedirect() {
  const { user, loading, activeRole } = useAuth();
  if (loading) return <Spinner full />;
  if (!user) return <Navigate to="/login" replace />;
  if (activeRole === "student" && user.status !== "approved") return <Navigate to="/student/status" replace />;
  return <Navigate to={homePathForRole(activeRole)} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />
          <Route path="/register" element={<PublicOnlyRoute><Register /></PublicOnlyRoute>} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/registration-submitted" element={<RegistrationSubmitted />} />
          <Route path="/account/suspended" element={<AccountSuspended />} />
          <Route path="/access-denied" element={<AccessDenied />} />
          <Route path="/session-expired" element={<SessionExpired />} />
          {Object.entries(ROLE_BASE).map(([role, base]) => (
            <Route key={role} path={base} element={<ProtectedRoute><RoleRoute roles={[role]}><AppLayout /></RoleRoute></ProtectedRoute>}>
              <Route index element={<Navigate to="dashboard" replace />} />
              {role === "student" && <Route path="status" element={<StudentStatus />} />}
              {roleChildren(role)}
              <Route path="*" element={<ModulePlaceholder label="Page not found" description="This page does not exist in your workspace." />} />
            </Route>
          ))}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
      <Toaster position="top-right" richColors />
    </AuthProvider>
  );
}
