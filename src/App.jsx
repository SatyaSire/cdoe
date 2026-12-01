import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ProtectedRoute, RoleRoute, ApprovedStudentRoute, PublicOnlyRoute } from "@/components/routing/guards";
import AppLayout from "@/components/layout/AppLayout";
import { Spinner } from "@/components/common/States";
import { allRoutesForRole, ROLE_BASE } from "@/config/navigation";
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
import FacultyManagement from "@/pages/admin/FacultyManagement";
import FacultyCreate from "@/pages/admin/FacultyCreate";
import FacultyProfile from "@/pages/admin/FacultyProfile";
import {
  ProgrammesPage, AcademicYearsPage, BatchesPage, SemestersPage,
} from "@/pages/admin/AcademicConfiguration";
import {
  SubjectsPage, CompulsorySubjectsPage, ElectiveSubjectsPage, CreditConfigurationPage,
} from "@/pages/admin/SubjectCreditManagement";
import SyllabusManagement from "@/pages/admin/SyllabusManagement";
import FacultyAssignmentManagement from "@/pages/admin/FacultyAssignmentManagement";
import LectureManagement from "@/pages/admin/LectureManagement";
import LearningResources from "@/pages/resources/LearningResources";
import QuestionPaperManagement from "@/pages/examinations/QuestionPaperManagement";
import AcademicPortal from "@/pages/portal/AcademicPortal";
import PortalProfile from "@/pages/portal/PortalProfile";
import { ModulePlaceholder, NotFound } from "@/pages/common/Placeholders";

const DASHBOARDS = { student: StudentDashboard, super_admin: AdminDashboard, faculty: FacultyDashboard, representative: RepresentativeDashboard };
function pageFor(role, r) {
  if (r.dashboard) {
    const D = DASHBOARDS[role];
    return <D />;
  }
  if (role === "super_admin" && r.slug === "student-registrations") return <AdminRegistrations />;
  if (role === "super_admin" && r.slug === "pending-approvals") return <AdminRegistrations key="pending" defaultFilter="pending_verification" />;
  if (role === "super_admin" && r.slug === "faculty-management") return <FacultyManagement />;
  if (role === "super_admin" && r.slug === "faculty-assignments") return <FacultyAssignmentManagement />;
  if (role === "super_admin" && r.slug === "lecture-management") return <LectureManagement />;
  if (["super_admin", "faculty", "student"].includes(role) && r.slug === "learning-resources") return <LearningResources />;
  if (["super_admin", "faculty", "student"].includes(role) && r.slug === "question-papers") return <QuestionPaperManagement />;
  if (["super_admin", "faculty", "student"].includes(role) && r.slug === "lecture-schedule") return <LectureManagement initialTab="calendar" />;
  if (["super_admin", "faculty", "student"].includes(role) && r.slug === "lecture-history") return <LectureManagement initialTab="history" />;
  if (role === "student" && r.slug === "my-subjects") return <AcademicPortal />;
  if (role === "student" && r.slug === "syllabus-tracker") return <AcademicPortal initialTab="syllabus" />;
  if (role === "faculty" && r.slug === "assigned-subjects") return <AcademicPortal />;
  if (role === "faculty" && r.slug === "syllabus-coverage") return <AcademicPortal initialTab="syllabus" />;
  if (["student", "faculty"].includes(role) && r.slug === "my-profile") return <PortalProfile />;
  if (role === "super_admin" && r.slug === "programmes") return <ProgrammesPage />;
  if (role === "super_admin" && r.slug === "academic-years") return <AcademicYearsPage />;
  if (role === "super_admin" && r.slug === "batches") return <BatchesPage />;
  if (role === "super_admin" && r.slug === "semesters") return <SemestersPage />;
  if (role === "super_admin" && r.slug === "subjects") return <SubjectsPage />;
  if (role === "super_admin" && r.slug === "compulsory-subjects") return <CompulsorySubjectsPage />;
  if (role === "super_admin" && r.slug === "elective-subjects") return <ElectiveSubjectsPage />;
  if (role === "super_admin" && r.slug === "credit-configuration") return <CreditConfigurationPage />;
  if (role === "super_admin" && ["syllabus-management", "units-chapters-topics"].includes(r.slug)) return <SyllabusManagement />;
  return <ModulePlaceholder key={r.path} label={r.label} description={r.description} />;
}

function roleChildren(role) {
  const routes = allRoutesForRole(role);
  const wrap = (el) => (role === "student" ? <ApprovedStudentRoute>{el}</ApprovedStudentRoute> : el);
  const legacyResourceTabs = {
    super_admin: {
      "digital-library": "digital-library",
      "study-materials": "study-materials",
      "resource-categories": "categories",
      "mom-management": "study-materials",
    },
    faculty: {
      "study-materials": "study-materials",
      "mom-uploads": "my-uploads",
    },
    student: {
      "digital-library": "digital-library",
      "minutes-of-meeting": "study-materials",
      "saved-resources": "all",
    },
  }[role] || {};
  return <>
    {routes.map((r) => <Route key={r.slug} path={r.slug} element={wrap(pageFor(role, r))} />)}
    {Object.entries(legacyResourceTabs).map(([slug, tab]) => (
      <Route
        key={`legacy-resource-${slug}`}
        path={slug}
        element={wrap(<Navigate to={`${ROLE_BASE[role]}/learning-resources?tab=${tab}`} replace />)}
      />
    ))}
  </>;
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
              {role === "super_admin" && <Route path="faculty-management/new" element={<FacultyCreate />} />}
              {role === "super_admin" && <Route path="faculty-management/:facultyId" element={<FacultyProfile />} />}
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
