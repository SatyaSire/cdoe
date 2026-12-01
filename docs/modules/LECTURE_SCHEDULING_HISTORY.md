# Lecture Scheduling & Lecture History

## Purpose and integration

Lecture scheduling coordinates actual academic offerings and existing faculty assignments. The routed page is `src/pages/admin/LectureManagement.jsx`; Super Admin navigation opens the overview, calendar, history, and teaching coverage views. Faculty routes use the same page in their restricted schedule/history views, and approved students receive a read-only view of their enrolled offerings. The frontend calls `backend/lecture_routes.py` and `backend/lecture_service.py` under `/api/lectures`.

The module reuses `programmes`, `academic_years`, `batches`, `semesters`, `subjects`, `subject_allocations`, embedded `users.faculty_profile.assignments`, and versioned `syllabuses`. It does not create duplicate academic/faculty/subject records or modify syllabus content.

## Schedule and delivery records

`lecture_schedules` stores one appointment per lecture: stable record ID; academic and allocation IDs; subject and faculty-assignment/faculty IDs; display-label snapshots; schedule date, start/end time, derived duration, delivery mode, venue or HTTPS meeting URL; title/description; `scheduled`/`completed`/`cancelled` state; actor/timestamps; and embedded append-only before/after history for schedule and lifecycle changes.

`lecture_deliveries` stores actual teaching separately from schedule data: one unique delivery per schedule; actual date/start/end/duration; delivering faculty ID/name snapshot; actual mode/location; optional published syllabus version and active hierarchy-node labels/IDs; notes; recorder and timestamp. Delivery duration may differ from scheduled duration. Completion and the schedule status change are committed together; no elapsed-time automation marks a lecture complete.

`lecture_schedule_guards` contains one internal guard document. Each write transaction increments it before reading conflicting schedules and persists its schedule change in the same transaction. This serializes write transactions, preventing concurrent overlapping schedule mutations from bypassing the conflict query.

## Scheduling validation and lifecycle

- Creation/edit requires a valid active `subject_allocations` record whose programme, year, batch, semester, and subject references are non-archived and have matching parent IDs.
- The chosen embedded faculty assignment must be active, reference the same allocation, fall within its effective dates, and belong to an active faculty account. Assignment ID is required; arbitrary faculty records cannot be scheduled.
- Dates must be today or future. Times use 24-hour `HH:MM`; end must be later than start. Intervals overlap only when `start < other_end && other_start < end`, so adjacent lectures are allowed.
- Faculty and batch overlaps return HTTP 409 with conflicting lecture IDs, times, and resource labels. The conflict preview is advisory; create/update recheck inside the write transaction.
- A scheduled lecture can be edited/rescheduled or cancelled. A future cancelled record may be restored only after revalidating its assignment and conflicts. Completed and past cancelled records cannot be edited/restored. Every meaningful change records a snapshot and actor/time.
- Actual completion is a separate workflow requiring valid actual date/time and an active faculty assignment for the delivery date. A faculty user can record only a lecture in their own schedule and as themselves; Super Admin can record a valid assigned faculty member.
- Covered syllabus nodes must belong to a published syllabus version for the same allocation. References are captured on the delivery record; selecting them does not update syllabus topic status or imply a completion percentage.

## API

All paths below are appended to `/api/lectures`:

- `GET /meta`: allocation and active assignment choices. Super Admin receives all options; faculty receives their own assignment choices.
- `GET /`: search/filter/pagination by programme, year, batch, semester, allocation, subject, faculty, status, date range. Faculty is forced to their ID. Approved students are limited to enrolled programme/batch/semester/subject snapshots and do not see cancelled schedules.
- `POST /conflicts`: advisory conflict check using the same schedule payload; Super Admin only.
- `POST /`: create a schedule; Super Admin only.
- `GET /coverage`: the same schedule filters as the list (including search, allocation, status, and date range), plus scheduled/completed/cancelled/rescheduled metrics, faculty/batch overlap counts, actual-hour and subject/faculty/batch delivery summaries, and current assignment coverage gaps; Super Admin only.
- `GET /{lecture_id}` and `GET /{lecture_id}/history`: details and schedule audit/delivery data, scoped to Super Admin, the assigned faculty, or the approved enrolled student.
- `GET /{lecture_id}/syllabus-options`: published version and active hierarchy-node options for this allocation; Super Admin or assigned faculty.
- `PUT /{lecture_id}`: edit or reschedule only while scheduled; Super Admin only.
- `PATCH /{lecture_id}/cancel` and `PATCH /{lecture_id}/restore`: validated lifecycle transitions; Super Admin only.
- `POST /{lecture_id}/complete`: capture actual delivery; Super Admin or the assigned faculty.

The complete route and payload reference is in [API Endpoint Reference](../api/ENDPOINT_REFERENCE.md).

## Indexes and transaction requirements

`server.py` declares a unique schedule `id`, offering/status/date, faculty/status/date, batch/status/date, subject/status/date, and status/date/start-time schedule indexes. Delivery records have a unique `id`, unique `schedule_id` (at most one delivery per lecture), and delivered-faculty/date index. The guard collection relies on MongoDB's built-in unique `_id` index. Index creation follows the existing startup policy and failures are logged.

Schedule writes require MongoDB transactions, available on a replica set or mongos. Unsupported standalone deployments receive an explicit 503. The guard serializes all schedule mutations globally; it is safe for the current low-volume scope but can bottleneck unrelated scheduling writes. Conflict preview does not reserve a slot, so the final write response remains authoritative.

## Reporting meaning

Actual teaching hours are summed only from stored delivery durations. Scheduled and cancelled counts use schedule status. Conflict summaries detect any already-overlapping scheduled records; properly validated new writes should not add overlaps. Current assignment coverage is computed by reusing the existing faculty assignment service; it is distinct from scheduled or completed lecture counts. Syllabus structure and selected delivery references are distinct from syllabus teaching completion.

## Limitations

- Recurring series are not implemented; every lecture is an individual schedule record, avoiding ambiguous series edits/history.
- There is no venue/room master in the existing application. Venues are free text, so room collision validation is not claimed.
- Dates/times are stored as institutional local date and 24-hour time strings; no timezone configuration exists.
- List/report code currently loads up to 10,000 rows before in-process filtering/aggregation; indexed server-side pagination is needed as history grows.
- The local demo adapter intentionally has no lecture data or workflow; this module requires the backend.
- No frontend test runner is configured. Backend API/service tests are created but remain unexecuted under the repository test-phase restriction.
