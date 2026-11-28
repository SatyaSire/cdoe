import {
  LayoutDashboard, BarChart3, ScrollText, Users, UserPlus, UserCheck, GraduationCap,
  ShieldCheck, BookOpen, CalendarRange, Layers, ListChecks, Settings, LogOut, User,
  Bell, LifeBuoy, Library, FileText, FileSignature, Bookmark, ClipboardList, MapPin,
  CalendarDays, LineChart, Target, Megaphone, MessageSquare, BookMarked, Network,
  FolderCog, CalendarClock, ClipboardCheck, FlaskConical, Building2, Database,
  Lock, Shield, BookCopy, NotebookPen, Contact, Presentation, Users2, HelpCircle,
} from "lucide-react";

export const ROLE_BASE = {
  super_admin: "/admin",
  student: "/student",
  faculty: "/faculty",
  representative: "/representative",
};

// slug helper for deterministic paths
const slug = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const item = (label, icon, opts = {}) => ({
  label,
  icon,
  slug: opts.dashboard ? "dashboard" : slug(label),
  dashboard: !!opts.dashboard,
  description: opts.description || `${label} will be available in a later development phase.`,
});

export const NAV = {
  student: [
    { group: "OVERVIEW", items: [item("Dashboard", LayoutDashboard, { dashboard: true })] },
    { group: "MY ACADEMICS", items: [
      item("My Subjects", BookOpen), item("Syllabus Tracker", ListChecks),
      item("Lecture Schedule", CalendarRange), item("Lecture History", ScrollText),
      item("Faculty Directory", Contact), item("Faculty Connect", MessageSquare),
    ]},
    { group: "LEARNING RESOURCES", items: [
      item("Digital Library", Library), item("Question Papers", FileText),
      item("Minutes of Meeting", FileSignature), item("Saved Resources", Bookmark),
    ]},
    { group: "EXAMINATIONS", items: [
      item("Examination Details", ClipboardList), item("PCP Centre Allocation", MapPin),
      item("Exam Calendar", CalendarDays),
    ]},
    { group: "MY PROGRESS", items: [
      item("Academic Progress", LineChart), item("Preparation Tracker", Target),
    ]},
    { group: "COMMUNICATION", items: [
      item("Notifications", Bell), item("Academic Calendar", CalendarDays), item("Help & Support", LifeBuoy),
    ]},
    { group: "ACCOUNT", items: [
      item("My Profile", User), item("Settings", Settings), { label: "Sign Out", icon: LogOut, action: "logout" },
    ]},
  ],
  super_admin: [
    { group: "PLATFORM OVERVIEW", items: [
      item("Admin Dashboard", LayoutDashboard, { dashboard: true }),
      item("Platform Analytics", BarChart3), item("Activity Logs", ScrollText),
    ]},
    { group: "USER MANAGEMENT", items: [
      item("All Students", Users), item("Student Registrations", UserPlus, { route: "registrations" }),
      item("Pending Approvals", UserCheck, { route: "registrations" }), item("Faculty Management", GraduationCap),
      item("Student Representatives", Users2), item("Roles & Permissions", ShieldCheck),
    ]},
    { group: "ACADEMIC CONFIGURATION", items: [
      item("Programmes", BookCopy), item("Academic Years", CalendarRange), item("Batches", Layers),
      item("Semesters", CalendarClock), item("Subjects", BookOpen), item("Compulsory Subjects", ListChecks),
      item("Elective Subjects", BookMarked), item("Credit Configuration", FolderCog),
    ]},
    { group: "ACADEMIC MANAGEMENT", items: [
      item("Syllabus Management", NotebookPen), item("Units, Chapters & Topics", Layers),
      item("Faculty Assignments", Network), item("Lecture Management", Presentation),
      item("Lecture Schedule", CalendarRange), item("Lecture History", ScrollText),
    ]},
    { group: "RESOURCE MANAGEMENT", items: [
      item("Digital Library", Library), item("Study Materials", BookCopy),
      item("Question Papers", FileText), item("MOM Management", FileSignature),
      item("Resource Categories", FolderCog),
    ]},
    { group: "EXAMINATION MANAGEMENT", items: [
      item("Examination Schedule", CalendarDays), item("Theory Examinations", ClipboardList),
      item("Practical Examinations", ClipboardCheck), item("Viva & External Examinations", FlaskConical),
      item("PCP Centre Management", Building2), item("Student PCP Allocations", MapPin),
    ]},
    { group: "COMMUNICATION", items: [
      item("Academic Calendar", CalendarDays), item("Announcements", Megaphone),
      item("Notifications", Bell), item("Appointment Requests", CalendarClock),
      item("Support Requests", LifeBuoy),
    ]},
    { group: "PLATFORM SETTINGS", items: [
      item("Global Settings", Settings), item("Notification Settings", Bell),
      item("Data Management", Database), item("Audit Logs", ScrollText), item("Account Security", Lock),
    ]},
    { group: "ACCOUNT", items: [
      item("My Profile", User), item("Settings", Settings), { label: "Sign Out", icon: LogOut, action: "logout" },
    ]},
  ],
  faculty: [
    { group: "OVERVIEW", items: [item("Faculty Dashboard", LayoutDashboard, { dashboard: true })] },
    { group: "MY TEACHING", items: [
      item("Assigned Subjects", BookOpen), item("Syllabus Coverage", ListChecks),
      item("Topic Updates", NotebookPen), item("Lecture Schedule", CalendarRange),
      item("Lecture History", ScrollText),
    ]},
    { group: "ACADEMIC RESOURCES", items: [
      item("Study Materials", BookCopy), item("MOM Uploads", FileSignature),
    ]},
    { group: "COMMUNICATION", items: [
      item("Appointment Requests", CalendarClock), item("Student Communication", MessageSquare),
      item("Notifications", Bell),
    ]},
    { group: "ACCOUNT", items: [
      item("My Profile", User), item("Settings", Settings), { label: "Sign Out", icon: LogOut, action: "logout" },
    ]},
  ],
  representative: [
    { group: "OVERVIEW", items: [item("Representative Dashboard", LayoutDashboard, { dashboard: true })] },
    { group: "MY BATCH", items: [
      item("Batch Overview", Users), item("Student Queries", MessageSquare),
      item("Batch Announcements", Megaphone), item("Faculty Communication", Contact),
      item("Batch Calendar", CalendarDays),
    ]},
    { group: "COMMUNICATION", items: [
      item("Notifications", Bell), item("Help & Support", LifeBuoy),
    ]},
    { group: "ACCOUNT", items: [
      item("My Profile", User), item("Settings", Settings), { label: "Sign Out", icon: LogOut, action: "logout" },
    ]},
  ],
};

// Build a flat list of {path, label, description, dashboard} for a role (for routing).
export function routesForRole(role) {
  const base = ROLE_BASE[role];
  const out = [];
  const seen = new Set();
  (NAV[role] || []).forEach((grp) =>
    grp.items.forEach((it) => {
      if (it.action) return;
      const path = `${base}/${it.slug}`;
      if (seen.has(path)) return;
      seen.add(path);
      out.push({ path, slug: it.slug, label: it.label, description: it.description, dashboard: it.dashboard });
    })
  );
  return out;
}
