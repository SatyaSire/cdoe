# Faculty Portal

The Faculty Portal connects the authenticated faculty account's active assignments to existing subject allocations, published syllabus, Learning Resources, Question Papers, and lecture schedules. Assignment creation and academic configuration remain Super Admin workflows.

## Faculty feature gap analysis

| Area | State | Current behavior |
|---|---|---|
| Dashboard | B — integrated with gaps | Welcome, faculty ID, designation, department, account status, active assigned subjects, and the next scheduled lectures use authenticated faculty data and scoped APIs. Appointment and syllabus-coverage values remain `null` because there is no connected source. |
| My Subjects / assignments | B — connected to academic records | `/api/portal/subjects` resolves active allocations from the authenticated faculty profile's active assignments and returns validated academic labels. The portal does not expose Super Admin assignment controls. |
| Subject workspace | B — integrated | Assigned offerings link to a workspace with published syllabus, scoped resources, scoped Question Papers, and the faculty member's schedules. |
| Syllabus | B — published read view | Faculty can view published syllabus structure only for their active assignments. Syllabus authoring, review, and publication remain Super Admin-only. |
| Learning Resources | A — existing module integrated | Existing faculty audience/assignment rules, upload permission, list, and download APIs remain authoritative. |
| Question Papers | A — existing module integrated | Existing assignment, author ownership, lifecycle, and download rules remain authoritative. The current QP authoring permission is `upload_study_materials`; no new permission was introduced here. |
| Lecture schedule/history | A — existing backend and schedule page integrated | Existing APIs scope schedule list/detail to the authenticated faculty member. The dashboard reads upcoming records from that same API. |
| Profile | B — limited self-service | The profile API exposes an allowlisted view of the authenticated faculty member's own record. Mobile number and country code are editable; faculty ID, assignment, designation, department, qualification, and account status are read-only. |
| Topic completion / updates | E — not implemented | No topic-progress collection or completion workflow exists. The dead Topic Updates navigation entry was removed rather than implying progress is tracked. |
| Appointments / student communication | E — not implemented | No appointment or communication data source was found; dashboard metrics are not fabricated. |

## Routes and data flow

`src/pages/dashboards/RoleDashboards.jsx` reads `/api/faculty/dashboard` and `/api/lectures`. `src/pages/portal/AcademicPortal.jsx` backs Assigned Subjects and Syllabus Coverage, and queries:

- `GET /api/portal/subjects`
- `GET /api/portal/syllabuses?allocation_id=...`
- Existing `GET /api/learning-resources`
- Existing `GET /api/question-papers`
- Existing `GET /api/lectures`
- Existing authorized resource and question-paper download endpoints

The profile route uses `GET /api/portal/profile` and `PATCH /api/portal/profile/contact`.

## Authorization and data rules

- Faculty assignment scope is derived from the authenticated user's active assignment snapshot and validated against active allocations and non-archived programme/year/batch/semester/subject references.
- Browser-supplied faculty or allocation IDs do not authorize access. A selected allocation must be in the authenticated faculty member's resolved assignment set.
- Faculty syllabus reads include published versions only. No draft or administrative lifecycle history is returned.
- Resource, Question Paper, and lecture authorization remains implemented in their respective existing routers. Their distinct audience, upload permission, authorship, assignment, and schedule rules are not replaced by the portal page.
- Faculty cannot create or change their own assignments through the portal.
- Contact edits are limited to mobile number and country code. Email, account/role state, faculty ID, professional profile, assignment data, and academic configuration are not editable here.

## Demo and limitations

The local demo adapter remains separate and does not provide the new portal subject/syllabus endpoints or all connected module APIs. The opt-in local seed is designed to link two faculty profiles and active assignments to the same offerings, published syllabuses, resources, Question Papers, and scheduled lectures used by the student and admin modules. Use [Local demonstration environment](../development/DEMO_ENVIRONMENT.md) and configured backend/MongoDB records for a connected demonstration. The portal does not create faculty assignments, syllabus progress, appointment records, attendance, or teaching activity.

Syllabus results are currently capped at 1,000 records and are not paginated. Resource, Question Paper, and lecture lists use their existing server-side pagination. Demo attendance, topic completion, appointment, PCP, exam-scheduling, and announcement workflows are unsupported. The seed and validator have not been executed; no database population, browser, test, or runtime verification is claimed.
