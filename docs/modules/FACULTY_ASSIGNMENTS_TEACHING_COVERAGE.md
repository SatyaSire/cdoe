# Faculty Assignments & Teaching Coverage

## Purpose and integration

The Super Admin assigns existing active faculty accounts to valid subject offerings, retains assignment history, and monitors coverage gaps. The page is `src/pages/admin/FacultyAssignmentManagement.jsx`, routed from the existing Super Admin navigation by `src/App.jsx`. Its backend is `backend/faculty_assignment_routes.py` and `backend/faculty_assignment_service.py`, mounted at `/api/admin/faculty-assignments`.

The feature reuses `users`, `programmes`, `academic_years`, `batches`, `semesters`, `subjects`, and `subject_allocations`. It does not duplicate master records or introduce a second assignment collection. Assignment entries remain in `users.faculty_profile.assignments`, alongside the existing legacy `assigned_subjects` compatibility field.

## Assignment record and lifecycle

Each managed assignment keeps the faculty profile's existing ID, subject code/name, admission year, batch, semester, and status fields, and adds `faculty_id`, `programme_id`, `academic_year_id`, `batch_id`, `semester_id`, `subject_id`, and `allocation_id` references, `start_date`, optional `end_date`, `created_by`, `created_at`, `updated_at`, and an embedded `history` event list.

New assignments start `active`; the Super Admin can edit/reassign active assignments, complete them, or cancel them. Completed and cancelled assignments remain in the profile and cannot be reactivated through the new lifecycle endpoint. A reassignment to a different faculty retains a completed record in the old faculty profile and creates a linked active record in the new profile with `previous_assignment_id`. History events capture action, actor ID, timestamp, and before/after references/status.

Existing embedded records without `allocation_id` are still listed. They are associated with an offering for coverage only if their legacy subject code, batch, semester, and optional admission year resolve unambiguously to one active valid allocation. No destructive data migration is performed.

## API

All endpoints require Super Admin (`require_roles("super_admin")`):

- `GET /meta`: non-archived academic choices, faculty eligibility, and active valid offering choices.
- `GET /coverage`: optional programme/year/batch/semester filters; returns summary metrics and offering rows with assigned faculty names.
- `GET /`: search and filtered assignment list with pagination.
- `POST /`: `{faculty_id, allocation_id, start_date?, end_date?}`; creates an active assignment and returns `{assignment}`.
- `GET /{assignment_id}`: assignment detail and history.
- `PUT /{assignment_id}`: updates dates/offering and/or reassigns faculty with the same payload.
- `PATCH /{assignment_id}/status`: `{status:"completed"|"cancelled"}`.
- `GET /{assignment_id}/history`: history events for the assignment.

Validation requires an existing active faculty account and active allocation. The allocation must resolve to non-archived programme, academic year, batch, semester, and subject records with matching parent IDs. End date must not precede the effective start date. An active duplicate for the same faculty and allocation is rejected with 409. Invalid references and dates return 422; missing records return 404; invalid state changes return 409.

## Coverage and workload meaning

An allocation is covered only when at least one assignment is active, its date range includes today, the assigned faculty account is active, and the allocation plus all referenced academic records are valid and non-archived. The summary includes active faculty/assignment counts, covered and uncovered allocations, coverage percentage, and faculty with multiple active assignments. Per-faculty workload is shown as assignment counts and associated subjects; the application does not define or calculate teaching hours.

Coverage is assignment responsibility only; it does not indicate syllabus completion, lecture delivery, attendance, or student progress. Lecture schedules now use these assignment IDs for faculty eligibility, and lecture coverage/reporting calls this module's existing assignment-coverage service. Actual delivery records remain separate and do not change assignment counts. Syllabus information is not required for assignment validity and published syllabus records are not modified.

## Persistence and limitations

The embedded model is retained for compatibility with the current faculty profile and `/admin/faculty/{faculty_id}/assignments` APIs. Legacy API create/update operations now add stable references when possible and append history; legacy delete marks the assignment cancelled rather than removing it. The implementation uses application-level duplicate checks; there is no assignment-specific unique index.

Coverage and assignment listing scan faculty user documents, so cost grows with faculty and assignment volume. Cross-faculty reassignment writes two user documents without a MongoDB transaction; operational failure between writes may leave a partially completed reassignment. Monitor this behavior. If scale or reliability requirements outgrow the embedded model, introduce a reviewed migration to a dedicated assignment collection with uniqueness and transactional/compensating semantics. No such migration is performed here.

No local demo data or fabricated coverage values are provided. The module requires the backend.
