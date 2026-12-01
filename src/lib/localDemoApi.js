const LOCAL_DEMO_TOKEN_PREFIX = "cdoe-local-demo";
const FACULTY_STORAGE_KEY = "cdoe_local_demo_faculty";
const ACADEMIC_STORAGE_KEY = "cdoe_local_demo_academic";
const SUBJECT_STORAGE_KEY = "cdoe_local_demo_subjects";

export const localDemoEnabled = import.meta.env.DEV && !import.meta.env.VITE_BACKEND_URL;

const semesterOne = [
  ["57711", "Applied Signal & Image Processing", 4, "compulsory"],
  ["57721", "Software Defined Networking", 4, "compulsory"],
  ["57731", "Principles of Compiler Design", 2, "compulsory"],
  ["57791", "Research Methodology", 4, "compulsory"],
  ["57751", "NoSQL Technologies", 2, "elective"],
  ["57752", "Robotics", 2, "elective"],
  ["57753", "UI/UX Design", 2, "elective"],
];
const semesterTwo = [
  ["57811", "Advanced Database Systems", 4, "compulsory"],
  ["57821", "Cloud Computing & Virtualization", 4, "compulsory"],
  ["57831", "Machine Learning", 4, "compulsory"],
  ["57891", "Project Work — Phase I", 2, "compulsory"],
  ["57851", "NoSQL Databases", 2, "elective"],
  ["57852", "Natural Language Processing", 2, "elective"],
  ["57853", "Blockchain Technologies", 2, "elective"],
];
const subjectTemplates = [...semesterOne, ...semesterTwo];
const subjects = [
  ...semesterOne.flatMap(([code, name, credits, classification]) => ["2024-26", "2025-27", "2026-28"].map((batch) => ({ code, name, credits, classification, admission_year: batch, batch, semester: 1 }))),
  ...semesterTwo.map(([code, name, credits, classification]) => ({ code, name, credits, classification, admission_year: "2024-26", batch: "2024-26", semester: 2 })),
];

const demoUsers = {
  super_admin: {
    id: "demo-admin", email: "admin@cdoe.mu.ac.in", full_name: "Platform Administrator",
    role: "super_admin", roles: ["super_admin", "student"], status: "approved",
  },
  approved_student: {
    id: "demo-student", email: "aarav.rao@student.cdoe.mu.ac.in", full_name: "Aarav Rao",
    role: "student", roles: ["student"], status: "approved",
  },
  faculty: {
    id: "demo-faculty", email: "neha.shah@faculty.cdoe.mu.ac.in", full_name: "Prof. Neha Shah",
    role: "faculty", roles: ["faculty"], status: "approved",
  },
  representative: {
    id: "demo-representative", email: "rohan.mehta@student.cdoe.mu.ac.in", full_name: "Rohan Mehta",
    role: "representative", roles: ["representative"], status: "approved",
  },
  pending_student: {
    id: "demo-pending", email: "priya.sharma@applicant.cdoe.mu.ac.in", full_name: "Priya Sharma",
    role: "student", roles: ["student"], status: "pending_verification",
  },
};

const initialFaculty = {
  id: "demo-faculty",
  email: "neha.shah@faculty.cdoe.mu.ac.in",
  full_name: "Prof. Neha Shah",
  mobile: "9876500003",
  country_code: "+91",
  role: "faculty",
  roles: ["faculty"],
  status: "approved",
  account_status: "active",
  is_active: true,
  is_demo: true,
  reference_number: "FAC-2026-001",
  created_at: "2026-01-10T09:00:00.000Z",
  updated_at: "2026-01-15T09:00:00.000Z",
  faculty_profile: {
    faculty_id: "FAC-2026-001",
    designation: "Assistant Professor",
    department: "Computer Science",
    qualification: "Ph.D. in Computer Science",
    specialization: "Database Systems",
    professional_experience: "8 years",
    description: "Faculty member for postgraduate computer science programmes.",
    permissions: ["view_assigned_subjects", "manage_syllabus_progress", "manage_lecture_schedule", "upload_study_materials"],
    assignments: [{
      id: "demo-assignment-1", code: "57811", name: "Advanced Database Systems",
      admission_year: "2024-26", batch: "2024-26", semester: 2,
      assignment_date: "2026-01-15", status: "active",
    }],
    assigned_subjects: [{
      id: "demo-assignment-1", code: "57811", name: "Advanced Database Systems",
      admission_year: "2024-26", batch: "2024-26", semester: 2,
      assignment_date: "2026-01-15", status: "active",
    }],
  },
};

function readFaculty() {
  try {
    const saved = JSON.parse(localStorage.getItem(FACULTY_STORAGE_KEY));
    return Array.isArray(saved) ? saved : [initialFaculty];
  } catch {
    return [initialFaculty];
  }
}

function writeFaculty(rows) {
  localStorage.setItem(FACULTY_STORAGE_KEY, JSON.stringify(rows));
}

