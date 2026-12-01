import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("academic workspace uses authenticated, role-scoped portal and module APIs", () => {
  const page = source("./AcademicPortal.jsx");
  assert.match(page, /api\.get\("\/portal\/subjects"\)/);
  assert.match(page, /api\.get\("\/portal\/syllabuses"/);
  assert.match(page, /api\.get\("\/learning-resources"/);
  assert.match(page, /api\.get\("\/question-papers"/);
  assert.match(page, /api\.get\("\/lectures"/);
  assert.match(page, /\/learning-resources\/\$\{row\.id\}\/download/);
  assert.match(page, /\/question-papers\/\$\{row\.id\}\/download/);
  assert.match(page, /contentPagination\?\.pages/);
});

test("portal profile edits contact only and renders read-only academic identity", () => {
  const page = source("./PortalProfile.jsx");
  assert.match(page, /api\.get\("\/portal\/profile"\)/);
  assert.match(page, /api\.patch\("\/portal\/profile\/contact"/);
  assert.match(page, /Read-only account and academic information/);
  assert.match(page, /Editable contact information/);
});

test("student and faculty dashboards use scoped lecture data and avoid fake announcements", () => {
  const student = source("../dashboards/StudentDashboard.jsx");
  const faculty = source("../dashboards/RoleDashboards.jsx");
  assert.match(student, /api\.get\("\/lectures"/);
  assert.match(faculty, /api\.get\("\/lectures"/);
  assert.doesNotMatch(student, /Illustrative announcements/);
  assert.match(faculty, /\/faculty\/assigned-subjects\?allocation_id=/);
  assert.match(faculty, /data\.assigned_subjects \|\| \[\]/);
});

test("role routes connect subject, syllabus and profile destinations", () => {
  const app = source("../../App.jsx");
  assert.match(app, /AcademicPortal initialTab="syllabus"/);
  assert.match(app, /PortalProfile/);
});
