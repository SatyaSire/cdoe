# API Endpoint Reference

The API router is mounted at `/api`. Unless noted, response examples below describe top-level shapes observed in route code; see the Pydantic payloads in the linked modules for exact field validation. Authenticated endpoints require the bearer token/session behavior documented in [Authentication Architecture](../architecture/AUTHENTICATION_ARCHITECTURE.md). Admin routes require the Super Admin role unless explicitly stated.

## Public and authentication endpoints (`backend/server.py`)

| Method | Path | Purpose / inputs | Access |
|---|---|---|---|
| GET | `/` | Service status. | Public |
| GET | `/academic/meta` | Academic/registration options, genders, country codes, demo flag. | Public |
| GET | `/academic/config?admission_year=…&semester=…` | Registration subject/elective configuration. | Public |
| GET | `/auth/check-availability?email=…&mobile=…` | Availability checks. | Public |
| POST | `/auth/register` | `RegisterPayload` with `personal`, `academic`, `account`; creates pending student and enrollment snapshot. | Public |
| POST | `/auth/login` | `LoginPayload {email,password}`. Returns token, public user, workspaces, demo flag. | Public |
| POST | `/auth/demo-login` | `DemoLoginPayload {role_id}`; only when demo mode enabled. | Public, feature gated |
| POST | `/auth/logout` | Revokes current `jti`. | Authenticated |
| GET | `/auth/me` | Public user and current workspace. | Authenticated |
| POST | `/auth/switch-workspace` | `SwitchPayload {workspace}`; workspace must be in user roles. | Authenticated |
| POST | `/auth/forgot-password` | `ForgotPayload {email}`; returns a generic response. | Public |
| GET | `/auth/reset-password/validate?token=…` | Validates reset token without changing password. | Public |
| POST | `/auth/reset-password` | `ResetPayload {token,password,confirm_password}`. | Public |

`RegisterPayload.personal` includes full name, date of birth, gender, email, mobile, and optional country code; `academic` includes programme, admission year, batch, semester, and elective code; `account` includes password/confirmation and required consent booleans. Validation errors commonly use HTTP 422 with `detail.code`/`errors`; login failures use generic 401 credentials errors. Reset completion uses 400 for invalid/expired/used token. The frontend renders an explicit retry/error state if `/academic/meta` is unavailable or malformed instead of rendering an empty wizard.

## Workspace endpoints (`backend/server.py`)

| Method | Path | Purpose | Access |
|---|---|---|---|
| GET | `/student/registration-status` | Returns registration status, reference, admin message, and academic record. | Student |
| GET | `/student/dashboard` | Returns authenticated enrollment summary and a live programme label; announcements are `[]` without a provider and syllabus progress is `null`. | Approved student |
| POST | `/student/resubmit` | Reopens a registration in additional-info-required state. | Student |
| GET | `/faculty/dashboard` | Faculty identity and active assigned subjects resolved from the authenticated faculty profile; appointment and syllabus-coverage values are `null` until those data sources exist. | Faculty |
| GET | `/representative/dashboard` | Representative profile context and illustrative announcements. | Representative |
| GET | `/admin/dashboard` | Role counts and non-archived programme/batch totals queried from MongoDB. The separate local demo adapter returns illustrative sample counts. | Super Admin |

## Registration and faculty administration (`backend/server.py`)

| Method | Path | Inputs and behavior | Access |
|---|---|---|---|
| GET | `/admin/registrations` | Query `status_filter`; returns filtered student registration list. | Super Admin |
| POST | `/admin/registrations/{student_id}/action` | `AdminActionPayload {action,message?}`. Actions: approve, reject, request_info, suspend, reinstate. Some actions require a message; transitions depend on current status. | Super Admin |
| GET | `/admin/faculty/meta` | Existing academic options, active subject choices, filter/status/permission values. | Super Admin |
| GET | `/admin/faculty` | `search`, `designation`, `department`, `status_filter`, `page` (1+), `page_size` (1–100). Returns `faculty` plus pagination. | Super Admin |
| POST | `/admin/faculty` | `FacultyCreatePayload` (`personal`, `professional`, `account`). Creates user with faculty profile. | Super Admin |
| GET | `/admin/faculty/{faculty_id}` | Faculty record. | Super Admin |
| PUT | `/admin/faculty/{faculty_id}` | `FacultyUpdatePayload`; validates unique email, faculty ID, mobile. | Super Admin |
| PATCH | `/admin/faculty/{faculty_id}/status` | `FacultyStatusPayload {status}`. | Super Admin |
| POST | `/admin/faculty/{faculty_id}/assignments` | `FacultyAssignmentPayload {subject_code,admission_year,batch,semester,status}`. | Super Admin |
| PUT | `/admin/faculty/{faculty_id}/assignments/{assignment_id}` | Updates an existing faculty subject assignment. | Super Admin |
| DELETE | `/admin/faculty/{faculty_id}/assignments/{assignment_id}` | Ends an active assignment by setting `cancelled` and appending history; it no longer deletes the record. | Super Admin |

