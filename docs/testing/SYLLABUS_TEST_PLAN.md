# Syllabus Management Test Plan

The checked-in initial tests are in `backend/tests/test_syllabus_management.py`; the work is intentionally not executed during implementation. Expand and run only in the dedicated authorized testing phase.

## Existing test cases

- Structural metrics count active hierarchy nodes and hours while excluding archived nodes.
- Super Admin can create a draft; repeated initial creation for an offering is rejected.
- Student role cannot call admin syllabus endpoints.
- Publishing blocks metadata edits; creating a new explicit version produces a new version and a second draft is rejected.
- Draft metadata and unit edits succeed.
- Unit and chapter duplicate numbering is rejected.
- Unit, chapter, topic, and subtopic creation; reorder paths; topic/subtopic edits; unit/subtopic archive and restore.
- Deleting a subject allocation referenced by syllabus history returns conflict.

## Additional cases to add

- Invalid effective year/date, inactive/archived allocation, and mismatched academic relationship.
- Missing syllabus, unit, chapter, topic, or subtopic IDs return 404.
- Wrong parent-child IDs and archived parent cannot accept new descendants.
- Reorder rejects missing, duplicate, or foreign IDs and preserves all nested data.
- Unique `(allocation_id, version)` and partial one-draft constraint under concurrent requests.
- Publish with no units; archive draft and published versions; archived version remains in history.
- Child archive/restore persists timestamps/actor fields and metrics exclude archived descendants.
- Allocation identity mutation and subject programme change are blocked when syllabus history exists; unrelated allocation edits remain allowed.
- Super Admin behavior for create/edit/version/publish/archive, plus unauthenticated and non-admin requests.
- Filter results for each academic field and every syllabus status; latest version is selected consistently.
- Summary metrics for empty offerings, archived latest versions, and published latest versions.

## Run policy

Do not execute the suite until the user explicitly starts the testing phase. Test runs, browser QA, builds, and dependency installation were not part of this documentation task.
