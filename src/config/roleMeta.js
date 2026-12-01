export const ROLE_META = {
  super_admin: { label: "Super Admin", short: "Admin", workspaceLabel: "Admin Workspace", crumb: "Administration" },
  student: { label: "Student", short: "Student", workspaceLabel: "Student Workspace", crumb: "M.Sc. CS" },
  faculty: { label: "Faculty", short: "Faculty", workspaceLabel: "Faculty Workspace", crumb: "Teaching" },
  representative: { label: "Student Representative", short: "Representative", workspaceLabel: "Representative Workspace", crumb: "Batch" },
};

export const STATUS_META = {
  draft: { label: "Draft", tone: "muted" },
  submitted: { label: "Submitted", tone: "info" },
  pending_verification: { label: "Pending Approval", tone: "gold" },
  additional_info_required: { label: "Action Required", tone: "gold" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  suspended: { label: "Suspended", tone: "danger" },
};

export const INSTITUTION = {
  university: "University of Mumbai",
  department: "Centre for Distance and Online Education",
  deptShort: "CDOE",
  app: "CDOE Student Hub",
  programme: "M.Sc. Computer Science",
};

// sanitize redirect targets to prevent open redirects
export function safeRedirect(target, fallback = "/") {
  if (!target || typeof target !== "string") return fallback;
  if (!target.startsWith("/") || target.startsWith("//")) return fallback;
  return target;
}

export function homePathForRole(role) {
  const base = { super_admin: "/admin", student: "/student", faculty: "/faculty", representative: "/representative" }[role];
  return base ? `${base}/dashboard` : "/login";
}