Faculty payload fields are declared in `server.py`. Faculty creation validates personal/professional fields and duplicate identifiers; error status is generally 422 for field validation and 404 for missing faculty.

## Faculty Assignments & Teaching Coverage (`backend/faculty_assignment_routes.py`)

Base path: `/admin/faculty-assignments`. Every route requires Super Admin.

| Method | Path | Purpose / inputs |
|---|---|---|
| GET | `/meta` | Returns non-archived academic choices, active faculty eligibility, and valid active subject allocations. |
| GET | `/coverage` | Optional filters `programme_id`, `academic_year_id`, `batch_id`, `semester_id`; returns `{summary, allocations}` with assigned faculty and coverage gaps. |
| GET | `/` | Filter/search assignments with academic IDs, `allocation_id`, `faculty_id`, `status_filter`, `search`, and paginated `page`/`page_size`; returns `{assignments, pagination}`. |
| POST | `/` | Create `{faculty_id, allocation_id, start_date?, end_date?}`; returns `{assignment}` with HTTP 201. |
| GET | `/{assignment_id}` | Assignment detail including related master labels and history. |
| PUT | `/{assignment_id}` | Reassign or update faculty, allocation, and date fields using the create payload. Cross-faculty reassignment retains a completed prior record and creates a linked active record. |
| PATCH | `/{assignment_id}/status` | `{status:"completed"|"cancelled"}`; active assignments can transition to either terminal status. |
| GET | `/{assignment_id}/history` | Returns `{assignment_id, history, faculty_id}`. |

Assignment rows refer to existing faculty and subject allocation IDs; programme/year/batch/semester/subject IDs are derived from that allocation. Effective coverage counts an assignment only when it is active, its date range includes today, the faculty account is active, and all referenced academic records and the allocation are valid and non-archived. Coverage describes assigned teaching responsibility only, not syllabus completion, lectures, attendance, or student progress. Workload is represented as assignment counts because no teaching-hour model exists.

Invalid faculty/allocation/date payloads return 422, duplicate active faculty/offering pairs return 409, missing assignments return 404, and invalid status transitions return 409. Assignment history is retained inside `users.faculty_profile.assignments`; no new collection/index or assignment database-level uniqueness constraint was added. See [module details](../modules/FACULTY_ASSIGNMENTS_TEACHING_COVERAGE.md).

## Academic configuration (`backend/academic_routes.py`)

Base path: `/admin/academic`. Collection/list GETs accept `search`, `status_filter`, `page` (default 1), `page_size` (1–100). List responses use resource-named arrays plus pagination. All routes below require Super Admin.

| Method | Path | Request/response purpose |
|---|---|---|
| GET | `/summary` | Programme/year/batch/semester counts in `{summary}`. |
| GET | `/meta` | Academic structure records and legacy-compatible registration fields. |
| GET / POST | `/programmes` | List or create `ProgrammePayload`; create returns `{programme}`. |
| GET / PUT / PATCH | `/programmes/{record_id}` and `/programmes/{record_id}/status` | Detail, update, and lifecycle status. |
| GET / POST | `/academic-years` | List or create `AcademicYearPayload`; create returns `{academic_year}`. |
| GET / PUT / PATCH | `/academic-years/{record_id}` and `/academic-years/{record_id}/status` | Detail, update, and lifecycle status. |
| GET / POST | `/batches` | List or create `BatchPayload`; create returns `{batch}`. |
| GET / PUT / PATCH | `/batches/{record_id}` and `/batches/{record_id}/status` | Detail, update, and lifecycle status. |
| GET / POST | `/semesters` | List or create `SemesterPayload`; create returns `{semester}`. |
| GET / PUT / PATCH | `/semesters/{record_id}` and `/semesters/{record_id}/status` | Detail, update, and lifecycle status. |