function initialAcademic() {
  const programme = {
    id: "programme-msc-cs-mu-cdoe", name: "M.Sc. Computer Science — University of Mumbai CDOE",
    code: "MSC-CS-MU-CDOE", short_name: "M.Sc. Computer Science", institution: "University of Mumbai",
    department: "Centre for Distance and Online Education (CDOE)", description: "Postgraduate computer science programme delivered by the University of Mumbai CDOE.",
    duration: "2 years", total_semesters: 4, total_credits: null, status: "active",
    created_at: "2024-07-01T00:00:00.000Z", updated_at: "2024-07-01T00:00:00.000Z",
  };
  const yearRows = [
    ["2024-26", "2024-07-01", "2025-06-30", "completed", false],
    ["2025-27", "2025-07-01", "2026-06-30", "active", true],
    ["2026-28", "2026-07-01", "2027-06-30", "upcoming", false],
  ].map(([name, start_date, end_date, status, is_current]) => ({
    id: `academic-year-${name}`, name, start_date, end_date, status, is_current,
    programme_id: programme.id, created_at: `${start_date}T00:00:00.000Z`, updated_at: `${start_date}T00:00:00.000Z`,
  }));
  const batchRows = yearRows.map((year, index) => ({
    id: `batch-${year.name}`, name: year.name, code: year.name, programme_id: programme.id,
    academic_year_id: year.id, admission_year: year.name, start_date: year.start_date,
    expected_completion_date: `${Number(year.name.slice(0, 4)) + 2}-06-30`,
    status: index < 2 ? "active" : "upcoming", description: `M.Sc. Computer Science admission cohort ${year.name}.`,
    created_at: `${year.start_date}T00:00:00.000Z`, updated_at: `${year.start_date}T00:00:00.000Z`,
  }));
  const semesterRows = batchRows.flatMap((batch) => [1, 2, 3, 4].map((number) => ({
    id: `semester-${batch.code}-${number}`, number, name: `Semester ${number}`,
    programme_id: programme.id, batch_id: batch.id,
    start_date: `${Number(batch.code.slice(0, 4)) + (number % 2 ? Math.floor((number - 1) / 2) : number / 2)}-${number % 2 ? "07-01" : "01-01"}`,
    end_date: `${Number(batch.code.slice(0, 4)) + (number % 2 ? Math.floor((number - 1) / 2) : number / 2)}-${number % 2 ? "12-31" : "06-30"}`,
    status: batch.code === "2025-27" && number === 2 ? "active" : batch.code === "2024-26" && number <= 3 ? "completed" : "upcoming",
    is_current: batch.code === "2025-27" && number === 2,
    created_at: `${batch.start_date}T00:00:00.000Z`, updated_at: `${batch.start_date}T00:00:00.000Z`,
  })));
  return { programmes: [programme], academic_years: yearRows, batches: batchRows, semesters: semesterRows };
}

function readAcademic() {
  try {
    const saved = JSON.parse(localStorage.getItem(ACADEMIC_STORAGE_KEY));
    return saved?.programmes ? saved : initialAcademic();
  } catch {
    return initialAcademic();
  }
}

function writeAcademic(data) {
  localStorage.setItem(ACADEMIC_STORAGE_KEY, JSON.stringify(data));
}

function initialSubjects() {
  const now = "2024-07-01T00:00:00.000Z";
  const programmeId = "programme-msc-cs-mu-cdoe";
  const catalogue = subjectTemplates.map(([code, name, credits, classification]) => ({
    id: `subject-${programmeId}-${code}`, programme_id: programmeId, code, name,
    short_name: name, description: "",
    category: name.includes("Project Work") ? "project_dissertation" : classification,
    credits, status: "active",
    created_at: now, updated_at: now, is_seeded: true,
  }));
  const allocations = subjects.map((row) => ({
    id: `allocation-${row.batch}-${row.semester}-${row.code}`, programme_id: programmeId,
    academic_year_id: `academic-year-${row.batch}`, batch_id: `batch-${row.batch}`,
    semester_id: `semester-${row.batch}-${row.semester}`,
    subject_id: `subject-${programmeId}-${row.code}`, classification: row.classification,
    credits: row.credits, status: "active",
    elective_group_id: row.classification === "elective" ? `elective-group-${row.batch}-${row.semester}-general` : null,
    created_at: now, updated_at: now, is_seeded: true,
  }));
  const groups = [["2024-26", 1], ["2024-26", 2], ["2025-27", 1], ["2026-28", 1]].map(([batch, semester]) => ({
    id: `elective-group-${batch}-${semester}-general`, name: "General electives",
    programme_id: programmeId, academic_year_id: `academic-year-${batch}`,
    batch_id: `batch-${batch}`, semester_id: `semester-${batch}-${semester}`,
    required_selections: 1, status: "active", created_at: now, updated_at: now,
  }));
  return { catalogue, allocations, groups };
}

function readSubjects() {
  try {
    const saved = JSON.parse(localStorage.getItem(SUBJECT_STORAGE_KEY));
    return saved?.catalogue ? saved : initialSubjects();
  } catch {
    return initialSubjects();
  }
}

