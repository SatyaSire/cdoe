import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Spinner } from "@/components/common/States";
import { homePathForRole, safeRedirect } from "@/config/roleMeta";

/** Requires any authenticated user. Preserves intended destination. */
export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner full label="Verifying your session" />;
  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  return children;
}

/** Requires the active workspace/role to be one of `roles`. */
export function RoleRoute({ roles, children }) {
  const { user, loading, activeRole } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner full label="Verifying your session" />;
  if (!user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  if (!roles.includes(activeRole)) {
    return <Navigate to="/access-denied" replace />;
  }
  return children;
}

/** Student academic area gate — approved students only; others go to status. */
export function ApprovedStudentRoute({ children }) {
  const { user, activeRole } = useAuth();
  if (activeRole === "student" && user?.status !== "approved") {
    return <Navigate to="/student/status" replace />;
  }
  return children;
}

/** If already logged in, bounce away from public auth pages. */
export function PublicOnlyRoute({ children }) {
  const { user, loading, activeRole } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner full label="Loading" />;
  if (user) {
    const params = new URLSearchParams(location.search);
    const target = safeRedirect(params.get("redirect"), homePathForRole(activeRole));
    return <Navigate to={target} replace />;
  }
  return children;
}