Payload fields and constraints: programme has identity, duration, semester count (1–20), credits (nonnegative), status; academic year has name, ISO dates, programme ID, status and current marker; batch has name/code/programme/year/admission year/dates/status; semester has number (1–20), name/programme/batch/dates/status/current marker. Date ordering, parent relationships, duplicate keys, and allowed status transitions are validated in the route module. Errors include 404 for missing records and 422 for invalid input.

## Subject and credit management (`backend/subject_routes.py`)

Base path: `/admin/subjects`. All endpoints require Super Admin.

| Method | Path | Purpose / input |
|---|---|---|
| GET | `/meta` | Existing academic options, subject categories/classifications/statuses. |
| GET | `/summary` | Catalogue, active allocations, compulsory/elective credits. |
| GET | `/` | Catalogue list; optional `search`, `programme_id`, `category`, `status_filter`, `page`, `page_size`. |
| POST | `/` | `SubjectPayload`; response `{subject}`. |
| GET / PUT | `/{record_id}` | Subject detail/update. |
| PATCH | `/{record_id}/status` | `StatusPayload {status}`. |
| GET | `/allocations/list` | Optional filters `programme_id`, `academic_year_id`, `batch_id`, `semester_id`, `classification`; returns `{allocations}`. |
| POST | `/allocations` | `AllocationPayload`; links existing academic and subject IDs. |
| PUT / DELETE | `/allocations/{record_id}` | Update or remove allocation. Removal may be blocked by historical enrollment or syllabus reference. |
| GET | `/elective-groups/list` | Optional offering filters; returns elective groups. |
| PUT | `/elective-groups/configure` | Upserts a `GroupPayload`. |
| GET | `/credits/summary` | Optional programme/year/batch/semester filters; returns credit totals and inconsistencies. |

Catalogue and allocation payload fields are defined in `subject_routes.py`. Valid categories/classifications and status values are checked there. Duplicate catalogue/offering records and credit mismatch are rejected with 422; missing resources use 404; historical or syllabus-referenced offering removal/relationship changes use 409.

## Syllabus management (`backend/syllabus_routes.py`)

Base path: `/admin/syllabuses`. All routes require Super Admin.

| Method | Path | Purpose / body |
|---|---|---|
| GET | `/meta` | Existing programmes, years, batches, semesters, and subjects. |
| GET | `/summary` | Overview metrics. |
| GET | `/` | Offering list; optional filters `programme_id`, `academic_year_id`, `batch_id`, `semester_id`, `subject_id`, `status_filter`. |
| POST | `/` | Create draft using `SyllabusPayload {title,description,allocation_id,effective_academic_year_id,effective_date}`. |
| GET | `/{syllabus_id}` | Version detail plus offering relationships and structural metrics. |
| PUT | `/{syllabus_id}` | Update draft details with `SyllabusUpdatePayload`. |
| GET | `/{syllabus_id}/summary` | Structural metrics. |
| GET | `/{syllabus_id}/versions` | Version history. |
| POST | `/{syllabus_id}/versions` | Clone a prior version into a new draft. |
| PATCH | `/{syllabus_id}/publish` | Publish an editable draft. |
| PATCH | `/{syllabus_id}/archive` | Archive a version without deleting it. |
| POST / PUT | `/{syllabus_id}/units`, `/{syllabus_id}/units/{unit_id}` | Create/update a unit. |
| PUT | `/{syllabus_id}/units/reorder` | Reorder every unit with `{ids:[...]}`. |
| PATCH | `/{syllabus_id}/units/{unit_id}/status` | Archive/restore unit using `{status:"active"|"archived"}`. |
| POST / PUT | `/{syllabus_id}/units/{unit_id}/chapters`, `/{syllabus_id}/chapters/{chapter_id}` | Create/update chapter. |
| PUT | `/{syllabus_id}/units/{unit_id}/chapters/reorder` | Reorder chapters with all IDs. |
| PATCH | `/{syllabus_id}/chapters/{chapter_id}/status` | Archive/restore chapter. |
| POST / PUT | `/{syllabus_id}/chapters/{chapter_id}/topics`, `/{syllabus_id}/topics/{topic_id}` | Create/update topic. |
| PUT | `/{syllabus_id}/chapters/{chapter_id}/topics/reorder` | Reorder topics. |
| PATCH | `/{syllabus_id}/topics/{topic_id}/status` | Archive/restore topic. |
| POST / PUT | `/{syllabus_id}/topics/{topic_id}/subtopics`, `/{syllabus_id}/subtopics/{subtopic_id}` | Create/update subtopic. |
| PUT | `/{syllabus_id}/topics/{topic_id}/subtopics/reorder` | Reorder subtopics. |
| PATCH | `/{syllabus_id}/subtopics/{subtopic_id}/status` | Archive/restore subtopic. |

