# Subject and Credit Management

**Purpose:** maintain a shared subject catalogue, per-cohort subject allocations, elective groups, and credit summaries.

**Frontend:** `src/pages/admin/SubjectCreditManagement.jsx`.

**Backend:** `backend/subject_routes.py` and `backend/subject_service.py`; API base `/api/admin/subjects`.

**Data:** `subjects` are catalogue masters; `subject_allocations` reference programme/year/batch/semester/subject IDs; `elective_groups` reference an offering context. Registration snapshots selected subjects and credits into the user record.

**Authorization/validation:** routes require Super Admin. The implementation validates category/classification, status, references, duplicate allocations, elective group relationships, and catalogue/allocation credit consistency.

**Historical handling:** deleting an allocation is rejected when it is referenced by a historical enrollment. Syllabus references also protect allocation deletion and relationship changes. Subject catalogue programme changes are blocked when referenced by syllabus history.

**Faculty assignment and lecture integration:** `subject_allocations.id` remains the source of truth for faculty assignments and lecture schedules. Lecture creation verifies the allocation's non-archived academic/subject relationships and requires an active embedded faculty assignment for that exact allocation. Actual lecture delivery is stored separately and does not change allocation, credit, or enrollment snapshots.

**Limitations:** `academic_data.SUBJECT_CONFIG` is retained as a legacy seed/fallback source; MongoDB is the runtime managed configuration. Enrollment snapshots intentionally do not track later edits.
