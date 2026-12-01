# Student Portal

The Student Portal connects the authenticated student's saved enrollment snapshot to existing academic offerings, published syllabus, Learning Resources, Question Papers, and lecture schedules. It reuses existing records and APIs; it does not create enrollment, syllabus, resource, question-paper, progress, attendance, or lecture records.

## Student feature gap analysis

| Area | State | Current behavior |
|---|---|---|
| Registration and approval | A — implemented and connected | Registration, approval state, resubmission, and approved-student route guards use the existing `users` record. |
| Dashboard | B — integrated with gaps | Welcome, account status, programme, cohort, subject count, credits, and enrolled subjects come from the authenticated user and saved enrollment snapshot. Upcoming lectures come from the student-scoped lecture API. Announcements are an empty list because there is no announcement provider; syllabus progress remains `null`. |
| My Subjects | B — connected to academic records | The portal reads the user's stored `academic.enrollment.enrolled_subjects` snapshot. An active allocation is attached only when the existing authorization resolver maps that snapshot to a current offering; historical snapshots without an active offering remain visible without an actionable workspace. |
| Syllabus | B — published read view | Approved students can read active hierarchy nodes from published syllabus versions for eligible allocations. Draft, archived, history, and creator fields are excluded. There is no topic-progress source. |
| Learning Resources | A — existing module integrated | The shared module uses its existing published/audience/enrollment scope and private download API. The subject workspace queries it by authorized allocation. |
| Question Papers | A — existing module integrated | The separate module limits students to published papers for eligible enrolled allocations and protects detail/download routes. |
| Lecture schedule/history | A — existing backend and schedule page integrated | Student schedule reads are scoped to approved enrollment and omit cancelled records; the dashboard shows a small upcoming list. Existing schedule/history routes remain the detailed schedule experience. |
| Profile | B — limited self-service | The profile API returns an allowlisted view of the authenticated user's own record. Only mobile number and country code can be changed. Email, registration reference, programme, batch, semester, and account status remain read-only. No formal PRN/enrolment number, mentor, address, or consent-detail workflow exists in the current record model. |
| Other planned student destinations | E — not implemented | PCP, exam schedule, notifications, appointments, academic progress, live announcements, and faculty communication have no corresponding connected data workflows. |

## Routes and data flow

`src/pages/dashboards/StudentDashboard.jsx` reads `/api/student/dashboard` and `/api/lectures`. The dashboard's subject and credit totals are from `users.academic.enrollment`; the lecture endpoint applies its own authenticated-student scope. `src/pages/portal/AcademicPortal.jsx` is connected to the student `My Subjects` and `Syllabus Tracker` routes and reads:

- `GET /api/portal/subjects`
- `GET /api/portal/syllabuses?allocation_id=...`
- Existing `GET /api/learning-resources`
- Existing `GET /api/question-papers`
- Existing `GET /api/lectures`
- Existing authorized resource and question-paper download endpoints

The profile route uses `GET /api/portal/profile` and `PATCH /api/portal/profile/contact`.

The workspace passes an allocation identifier only as a selector. The backend derives the current user's scope and returns no rows for an allocation outside that scope; it does not trust a browser-supplied student ID.

## Authorization and data rules

- Academic subjects and syllabus require the `student` role and approved registration.
- Enrollment display uses the stored enrollment snapshot. Allocation-based syllabus, resource, paper, and schedule access uses existing server-side enrollment resolvers.
- Syllabus responses contain published versions and active hierarchy nodes only.
- Resources and Question Papers retain their separate audience, status, enrollment, and download authorization. A Question Paper is not exposed through Learning Resources.
- Profile reads and contact updates are derived from the authenticated user ID. The update schema rejects all fields except mobile and country code; duplicate phone numbers and invalid country/number combinations are rejected.
- No attendance, topic completion, exam schedule, PCP, appointment, announcement, or syllabus-progress values are inferred.

## Demo and limitations

The local demo adapter remains a separate illustrative environment and does not provide the new portal subject/syllabus endpoints or the backend-backed resource, Question Paper, and lecture workflows. The opt-in local seed is designed to connect approved student enrollment snapshots to the same allocations, published syllabuses, resources, Question Papers, and scheduled lectures used by the faculty and admin modules. The pending seed account has the normal registration enrollment snapshot but remains blocked from academic, resource, Question Paper, and schedule access by existing approval gates. Use [Local demonstration environment](../development/DEMO_ENVIRONMENT.md) and the configured backend/MongoDB database; do not treat demo adapter values as MongoDB records or create substitute academic data in production.

Syllabus results are currently capped at 1,000 records and are not paginated. The workspace paginates resource, Question Paper, and lecture lists through their existing APIs. Demo attendance, progress, PCP, exam scheduling, appointments, and announcements are intentionally unsupported. The seed and validator have not been executed; no database population, browser, test, or runtime verification is claimed.
