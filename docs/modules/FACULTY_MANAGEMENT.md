# Faculty Management

**Purpose:** create and maintain faculty accounts and provide a backward-compatible profile view for subject assignments.

**Frontend:** `src/pages/admin/FacultyManagement.jsx`, `FacultyCreate.jsx`, `FacultyProfile.jsx`, and shared `FacultyForm.jsx`.

**Backend:** faculty handlers in `backend/server.py`, with subject option resolution in `backend/subject_service.py`; endpoints are under `/api/admin/faculty`.

**Data:** faculty account and `faculty_profile` are embedded in `users`. Assignments remain embedded in `faculty_profile.assignments` and are extended with stable academic/allocation references, dates, status, audit metadata, and history. Subject options are resolved from existing academic and allocation records.

**Authorization/validation:** implemented endpoints require Super Admin. Faculty identity, email, mobile, faculty ID, account status, assignment subject/batch/semester are validated in server handlers.

**Assignment integration:** the detailed Super Admin workflow and coverage reporting are in [Faculty Assignments & Teaching Coverage](FACULTY_ASSIGNMENTS_TEACHING_COVERAGE.md). The legacy `DELETE /admin/faculty/{faculty_id}/assignments/{assignment_id}` contract is retained but now marks an active assignment cancelled and records a history event instead of deleting it.

**Lecture integration:** the Lecture Scheduling & History module references faculty IDs and the exact embedded active assignment ID; it snapshots faculty labels in schedule/delivery history so later profile edits do not rewrite prior records. Faculty can view only their schedules and record their own delivery, while Super Admin retains management access.

**Limitations:** no attendance model exists. Stored faculty permission labels do not imply granular authorization on the current faculty-management routes.
