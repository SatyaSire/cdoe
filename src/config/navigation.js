import {
  LayoutDashboard, BarChart3, ScrollText, Users, UserPlus, UserCheck, GraduationCap,
  ShieldCheck, BookOpen, CalendarRange, Layers, ListChecks, Settings, LogOut, User,
  Bell, LifeBuoy, Library, ClipboardList, MapPin,
  CalendarDays, LineChart, Target, Megaphone, MessageSquare, BookMarked, Network,
  FolderCog, CalendarClock, ClipboardCheck, FlaskConical, Building2, Database,
  Lock, BookCopy, NotebookPen, Contact, Presentation, Users2,
  FileText,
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
  slug: opts.dashboard ? "dashboard" : (opts.slug || slug(label)),
  dashboard: !!opts.dashboard,
  description: opts.description || `${label} will be available in a later development phase.`,
});

export const NAV = {
  student: [
    { group: "OVERVIEW", icon: LayoutDashboard, items: [item("Dashboard", LayoutDashboard, { dashboard: true })] },
    { group: "MY ACADEMICS", icon: BookOpen, items: [
      item("My Subjects", BookOpen), item("Syllabus Tracker", ListChecks),
      item("Lecture Schedule", CalendarRange), item("Lecture History", ScrollText),
      item("Faculty Directory", Contact), item("Faculty Connect", MessageSquare),
    ]},
    { group: "LEARNING RESOURCES", icon: Library, items: [
      item("Learning Resources", Library, { slug: "learning-resources" }),
    ]},
    { group: "EXAMINATIONS", icon: ClipboardList, items: [
      item("Question Papers", FileText),
      item("Examination Details", ClipboardList), item("PCP Centre Allocation", MapPin),
      item("Exam Calendar", CalendarDays),
    ]},
    { group: "MY PROGRESS", icon: LineChart, items: [
      item("Academic Progress", LineChart), item("Preparation Tracker", Target),
    ]},
    { group: "COMMUNICATION", icon: Bell, items: [
      item("Notifications", Bell), item("Academic Calendar", CalendarDays), item("Help & Support", LifeBuoy),
    ]},
    { group: "ACCOUNT", items: [
      item("My Profile", User), item("Settings", Settings), { label: "Sign Out", icon: LogOut, action: "logout" },
    ]},
  ],
  super_admin: [
    { group: "OVERVIEW", icon: LayoutDashboard, items: [
      item("Admin Dashboard", LayoutDashboard, { dashboard: true }),
      item("Platform Analytics", BarChart3),
    ]},
    { group: "STUDENT MANAGEMENT", icon: Users, items: [
      item("All Students", Users), item("Student Registrations", UserPlus, { route: "registrations" }),
      item("Pending Approvals", UserCheck, { route: "registrations" }),
      item("Student Representatives", Users2),
    ]},
    { group: "FACULTY MANAGEMENT", icon: GraduationCap, items: [
      item("Faculty Management", GraduationCap),
    ]},
    { group: "ACADEMIC CONFIGURATION", icon: BookCopy, items: [
      item("Programmes", BookCopy), item("Academic Years", CalendarRange), item("Batches", Layers),
      item("Semesters", CalendarClock), item("Subjects", BookOpen), item("Compulsory Subjects", ListChecks),
      item("Elective Subjects", BookMarked), item("Credit Configuration", FolderCog),
    ]},
    { group: "ACADEMIC OPERATIONS", icon: Network, items: [
      item("Syllabus Management", NotebookPen), item("Units, Chapters & Topics", Layers),
      item("Faculty Assignments & Teaching Coverage", Network, {
        slug: "faculty-assignments",
        description: "Assign faculty to academic offerings and monitor teaching coverage gaps.",
      }), item("Lecture Management", Presentation),
      item("Lecture Schedule", CalendarRange), item("Lecture History", ScrollText),
      item("Academic Calendar", CalendarDays),
    ]},
    { group: "LEARNING RESOURCES", icon: Library, items: [
      item("Learning Resources", Library, { slug: "learning-resources" }),
    ]},
    { group: "EXAMINATIONS & PCP", icon: ClipboardList, items: [
      item("Question Papers", FileText), item("Examination Schedule", CalendarDays), item("Theory Examinations", ClipboardList),
      item("Practical Examinations", ClipboardCheck), item("Viva & External Examinations", FlaskConical),
      item("PCP Centre Management", Building2), item("Student PCP Allocations", MapPin),
    ]},
    { group: "COMMUNICATION & SUPPORT", icon: Bell, items: [
      item("Announcements", Megaphone), item("Notifications", Bell),
      item("Appointment Requests", CalendarClock), item("Support Requests", LifeBuoy),
    ]},
    { group: "SYSTEM ADMINISTRATION", icon: Settings, items: [
      item("Roles & Permissions", ShieldCheck), item("Global Settings", Settings),
      item("Notification Settings", Bell), item("Data Management", Database),
      item("Audit Logs", ScrollText), item("Activity Logs", ScrollText), item("Account Security", Lock),
    ]},
    { group: "ACCOUNT", items: [
      item("My Profile", User), item("Settings", Settings), { label: "Sign Out", icon: LogOut, action: "logout" },
    ]},
  ],
  faculty: [
    { group: "OVERVIEW", icon: LayoutDashboard, items: [item("Faculty Dashboard", LayoutDashboard, { dashboard: true })] },
    { group: "MY TEACHING", icon: Presentation, items: [
      item("Assigned Subjects", BookOpen), item("Syllabus Coverage", ListChecks),
      item("Lecture Schedule", CalendarRange),
      item("Lecture History", ScrollText),
    ]},
    { group: "EXAMINATIONS", icon: ClipboardList, items: [
      item("Question Papers", FileText),
    ]},
    { group: "LEARNING RESOURCES", icon: Library, items: [
      item("Learning Resources", Library, { slug: "learning-resources" }),
    ]},
    { group: "COMMUNICATION & SUPPORT", icon: Bell, items: [
      item("Appointment Requests", CalendarClock), item("Student Communication", MessageSquare),
      item("Notifications", Bell),
    ]},
    { group: "ACCOUNT", items: [
      item("My Profile", User), item("Settings", Settings), { label: "Sign Out", icon: LogOut, action: "logout" },
    ]},
  ],
  representative: [
    { group: "OVERVIEW", icon: LayoutDashboard, items: [item("Representative Dashboard", LayoutDashboard, { dashboard: true })] },
    { group: "MY BATCH", icon: Users, items: [
      item("Batch Overview", Users), item("Student Queries", MessageSquare),
      item("Batch Announcements", Megaphone), item("Faculty Communication", Contact),
      item("Batch Calendar", CalendarDays),
    ]},
    { group: "COMMUNICATION & SUPPORT", icon: Bell, items: [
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
      out.push({
        path, slug: it.slug, label: it.label, description: it.description,
        dashboard: it.dashboard, group: grp.group,
      });
    })
  );
  return out;
}

