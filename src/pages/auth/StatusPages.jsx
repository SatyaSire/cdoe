import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MailCheck, ShieldAlert, Lock, Clock } from "lucide-react";
import { StatusScreen } from "@/components/common/StatusScreen";
import { useAuth } from "@/lib/auth";
import { homePathForRole } from "@/config/roleMeta";

export function RegistrationSubmitted() {
  const { state } = useLocation();
  return (
    <StatusScreen testId="registration-submitted-screen" icon={MailCheck} iconTone="success" badge="Submitted" badgeTone="success"
      title="Registration submitted" reference={state?.reference}
      message={`Thank you. Your registration${state?.email ? ` for ${state.email}` : ""} is now pending verification by the CDOE administration. Sign in any time to check your status.${state?.storageWarning || ""}`}
      primary={{ label: "Go to sign in", to: "/login" }} />
  );
}

export function AccountSuspended() {
  return (
    <StatusScreen testId="account-suspended-screen" icon={ShieldAlert} iconTone="danger" badge="Administrative Hold" badgeTone="danger"
      title="Account suspended" message="Your access to CDOE Student Hub is currently suspended. Please contact the CDOE administration office for assistance."
      primary={{ label: "Back to sign in", to: "/login" }} />
  );
}

export function AccessDenied() {
  const { user, activeRole } = useAuth();
  const navigate = useNavigate();
  return (
    <StatusScreen testId="access-denied-screen" icon={Lock} iconTone="danger" badge="403 · Access Denied" badgeTone="danger"
      title="You don't have access to this page" message="This area is restricted to a different role. If you believe this is an error, contact the CDOE administrator."
      primary={user ? { label: "Go to my dashboard", onClick: () => navigate(homePathForRole(activeRole), { replace: true }) } : { label: "Sign in", to: "/login" }} />
  );
}

export function SessionExpired() {
  const { search } = useLocation();
  return (
    <StatusScreen testId="session-expired-screen" icon={Clock} iconTone="steel" badge="Session ended" badgeTone="muted"
      title="Your session has expired" message="For your security, you have been signed out. Please sign in again to continue."
      primary={{ label: "Sign in again", to: `/login${search}` }} />
  );
}
