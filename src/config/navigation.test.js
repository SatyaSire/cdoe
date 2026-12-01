import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  allRoutesForRole, isNavigationPathActive, NAV, pageLabelForPath, routesForRole,
  sidebarGroupsForRole,
} from "./navigation.js";

const expectedRoutes = {
  student: [
    "Dashboard", "My Subjects", "Syllabus Tracker", "Lecture Schedule", "Lecture History",
    "Faculty Directory", "Faculty Connect", "Learning Resources", "Question Papers", "Examination Details", "PCP Centre Allocation",
    "Exam Calendar", "Academic Progress", "Preparation Tracker", "Notifications",
    "Academic Calendar", "Help & Support", "My Profile", "Settings",
  ],
  faculty: [
    "Faculty Dashboard", "Assigned Subjects", "Syllabus Coverage",
    "Lecture Schedule", "Lecture History", "Question Papers", "Learning Resources",
    "Appointment Requests", "Student Communication", "Notifications", "My Profile", "Settings",
  ],
  representative: [
    "Representative Dashboard", "Batch Overview", "Student Queries", "Batch Announcements",
    "Faculty Communication", "Batch Calendar", "Notifications", "Help & Support",
    "My Profile", "Settings",
  ],
  super_admin: [
    "Admin Dashboard", "Platform Analytics", "All Students", "Student Registrations",
    "Pending Approvals", "Student Representatives", "Faculty Management", "Programmes",
    "Academic Years", "Batches", "Semesters", "Subjects", "Compulsory Subjects",
    "Elective Subjects", "Credit Configuration", "Syllabus Management",
    "Units, Chapters & Topics", "Faculty Assignments & Teaching Coverage",
    "Lecture Management", "Lecture Schedule", "Lecture History", "Academic Calendar",
    "Learning Resources", "Question Papers",
    "Examination Schedule", "Theory Examinations", "Practical Examinations",
    "Viva & External Examinations", "PCP Centre Management", "Student PCP Allocations",
    "Announcements", "Notifications", "Appointment Requests", "Support Requests",
    "Roles & Permissions", "Global Settings", "Notification Settings",
    "Data Management", "Audit Logs", "Activity Logs", "Account Security", "My Profile",
    "Settings",
  ],
};

test("all existing role destinations remain routeable after navigation grouping", () => {
  for (const [role, labels] of Object.entries(expectedRoutes)) {
    assert.deepEqual(
      routesForRole(role).map((route) => route.label),
      labels,
      `${role} route inventory changed`,
    );
    assert.ok(NAV[role].some((group) => group.items.some((item) => item.action === "logout")));
  }
});

test("account destinations and actions remain in their static sidebar group", () => {
  for (const role of Object.keys(expectedRoutes)) {
    assert.ok(routesForRole(role).some((route) => route.slug === "my-profile"));
    assert.ok(routesForRole(role).some((route) => route.slug === "settings"));
    assert.ok(sidebarGroupsForRole(role).some((group) => group.group === "ACCOUNT"));
  }
});

test("Super Admin destinations follow the requested static section hierarchy", () => {
  assert.deepEqual(
    sidebarGroupsForRole("super_admin").map((group) => group.group),
    [
      "OVERVIEW", "STUDENT MANAGEMENT", "FACULTY MANAGEMENT", "ACADEMIC CONFIGURATION",
      "ACADEMIC OPERATIONS", "LEARNING RESOURCES", "EXAMINATIONS & PCP",
      "COMMUNICATION & SUPPORT", "SYSTEM ADMINISTRATION", "ACCOUNT",
    ],
  );
  const groupedItems = sidebarGroupsForRole("super_admin").flatMap((group) =>
    group.items.map((item) => [group.group, item.label]));
  assert.ok(groupedItems.some(([group, label]) => group === "ACADEMIC OPERATIONS" && label === "Academic Calendar"));
  assert.ok(groupedItems.some(([group, label]) => group === "EXAMINATIONS & PCP" && label === "Question Papers"));
  assert.equal(groupedItems.filter(([group]) => group === "LEARNING RESOURCES").length, 1);
});

test("route highlighting respects path boundaries and nested pages", () => {
  assert.equal(isNavigationPathActive("/admin/faculty-management/123", "/admin/faculty-management"), true);
  assert.equal(isNavigationPathActive("/admin/faculty-management-new", "/admin/faculty-management"), false);
  assert.equal(pageLabelForPath("super_admin", "/admin/faculty-management/123"), "Faculty Management");
  assert.equal(pageLabelForPath("student", "/student/status"), "Registration Status");
  assert.equal(pageLabelForPath("faculty", "/faculty/help-and-support"), "Help & Support");
});

test("shared account routes remain available to every authorized workspace", () => {
  for (const role of Object.keys(expectedRoutes)) {
    const paths = allRoutesForRole(role).map((route) => route.path);
    for (const slug of ["notifications", "help-and-support", "my-profile", "settings"]) {
      assert.ok(paths.includes(`/${role === "super_admin" ? "admin" : role}/${slug}`));
    }
  }
});

test("legacy resource URLs redirect to Learning Resources while Question Papers has its own module", () => {
  const appSource = readFileSync(new URL("../App.jsx", import.meta.url), "utf8");
  for (const slug of ["digital-library", "study-materials", "resource-categories", "mom-uploads", "saved-resources"]) {
    assert.ok(appSource.includes(`"${slug}"`), `Missing legacy route alias for ${slug}`);
  }
  assert.match(appSource, /learning-resources\?tab=\$\{tab\}/);
  assert.match(appSource, /r\.slug === "question-papers"\) return <QuestionPaperManagement \/>/);
});

test("lecture destinations remain separate routes despite sharing a navigation group", () => {
  const lectureRoutes = routesForRole("super_admin").filter((route) =>
    ["lecture-management", "lecture-schedule", "lecture-history"].includes(route.slug));
  assert.deepEqual(lectureRoutes.map(({ slug }) => slug), [
    "lecture-management", "lecture-schedule", "lecture-history",
  ]);
  assert.ok(lectureRoutes.every((route) => route.group === "ACADEMIC OPERATIONS"));
});