function writeSubjects(data) {
  localStorage.setItem(SUBJECT_STORAGE_KEY, JSON.stringify(data));
}

function enrichedAllocation(row, store, academic) {
  const subject = store.catalogue.find((item) => item.id === row.subject_id);
  return {
    ...row, subject,
    programme: academic.programmes.find((item) => item.id === row.programme_id),
    academic_year: academic.academic_years.find((item) => item.id === row.academic_year_id),
    batch: academic.batches.find((item) => item.id === row.batch_id),
    semester: academic.semesters.find((item) => item.id === row.semester_id),
    elective_group: store.groups.find((item) => item.id === row.elective_group_id) || null,
    credit_consistent: !subject || subject.credits === row.credits,
  };
}

function enrichAcademic(kind, row, store) {
  const result = { ...row };
  if (kind === "programmes") {
    result.academic_year_count = store.academic_years.filter((v) => v.programme_id === row.id).length;
    result.batch_count = store.batches.filter((v) => v.programme_id === row.id).length;
    result.semester_count = store.semesters.filter((v) => v.programme_id === row.id).length;
  } else if (kind === "academic_years") {
    result.programme = store.programmes.find((v) => v.id === row.programme_id);
    result.batch_count = store.batches.filter((v) => v.academic_year_id === row.id).length;
  } else if (kind === "batches") {
    result.programme = store.programmes.find((v) => v.id === row.programme_id);
    result.academic_year = store.academic_years.find((v) => v.id === row.academic_year_id);
    result.semester_count = store.semesters.filter((v) => v.batch_id === row.id).length;
    result.student_count = row.code === "2024-26" ? 2 : 0;
    result.faculty_count = readFaculty().filter((faculty) => faculty.faculty_profile.assignments?.some((a) => a.batch === row.code)).length;
  } else {
    result.programme = store.programmes.find((v) => v.id === row.programme_id);
    result.batch = store.batches.find((v) => v.id === row.batch_id);
    result.subject_count = subjects.filter((v) => v.batch === result.batch?.code && v.semester === row.number).length;
  }
  return result;
}

function payload(config) {
  if (!config.data) return {};
  if (typeof config.data === "string") {
    try { return JSON.parse(config.data); } catch { return {}; }
  }
  return config.data;
}

function response(config, data, status = 200) {
  return Promise.resolve({ data, status, statusText: "OK", headers: {}, config, request: null });
}

function failure(config, status, code, message, errors) {
  return Promise.reject({
    config,
    response: { status, data: { detail: { code, message, ...(errors ? { errors } : {}) } } },
  });
}

function session(config) {
  const auth = config.headers?.Authorization || config.headers?.authorization || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token.startsWith(`${LOCAL_DEMO_TOKEN_PREFIX}:`)) return null;
  const [, roleId, workspace] = token.split(":");
  const base = demoUsers[roleId];
  if (!base) return null;
  const activeRole = workspace || (base.roles.includes("super_admin") ? "super_admin" : base.roles[0]);
  return { roleId, activeRole, user: { ...base, active_role: activeRole, demo: true } };
}

function authResponse(roleId, workspace) {
  const base = demoUsers[roleId];
  if (!base) return null;
  const activeRole = workspace || (base.roles.includes("super_admin") ? "super_admin" : base.roles[0]);
  return {
    token: `${LOCAL_DEMO_TOKEN_PREFIX}:${roleId}:${activeRole}`,
    user: { ...base, active_role: activeRole, demo: true },
    workspaces: base.roles,
    active_role: activeRole,
    demo: true,
  };
}

const facultyMeta = {
  country_codes: [
    { code: "+91", label: "India (+91)", digits: 10 },
    { code: "+1", label: "USA / Canada (+1)", digits: 10 },
    { code: "+44", label: "United Kingdom (+44)", digits: 10 },
  ],
  admission_years: ["2024-26", "2025-27", "2026-28"],
  batches: ["2024-26", "2025-27", "2026-28"],
  semesters: [1, 2, 3, 4],
  subjects,
  designations: ["Assistant Professor", "Associate Professor", "Professor", "Visiting Faculty"],
  departments: ["Computer Science", "Information Technology"],
  account_statuses: ["active", "inactive", "suspended"],
  assignment_statuses: ["active", "inactive", "completed"],
  permissions: [
    "view_assigned_subjects", "manage_syllabus_progress", "manage_lecture_schedule",
    "upload_study_materials", "manage_appointments", "communicate_with_students",
  ],
};

function requireAdmin(config) {
  const current = session(config);
  return current?.activeRole === "super_admin" ? current : null;
}