const EXTRA_ROUTES = [
  { slug: "notifications", label: "Notification Preferences" },
  { slug: "help-and-support", label: "Help & Support" },
  { slug: "my-profile", label: "My Profile" },
  { slug: "settings", label: "Settings" },
];

export function allRoutesForRole(role) {
  const routes = routesForRole(role);
  const seen = new Set(routes.map((route) => route.slug));
  const base = ROLE_BASE[role];
  return [
    ...routes,
    ...EXTRA_ROUTES.filter((route) => !seen.has(route.slug)).map((route) => ({
      ...route,
      path: `${base}/${route.slug}`,
      description: `${route.label} will be available in a later development phase.`,
      dashboard: false,
      group: "ACCOUNT",
    })),
  ];
}

export function sidebarGroupsForRole(role) {
  return NAV[role] || [];
}

export function isNavigationPathActive(pathname, routePath) {
  return pathname === routePath || pathname.startsWith(`${routePath}/`);
}

export function pageLabelForPath(role, pathname) {
  const route = allRoutesForRole(role)
    .filter((entry) => isNavigationPathActive(pathname, entry.path))
    .sort((left, right) => right.path.length - left.path.length)[0];
  if (route) return route.label;
  return pathname === `${ROLE_BASE.student}/status` ? "Registration Status" : "Workspace";
}