Units/chapters have `number`, title, description, learning objectives, estimated hours, display order; topics use title/description/objectives/hours/order; subtopics use title/description/order. Syllabus and node status values are validated. Invalid numbering/parents and invalid requests return 422, missing IDs return 404, immutable versions or stale draft updates return 409. See [Syllabus & Topic Management](../modules/SYLLABUS_TOPIC_MANAGEMENT.md) for invariants and known limitations.

## Lecture scheduling and history (`backend/lecture_routes.py`)

Base path: `/lectures`. Individual schedule records reference existing academic masters, subject allocations, and embedded faculty assignments. Schedule mutations require MongoDB transactions and use a shared write guard to serialize conflict checks.

| Method | Path | Purpose / access |
|---|---|---|
| GET | `/meta` | Valid allocation and active assignment choices. Super Admin receives all; faculty receives only their assignment choices. |
| GET | `/` | Filter/search/paginate schedules. Super Admin can filter all records; faculty is restricted to their schedules; approved students see only enrolled subject/batch/semester schedules. |
| GET | `/coverage` | Actual delivery, conflict, scheduled/cancelled and current assignment coverage summaries; supports the schedule list's search, allocation, academic, subject, faculty, status and date filters. Super Admin only. |
| POST | `/conflicts` | Advisory conflict preview using `SchedulePayload`; schedule creation/update repeats validation transactionally. Super Admin only. |
| POST | `/` | Create a schedule from `{allocation_id,assignment_id,scheduled_date,start_time,end_time,delivery_mode,venue?,meeting_url?,title,description?}`; returns `{lecture}` with HTTP 201. Super Admin only. |
| GET | `/{lecture_id}` | Schedule details and optional actual delivery record; access scoped to Super Admin, assigned faculty, or approved enrolled students. |
| GET | `/{lecture_id}/syllabus-options` | Published syllabus versions and active hierarchy-node choices for the allocation. Super Admin or assigned faculty. |
| GET | `/{lecture_id}/history` | Embedded schedule-change history and separate actual delivery record; access scoped to the lecture. |
| PUT | `/{lecture_id}` | Update or reschedule a scheduled lecture using the create payload; preserves a before/after snapshot. Super Admin only. |
| PATCH | `/{lecture_id}/cancel` | Cancel a scheduled record while retaining its schedule/history. Super Admin only. |
| PATCH | `/{lecture_id}/restore` | Restore a future cancelled lecture after eligibility and conflict checks. Super Admin only. |
| POST | `/{lecture_id}/complete` | Record actual date/time/duration, delivering faculty, mode/location, optional published syllabus node references, and notes; allowed to Super Admin or assigned faculty. |

Schedule time intervals use half-open overlap checks (`start < other_end` and `other_start < end`); adjacent lectures are allowed. Faculty and batch overlaps return HTTP 409 with conflicting lecture IDs and times. Invalid dates, time ranges, inactive/archived references, assignment mismatches, and unpublished syllabus references return HTTP 422. Completed records cannot be rescheduled or cancelled; status is never advanced automatically by elapsed time. Recurrence, venue master validation, and local demo support are not implemented. See [Lecture Scheduling & Lecture History](../modules/LECTURE_SCHEDULING_HISTORY.md).

## Learning Resources (`backend/resource_routes.py`)

Base path: `/learning-resources`. All endpoints below are prefixed with `/api`. Read access is Super Admin, faculty or approved student unless stated; representative and unapproved student accounts are denied. Student access is limited to published, audience-matching resources applicable to their enrollment. Faculty access is limited to authorized assigned offerings/general audience resources and their own drafts.