export async function localDemoAdapter(config) {
  const method = (config.method || "get").toLowerCase();
  const url = (config.url || "").replace(/^https?:\/\/[^/]+\/api/, "").replace(/^\/api/, "");
  const body = payload(config);

  if (method === "get" && url === "/academic/meta") {
    return response(config, {
      programme: { code: "MSC-CS-MU-CDOE", name: "M.Sc. Computer Science — University of Mumbai CDOE" },
      admission_years: facultyMeta.admission_years, batches: facultyMeta.batches,
      semesters: facultyMeta.semesters, genders: ["Female", "Male", "Non-binary", "Prefer not to say", "Other"],
      country_codes: facultyMeta.country_codes, demo_mode: true,
    });
  }

  if (method === "get" && url === "/academic/config") {
    const batch = String(config.params?.admission_year || "");
    const semester = Number(config.params?.semester);
    const store = readSubjects();
    const academic = readAcademic();
    const offering = store.allocations.filter((row) => row.batch_id === `batch-${batch}` && row.semester_id === `semester-${batch}-${semester}` && row.status === "active");
    const active = offering.map((row) => enrichedAllocation(row, store, academic)).filter((row) => row.subject?.status === "active");
    const compulsory = active.filter((row) => row.classification !== "elective").map((row) => ({ code: row.subject.code, name: row.subject.name, credits: row.credits }));
    const electives = active.filter((row) => row.classification === "elective").map((row) => ({ code: row.subject.code, name: row.subject.name, credits: row.credits }));
    const groups = store.groups.filter((row) => row.batch_id === `batch-${batch}` && row.semester_id === `semester-${batch}-${semester}` && row.status === "active");
    return response(config, {
      configured: active.length > 0, compulsory, electives,
      required_elective_selections: groups.reduce((total, row) => total + row.required_selections, 0),
      compulsory_credits: compulsory.reduce((total, row) => total + row.credits, 0),
      ...(active.length ? {} : { message: "No active subject allocation exists for the selected admission year and semester." }),
    });
  }

  if (method === "post" && url === "/auth/demo-login") {
    const data = authResponse(body.role_id);
    return data ? response(config, data) : failure(config, 404, "DEMO_NOT_FOUND", "Demo account not found.");
  }

  if (method === "post" && url === "/auth/login") {
    const roleId = Object.keys(demoUsers).find((key) => demoUsers[key].email === String(body.email || "").toLowerCase());
    if (!roleId || body.password !== "Demo@1234") {
      return failure(config, 401, "INVALID_CREDENTIALS", "The email or password you entered is incorrect.");
    }
    return response(config, authResponse(roleId));
  }

  if (method === "get" && url === "/auth/me") {
    const current = session(config);
    return current ? response(config, {
      user: current.user, workspaces: current.user.roles, active_role: current.activeRole, demo: true,
    }) : failure(config, 401, "UNAUTHENTICATED", "Session expired.");
  }

  if (method === "post" && url === "/auth/logout") return response(config, { ok: true });

  if (method === "post" && url === "/auth/switch-workspace") {
    const current = session(config);
    if (!current?.user.roles.includes(body.workspace)) return failure(config, 403, "ACCESS_DENIED", "Workspace not authorized.");
    return response(config, authResponse(current.roleId, body.workspace));
  }

  const current = session(config);
  if (!current) return failure(config, 401, "UNAUTHENTICATED", "Sign in to continue.");

  if (method === "get" && url === "/admin/dashboard") {
    if (!requireAdmin(config)) return failure(config, 403, "ACCESS_DENIED", "Administrator access required.");
    return response(config, {
      welcome: current.user.full_name,
      stats: { total_students: 2, pending_registrations: 1, faculty_accounts: readFaculty().length, representative_accounts: 1, programmes: 1, batches: 3 },
      illustrative: true,
    });
  }

  if (method === "get" && url === "/student/dashboard") {
    return response(config, {
      welcome: current.user.full_name, programme: "M.Sc. Computer Science", semester: 2, batch: "2024-26",
      status: "approved", subject_count: 4, total_credits: 16, syllabus_progress: null,
      enrolled_subjects: subjects.filter((s) => s.admission_year === "2024-26" && s.semester === 2),
      announcements: [{ id: "a1", title: "Semester II internal assessment window opens", date: "Illustrative", tag: "Academics" }],
      illustrative: true,
    });
  }

  if (method === "get" && url === "/student/registration-status") {
    return response(config, { status: current.user.status, reference_number: "MU-CDOE-2026-1001", full_name: current.user.full_name, academic: { batch: "2026-28", semester: 1 } });
  }

  if (method === "get" && url === "/faculty/dashboard") {
    const faculty = readFaculty()[0];
    return response(config, { welcome: current.user.full_name, designation: faculty.faculty_profile.designation, assigned_subjects: faculty.faculty_profile.assignments, pending_appointments: null, illustrative: true });
  }

  if (method === "get" && url === "/representative/dashboard") {
    return response(config, { welcome: current.user.full_name, batch: "2024-26", semester: 2, announcements: [{ id: "a1", title: "Semester II internal assessment window opens", date: "Illustrative", tag: "Academics" }], illustrative: true });
  }

  if (url.startsWith("/admin/") && !requireAdmin(config)) {
    return failure(config, 403, "ACCESS_DENIED", "Administrator access required.");
  }

  if (method === "get" && url === "/admin/academic/summary") {
    const store = readAcademic();
    return response(config, { summary: {
      total_programmes: store.programmes.filter((v) => v.status !== "archived").length,
      active_academic_years: store.academic_years.filter((v) => v.status === "active").length,
      total_batches: store.batches.filter((v) => v.status !== "archived").length,
      active_semesters: store.semesters.filter((v) => v.status === "active").length,
    } });
  }

  if (method === "get" && url === "/admin/academic/meta") {
    const store = readAcademic();
    return response(config, {
      programmes: store.programmes, academic_years: store.academic_years,
      batch_records: store.batches, semester_records: store.semesters,
      programme: store.programmes[0], admission_years: store.academic_years.map((v) => v.name),
      batches: store.batches.map((v) => v.code),
      semesters: [...new Set(store.semesters.map((v) => v.number))],
      programme_statuses: ["active", "inactive", "archived"],
      lifecycle_statuses: ["upcoming", "active", "completed", "archived"],
    });
  }

  const academicListMatch = url.match(/^\/admin\/academic\/(programmes|academic-years|batches|semesters)$/);
  if (academicListMatch && method === "get") {
    const kind = academicListMatch[1].replace("-", "_");
    const key = kind === "academic_years" ? "academic_years" : kind;
    const store = readAcademic();
    const params = config.params || {};
    const term = String(params.search || "").toLowerCase();
    let rows = store[key].filter((row) => !term || [row.name, row.code, row.short_name, row.admission_year].some((v) => String(v || "").toLowerCase().includes(term)));
    if (params.status_filter) rows = rows.filter((v) => v.status === params.status_filter);
    const page = Number(params.page || 1), pageSize = Number(params.page_size || 10);
    return response(config, {
      [key]: rows.slice((page - 1) * pageSize, page * pageSize).map((row) => enrichAcademic(key, row, store)),
      pagination: { page, page_size: pageSize, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / pageSize)) },
    });
  }

  if (academicListMatch && method === "post") {
    const kind = academicListMatch[1].replace("-", "_");
    const key = kind === "academic_years" ? "academic_years" : kind;
    const singular = { programmes: "programme", academic_years: "academic_year", batches: "batch", semesters: "semester" }[key];
    const store = readAcademic();
    const errors = {};
    if (key === "programmes" && store.programmes.some((v) => v.code === body.code?.toUpperCase())) errors.code = "This programme code already exists.";
    if (key === "academic_years" && store.academic_years.some((v) => v.programme_id === body.programme_id && v.name === body.name)) errors.name = "This academic year already exists for the programme.";
    if (key === "batches" && store.batches.some((v) => v.programme_id === body.programme_id && v.code === body.code?.toUpperCase())) errors.code = "This batch code already exists for the programme.";
    if (key === "semesters" && store.semesters.some((v) => v.programme_id === body.programme_id && v.batch_id === body.batch_id && Number(v.number) === Number(body.number))) errors.number = "This semester number already exists for the programme and batch.";
    if (body.start_date && body.end_date && body.start_date >= body.end_date) errors.end_date = "End date must be after the start date.";
    if (body.start_date && body.expected_completion_date && body.start_date >= body.expected_completion_date) errors.expected_completion_date = "Expected completion date must be after the start date.";
    if (Object.keys(errors).length) return failure(config, 422, "VALIDATION", "Please review the highlighted information.", errors);
    const now = new Date().toISOString();
    const row = { ...body, id: `local-${singular}-${Date.now()}`, created_at: now, updated_at: now };
    if (body.is_current) store[key].forEach((v) => { if (v.programme_id === body.programme_id && (!body.batch_id || v.batch_id === body.batch_id)) v.is_current = false; });
    store[key].unshift(row);
    writeAcademic(store);
    return response(config, { [singular]: row }, 201);
  }

  const academicRecordMatch = url.match(/^\/admin\/academic\/(programmes|academic-years|batches|semesters)\/([^/]+)(?:\/status)?$/);
  if (academicRecordMatch) {
    const key = academicRecordMatch[1] === "academic-years" ? "academic_years" : academicRecordMatch[1];
    const singular = { programmes: "programme", academic_years: "academic_year", batches: "batch", semesters: "semester" }[key];
    const store = readAcademic();
    const index = store[key].findIndex((v) => v.id === academicRecordMatch[2]);
    if (index < 0) return failure(config, 404, "NOT_FOUND", "Academic record not found.");
    if (url.endsWith("/status") && method === "patch") {
      store[key][index].status = body.status;
      if (body.status !== "active" && "is_current" in store[key][index]) store[key][index].is_current = false;
      store[key][index].updated_at = new Date().toISOString();
      writeAcademic(store);
      return response(config, { ok: true, status: body.status });
    }
    if (method === "get") return response(config, { [singular]: enrichAcademic(key, store[key][index], store) });
    if (method === "put") {
      if (body.is_current) store[key].forEach((v) => { if (v.id !== academicRecordMatch[2] && v.programme_id === body.programme_id && (!body.batch_id || v.batch_id === body.batch_id)) v.is_current = false; });
      store[key][index] = { ...store[key][index], ...body, updated_at: new Date().toISOString() };
      writeAcademic(store);
      return response(config, { [singular]: enrichAcademic(key, store[key][index], store) });
    }
  }

  if (method === "get" && url === "/admin/subjects/meta") {
    const academic = readAcademic();
    return response(config, {
      programmes: academic.programmes, academic_years: academic.academic_years,
      batches: academic.batches, semesters: academic.semesters,
      categories: ["compulsory", "elective", "optional", "practical_laboratory", "project_dissertation"],
      classifications: ["compulsory", "elective", "optional", "practical_laboratory", "project_dissertation"],
      statuses: ["active", "archived", "inactive"],
    });
  }

  if (method === "get" && url === "/admin/subjects/summary") {
    const store = readSubjects();
    const active = store.allocations.filter((row) => row.status === "active");
    return response(config, { summary: {
      catalogue_subjects: store.catalogue.filter((row) => row.status !== "archived").length,
      active_allocations: active.length,
      compulsory_credits: active.filter((row) => row.classification !== "elective").reduce((total, row) => total + row.credits, 0),
      elective_credits: active.filter((row) => row.classification === "elective").reduce((total, row) => total + row.credits, 0),
    } });
  }

  if (method === "get" && url === "/admin/subjects/allocations/list") {
    const store = readSubjects(), academic = readAcademic(), params = config.params || {};
    let rows = store.allocations;
    ["programme_id", "academic_year_id", "batch_id", "semester_id", "classification"].forEach((key) => {
      if (params[key]) rows = rows.filter((row) => row[key] === params[key]);
    });
    return response(config, { allocations: rows.map((row) => enrichedAllocation(row, store, academic)) });
  }

  if (method === "get" && url === "/admin/subjects/elective-groups/list") {
    const store = readSubjects(), params = config.params || {};
    let rows = store.groups;
    ["programme_id", "batch_id", "semester_id"].forEach((key) => {
      if (params[key]) rows = rows.filter((row) => row[key] === params[key]);
    });
    return response(config, { elective_groups: rows });
  }

  if (method === "put" && url === "/admin/subjects/elective-groups/configure") {
    const store = readSubjects(), now = new Date().toISOString();
    const id = body.id || `local-elective-group-${Date.now()}`;
    const index = store.groups.findIndex((row) => row.id === id);
    const row = { ...body, id, created_at: index >= 0 ? store.groups[index].created_at : now, updated_at: now };
    if (index >= 0) store.groups[index] = row; else store.groups.push(row);
    writeSubjects(store);
    return response(config, { elective_group: row });
  }

  if (method === "get" && url === "/admin/subjects/credits/summary") {
    const store = readSubjects(), params = config.params || {};
    let rows = store.allocations.filter((row) => row.status === "active");
    ["programme_id", "academic_year_id", "batch_id", "semester_id"].forEach((key) => {
      if (params[key]) rows = rows.filter((row) => row[key] === params[key]);
    });
    const groups = store.groups.filter((group) => group.status === "active" && (!params.semester_id || group.semester_id === params.semester_id));
    const compulsory = rows.filter((row) => row.classification !== "elective").reduce((total, row) => total + row.credits, 0);
    const electiveOptions = rows.filter((row) => row.classification === "elective").reduce((total, row) => total + row.credits, 0);
    const requiredElectiveCredits = groups.reduce((total, group) => {
      const options = rows.filter((row) => row.elective_group_id === group.id).map((row) => row.credits).sort((a, b) => a - b);
      return total + options.slice(0, group.required_selections).reduce((sum, value) => sum + value, 0);
    }, 0);
    const inconsistencies = rows.filter((row) => store.catalogue.find((subject) => subject.id === row.subject_id)?.credits !== row.credits);
    return response(config, { credits: {
      compulsory, elective_options: electiveOptions,
      required_elective_count: groups.reduce((total, row) => total + row.required_selections, 0),
      required_elective_credits: requiredElectiveCredits,
      semester_total: compulsory + requiredElectiveCredits,
      programme_total: compulsory + requiredElectiveCredits,
      inconsistencies,
    } });
  }

  if (method === "post" && url === "/admin/subjects/allocations") {
    const store = readSubjects();
    const duplicate = store.allocations.some((row) => ["programme_id", "academic_year_id", "batch_id", "semester_id", "subject_id"].every((key) => row[key] === body[key]));
    if (duplicate) return failure(config, 422, "VALIDATION", "This subject is already allocated to the offering.", { subject_id: "This subject is already allocated to the offering." });
    const subject = store.catalogue.find((row) => row.id === body.subject_id);
    if (subject && subject.credits !== body.credits) return failure(config, 422, "VALIDATION", "Allocation credits must match the catalogue.", { credits: `Allocation credits must match the catalogue value of ${subject.credits}.` });
    const now = new Date().toISOString();
    const row = { ...body, id: `local-allocation-${Date.now()}`, created_at: now, updated_at: now };
    store.allocations.push(row); writeSubjects(store);
    return response(config, { allocation: enrichedAllocation(row, store, readAcademic()) }, 201);
  }

  const allocationMatch = url.match(/^\/admin\/subjects\/allocations\/([^/]+)$/);
  if (allocationMatch) {
    const store = readSubjects(), index = store.allocations.findIndex((row) => row.id === allocationMatch[1]);
    if (index < 0) return failure(config, 404, "NOT_FOUND", "Subject allocation not found.");
    if (method === "delete") {
      store.allocations.splice(index, 1); writeSubjects(store);
      return response(config, { ok: true });
    }
    if (method === "put") {
      store.allocations[index] = { ...store.allocations[index], ...body, updated_at: new Date().toISOString() };
      writeSubjects(store);
      return response(config, { allocation: enrichedAllocation(store.allocations[index], store, readAcademic()) });
    }
  }

  if (url === "/admin/subjects" && method === "get") {
    const store = readSubjects(), academic = readAcademic(), params = config.params || {};
    let rows = store.catalogue;
    const term = String(params.search || "").toLowerCase();
    if (term) rows = rows.filter((row) => [row.code, row.name].some((value) => value.toLowerCase().includes(term)));
    if (params.category) rows = rows.filter((row) => row.category === params.category);
    if (params.status_filter) rows = rows.filter((row) => row.status === params.status_filter);
    if (params.programme_id) rows = rows.filter((row) => row.programme_id === params.programme_id);
    const page = Number(params.page || 1), pageSize = Number(params.page_size || 10);
    return response(config, {
      subjects: rows.slice((page - 1) * pageSize, page * pageSize).map((row) => ({
        ...row, programme: academic.programmes.find((item) => item.id === row.programme_id),
        allocation_count: store.allocations.filter((item) => item.subject_id === row.id).length,
      })),
      pagination: { page, page_size: pageSize, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / pageSize)) },
    });
  }

  if (url === "/admin/subjects" && method === "post") {
    const store = readSubjects(), code = String(body.code || "").toUpperCase();
    if (store.catalogue.some((row) => row.programme_id === body.programme_id && row.code === code)) return failure(config, 422, "VALIDATION", "This subject code already exists.", { code: "This subject code already exists for the programme." });
    const now = new Date().toISOString(), row = { ...body, code, id: `local-subject-${Date.now()}`, created_at: now, updated_at: now };
    store.catalogue.unshift(row); writeSubjects(store);
    return response(config, { subject: row }, 201);
  }

  const subjectMatch = url.match(/^\/admin\/subjects\/([^/]+)(?:\/status)?$/);
  if (subjectMatch) {
    const store = readSubjects(), index = store.catalogue.findIndex((row) => row.id === subjectMatch[1]);
    if (index < 0) return failure(config, 404, "NOT_FOUND", "Subject not found.");
    if (method === "patch" && url.endsWith("/status")) {
      store.catalogue[index].status = body.status;
      if (body.status !== "active") store.allocations.forEach((row) => { if (row.subject_id === subjectMatch[1]) row.status = "inactive"; });
      writeSubjects(store); return response(config, { ok: true, status: body.status });
    }
    if (method === "put") {
      store.catalogue[index] = { ...store.catalogue[index], ...body, code: String(body.code).toUpperCase(), updated_at: new Date().toISOString() };
      writeSubjects(store); return response(config, { subject: store.catalogue[index] });
    }
    if (method === "get") return response(config, { subject: store.catalogue[index] });
  }

  if (method === "get" && url === "/admin/faculty/meta") return response(config, facultyMeta);

  if (method === "get" && url === "/admin/faculty") {
    const params = config.params || {};
    let rows = readFaculty();
    const term = String(params.search || "").toLowerCase();
    if (term) rows = rows.filter((f) => [f.full_name, f.email, f.faculty_profile.faculty_id].some((v) => String(v).toLowerCase().includes(term)));
    if (params.designation) rows = rows.filter((f) => f.faculty_profile.designation === params.designation);
    if (params.department) rows = rows.filter((f) => f.faculty_profile.department === params.department);
    if (params.status_filter) rows = rows.filter((f) => f.account_status === params.status_filter);
    const page = Number(params.page || 1);
    const pageSize = Number(params.page_size || 10);
    return response(config, {
      faculty: rows.slice((page - 1) * pageSize, page * pageSize),
      pagination: { page, page_size: pageSize, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / pageSize)) },
    });
  }

  if (method === "post" && url === "/admin/faculty") {
    const rows = readFaculty();
    const email = body.personal?.email?.toLowerCase();
    const facultyId = body.professional?.faculty_id?.toUpperCase();
    const errors = {};
    if (rows.some((f) => f.email === email)) errors.email = "An account with this email already exists.";
    if (rows.some((f) => f.faculty_profile.faculty_id === facultyId)) errors.faculty_id = "This faculty ID is already in use.";
    if (Object.keys(errors).length) return failure(config, 422, "VALIDATION", "Please review the highlighted information.", errors);
    const now = new Date().toISOString();
    const record = {
      id: `local-faculty-${Date.now()}`, ...body.personal, email, role: "faculty", roles: ["faculty"],
      status: body.account.status, account_status: body.account.status, is_active: body.account.status === "active",
      is_demo: true, reference_number: facultyId, created_at: now, updated_at: now,
      faculty_profile: { ...body.professional, faculty_id: facultyId, permissions: body.account.permissions, assignments: [], assigned_subjects: [] },
    };
    rows.unshift(record);
    writeFaculty(rows);
    return response(config, { faculty: record }, 201);
  }

  const profileMatch = url.match(/^\/admin\/faculty\/([^/]+)$/);
  if (profileMatch && method === "get") {
    const faculty = readFaculty().find((f) => f.id === profileMatch[1]);
    return faculty ? response(config, { faculty }) : failure(config, 404, "NOT_FOUND", "Faculty member not found.");
  }

  if (profileMatch && method === "put") {
    const rows = readFaculty();
    const index = rows.findIndex((f) => f.id === profileMatch[1]);
    if (index < 0) return failure(config, 404, "NOT_FOUND", "Faculty member not found.");
    const existing = rows[index];
    rows[index] = {
      ...existing, ...body.personal, email: body.personal.email.toLowerCase(),
      status: body.account.status, account_status: body.account.status,
      is_active: body.account.status === "active", reference_number: body.professional.faculty_id.toUpperCase(),
      updated_at: new Date().toISOString(),
      faculty_profile: {
        ...existing.faculty_profile, ...body.professional,
        faculty_id: body.professional.faculty_id.toUpperCase(), permissions: body.account.permissions,
      },
    };
    writeFaculty(rows);
    return response(config, { faculty: rows[index] });
  }

  const statusMatch = url.match(/^\/admin\/faculty\/([^/]+)\/status$/);
  if (statusMatch && method === "patch") {
    const rows = readFaculty();
    const faculty = rows.find((f) => f.id === statusMatch[1]);
    if (!faculty) return failure(config, 404, "NOT_FOUND", "Faculty member not found.");
    faculty.status = body.status;
    faculty.account_status = body.status;
    faculty.is_active = body.status === "active";
    faculty.updated_at = new Date().toISOString();
    writeFaculty(rows);
    return response(config, { ok: true, status: body.status });
  }

  const assignmentMatch = url.match(/^\/admin\/faculty\/([^/]+)\/assignments(?:\/([^/]+))?$/);
  if (assignmentMatch) {
    const rows = readFaculty();
    const faculty = rows.find((f) => f.id === assignmentMatch[1]);
    if (!faculty) return failure(config, 404, "NOT_FOUND", "Faculty member not found.");
    const assignments = faculty.faculty_profile.assignments || [];
    if (method === "delete") {
      faculty.faculty_profile.assignments = assignments.filter((a) => a.id !== assignmentMatch[2]);
      faculty.faculty_profile.assigned_subjects = faculty.faculty_profile.assignments;
      writeFaculty(rows);
      return response(config, { ok: true });
    }
    const subject = subjects.find((s) => s.code === body.subject_code && s.admission_year === body.admission_year && Number(s.semester) === Number(body.semester));
    if (!subject) return failure(config, 422, "VALIDATION", "The selected subject is not configured for this batch and semester.");
    const duplicate = assignments.some((a) => a.id !== assignmentMatch[2] && a.code === body.subject_code && a.batch === body.batch && Number(a.semester) === Number(body.semester));
    if (duplicate) return failure(config, 409, "DUPLICATE_ASSIGNMENT", "This subject, batch and semester assignment already exists.");
    const assignment = {
      id: assignmentMatch[2] || `local-assignment-${Date.now()}`,
      code: subject.code, name: subject.name, admission_year: body.admission_year,
      batch: body.batch, semester: Number(body.semester), status: body.status,
      assignment_date: assignmentMatch[2]
        ? assignments.find((a) => a.id === assignmentMatch[2])?.assignment_date
        : new Date().toISOString().slice(0, 10),
    };
    if (assignmentMatch[2]) {
      const index = assignments.findIndex((a) => a.id === assignmentMatch[2]);
      if (index < 0) return failure(config, 404, "NOT_FOUND", "Faculty assignment not found.");
      assignments[index] = assignment;
    } else assignments.push(assignment);
    faculty.faculty_profile.assignments = assignments;
    faculty.faculty_profile.assigned_subjects = assignments;
    writeFaculty(rows);
    return response(config, { assignment }, method === "post" ? 201 : 200);
  }

  if (method === "get" && url === "/admin/registrations") {
    return response(config, { registrations: [demoUsers.pending_student] });
  }

  return failure(config, 404, "NOT_FOUND", "This demo endpoint is not available.");
}