| Method | Path | Purpose / inputs | Access |
|---|---|---|---|
| GET | `/meta` | Returns active categories, role-visible active academic allocation choices, resource types, max upload bytes, and capability flags. | Read roles |
| GET | `/summary` | Returns server counts for visible published resources, study materials, digital-library items; Super Admin alone receives draft count. | Read roles |
| GET | `/` | Search `search`; filter by `resource_type`, `category_id`, `programme_id`, `academic_year_id`, `batch_id`, `semester_id`, `subject_id`, `allocation_id`, and admin-only `status_filter`; `tab`; sort by `created_at`, `updated_at`, `title`, or `published_at`; paginate with `page` (1+) and `page_size` (1–100). Returns `{resources,pagination}`. | Read roles |
| GET | `/categories` | Active categories; `include_archived=true` is honored for Super Admin only. | Read roles |
| POST | `/categories` | `{name,description?}`; creates a category, duplicate normalized names return 409. | Super Admin |
| PATCH | `/categories/{category_id}` | Optional `name`, `description`, `status` (`active` or `archived`). | Super Admin |
| POST | `/` | External-link draft payload `{title,description?,resource_type,category_id?,allocation_id?,audience,link_url}`. Only `external_link`/`video_link` types are accepted here. | Super Admin or permitted faculty |
| POST | `/upload` | Multipart `title`, `description`, `resource_type`, optional `category_id`/`allocation_id`, comma-separated `audience`, and `file`; creates a file draft. Maximum file size is 20 MiB. | Super Admin or permitted faculty |
| GET | `/{resource_id}` | Authorized details with academic/file metadata; internal storage key and digest are omitted. | Read roles |
| PUT | `/{resource_id}` | Full metadata update for a draft. Faculty may edit only their own drafts; resource type cannot change. Existing file metadata is retained. | Super Admin or permitted faculty owner |
| POST | `/{resource_id}/replace` | Multipart replacement file metadata and file; creates a later draft version from a currently published file. | Super Admin |
| POST | `/{resource_id}/publish` | Publish a valid draft; a replaced prior version is archived. | Super Admin |
| POST | `/{resource_id}/archive` | Archive a published resource without deleting its metadata/file. | Super Admin |
| POST | `/{resource_id}/restore` | Restore an archived version if no other version in the family is published. | Super Admin |
| GET | `/{resource_id}/download` | Authorized attachment response; external links return 409 and missing storage objects return 404. | Read roles |

`audience` accepts `student` and/or `faculty`. Faculty upload also requires the `upload_study_materials` profile permission and a valid active assignment to the exact active `allocation_id`. Super Admin can use general resources or valid subject allocations. Duplicate links or file contents within the same allocation are rejected with HTTP 409 while the prior record is active. HTTP(S) links only are accepted. Uploads allow PDF, TXT, Markdown, PNG, JPEG, GIF, WebP, DOCX and PPTX with backend extension/MIME/signature checks. Metadata is persisted in MongoDB; file bytes are stored locally under `backend/storage/resources` unless `RESOURCE_STORAGE_DIR` is configured. No file-delete API, cloud provider, antivirus scanner, or notification integration is implemented. See [Learning Resources](../modules/LEARNING_RESOURCES.md).

## Question Paper Management (`backend/question_paper_routes.py`)

Base path: `/question-papers`; all routes below are prefixed with `/api`. Access requires Super Admin, faculty or approved student. Super Admin can manage records; faculty scope uses active assigned allocations and the `upload_study_materials` permission for authoring; student scope is published papers matching the active enrollment snapshot. Faculty cannot review/publish/archive. Paper authors cannot review their own submissions.

| Method | Path | Purpose / inputs | Access |
|---|---|---|---|
| GET | `/meta` | Returns role-visible active allocations, permitted tabs, exam/status/review enums, capabilities, upload extension/MIME types and maximum bytes. | All module roles |
| GET | `/summary` | Returns `{summary:{total,by_status}}` for the caller's visible question-paper scope. | All module roles |
| GET | `/` | Search `search`; filter `tab`, `status_filter`, `exam_type`, `programme_id`, `academic_year_id`, `batch_id`, `semester_id`, `subject_id`, `allocation_id`; sort by `created_at`, `updated_at`, `title`, `exam_date`, `status` or `version`; paginate with `page` (1+) and `page_size` (1–100). Returns `{question_papers,pagination}`. Student tab is `published` only. | All module roles |
| POST | `/` | JSON metadata draft `{title,description?,allocation_id,exam_type,exam_date?,duration_minutes?,maximum_marks?,instructions?}`. A file must be attached before submit. | Super Admin or permitted assigned faculty |
| POST | `/upload` | Multipart metadata fields from create payload plus `file`; creates a file-backed draft. | Super Admin or permitted assigned faculty |
| GET | `/{paper_id}` | Authorized details including document metadata and role-visible workflow/version history. Internal storage keys are omitted. | All module roles, record scoped |
| GET | `/{paper_id}/versions` | Returns `{versions,reviews}` for visible family versions. Student responses contain published versions only and no review data. | All module roles, record scoped |
| PUT | `/{paper_id}` | Update one or more metadata fields on a current draft/returned paper. Published versions are not edited. | Super Admin or owning permitted faculty |
| POST | `/{paper_id}/upload` | Multipart `file`; attach or replace the document on a current draft/returned paper. | Super Admin or owning permitted faculty |
| POST | `/{paper_id}/submit` | Submit a current file-backed draft/returned paper for review. | Super Admin or owning permitted faculty |
| POST | `/{paper_id}/review` | `{action,comment?}` where action is `approve`, `reject`, or `return`; reject/return require a comment. | Super Admin, except the paper creator |
| POST | `/{paper_id}/publish` | Publish an approved current version; older published family version is archived. | Super Admin |
| POST | `/{paper_id}/archive` | Archive the published current paper without deleting its metadata/file. | Super Admin |
| POST | `/{paper_id}/restore` | Restore a current archived paper if no other family version is published. | Super Admin |
| POST | `/{paper_id}/versions` | Multipart metadata fields from create payload plus `file`; creates a new immutable family version. Faculty may revise only their own paper family. | Super Admin or permitted faculty with assigned allocation |
| GET | `/{paper_id}/download` | Authorized attachment response; unavailable or missing files return 404. | All module roles, record scoped |

`exam_type` is one of `internal`, `end_semester`, `supplementary`, `practical`, or `other`. Academic references must resolve to an active, internally consistent `subject_allocations` record. Faculty creation additionally requires its active assignment and upload permission. Student access is independently enforced by this router and does not inherit Learning Resources audience settings. Uploads reuse the private `resource_storage.py` service and its 20 MiB allowlist/signature validation. Application error responses include `detail.code` and `detail.message`; stale status transitions return conflict errors. See [Question Paper Management](../modules/QUESTION_PAPER_MANAGEMENT.md). Examination scheduling is not implemented.

## Student and Faculty Academic Portal (`backend/portal_routes.py`)

Base path: `/portal`; all routes below are prefixed with `/api`. Profile and academic endpoints derive the current identity from the authenticated session. Student academic routes require approved status; faculty scope comes from active assignments on the authenticated faculty profile.

| Method | Path | Purpose / inputs | Access |
|---|---|---|---|
| GET | `/subjects` | Returns `{subjects}` with validated subject offering labels. Student display preserves the enrollment snapshot; a current allocation is attached only when it matches the existing enrollment scope. Faculty receives only active assigned offerings. | Approved student or faculty |
| GET | `/syllabuses?allocation_id=...` | Returns `{syllabuses}` for published versions in the caller's eligible allocations; optional allocation selector outside scope returns 404. Archived hierarchy nodes and internal creator/history fields are omitted. | Approved student or faculty |
| GET | `/profile` | Returns `{profile,editable}` for the authenticated student's or faculty member's allowlisted self-profile. | Student or faculty |
| PATCH | `/profile/contact` | `{mobile?,country_code?}`; validates country code, digit count, and duplicate number. Only contact fields are writable; additional fields are rejected. | Student or faculty |

`/subjects` reuses the enrollment and faculty-assignment allocation resolvers and validates referenced academic records in bounded bulk queries. `/syllabuses` returns active embedded unit/chapter/topic/subtopic structure from the existing `syllabuses` documents; this route does not create topic-progress records. The workspace reuses the existing Learning Resources, Question Paper, and lecture APIs for all content and download authorization. Contact updates check for an existing duplicate mobile number before writing; `mobile_digits` is not protected by a unique database index, so concurrent duplicate updates are not guaranteed to be serialized. The local demo adapter does not implement these new portal endpoints.

## Error contract and operational notes

FastAPI/Pydantic may emit framework validation details as well as application `detail` objects. Application route modules commonly provide `code`, `message`, and/or field `errors`, but the exact response is not uniform across legacy routes. The Axios `errText` helper extracts `detail.message` when present. No complete generated API schema snapshot or contract test exists.

## Local demonstration tooling (not HTTP endpoints)

The local seed and read-only validator are command-line scripts, not API routes:

- `python .\backend\scripts\seed_demo_data.py` — write-capable; requires the explicit local safety guard and `ALLOW_DEMO_SEED=true`.
- `python .\backend\scripts\validate_demo_data.py` — read-only; checks references, role scope, files, and required index names.

Both require `APP_ENV=development`, `DB_NAME=cdoe_demo_local`, and a local MongoDB host. The seed uses existing application services and module lifecycle helpers; it does not add API endpoints. See [Local demonstration environment](../development/DEMO_ENVIRONMENT.md).
