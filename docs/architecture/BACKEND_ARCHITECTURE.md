# Backend Architecture

## Application and routers

`backend/server.py` is the FastAPI application module. It defines auth, registration, dashboards, student registration actions, and faculty management routes directly. It mounts:

- `backend/academic_routes.py` at `/api/admin/academic`
- `backend/subject_routes.py` at `/api/admin/subjects`
- `backend/syllabus_routes.py` at `/api/admin/syllabuses`
- `backend/faculty_assignment_routes.py` at `/api/admin/faculty-assignments`
- `backend/lecture_routes.py` at `/api/lectures`
- `backend/resource_routes.py` at `/api/learning-resources`
- `backend/question_paper_routes.py` at `/api/question-papers`

`backend/auth_core.py` owns password hashing helpers, JWT session creation/revocation, current-user lookup, and role dependencies. `backend/db.py` creates the shared Motor client/database from environment variables.

## Services and validation

- `academic_service.py` reads and idempotently seeds programme/year/batch/semester documents, and preserves a legacy-compatible response shape.
- `subject_service.py` seeds catalogue/allocation records from immutable `academic_data.SUBJECT_CONFIG`, builds registration snapshots, and resolves faculty subject options.
- `syllabus_service.py` computes structure metrics and enriches syllabus rows from existing academic/allocation records.
- `faculty_assignment_service.py` validates/resolves faculty assignments against managed allocations and computes date-aware teaching coverage and assignment counts.
- `lecture_service.py` provides interval conflict checks, schedule filtering, and delivery-derived reporting; `lecture_routes.py` validates active assignment/offering relationships, schedule lifecycle, authorization, syllabus references, and transaction-guarded writes.
- `resource_service.py` resolves active academic references and builds server-side list and role-visibility queries for Learning Resources.
- `resource_storage.py` validates allowlisted uploads, writes to safe local paths, and provides controlled file lookup/removal without storing bytes in MongoDB.
- `question_paper_service.py` resolves academic/enrollment/assignment scope and builds role-aware paper queries; `question_paper_schemas.py` validates request enums and payload fields. `question_paper_routes.py` owns paper lifecycle, review, versioning, private download, and paper-specific authorization while reusing `resource_storage.py`.
- Route modules define Pydantic payloads and endpoint-level relationship/business validation.

The Route modules access MongoDB through the shared `db` module. Faculty assignment routes mutate the compatible embedded `users.faculty_profile.assignments` data and keep history entries per assignment; they do not create a duplicate assignment collection. There is no repository-wide service interface, unit-of-work layer, or migration runner.

## Startup and errors

At startup, `server.py` attempts to create configured indexes, then seeds the academic structure, subject configuration, and optionally demo accounts. Index creation failures are logged and do not abort startup. Startup seed behavior and current index definitions are described in [Database Schema Reference](../database/SCHEMA_REFERENCE.md).

Routes generally use FastAPI `HTTPException`, status codes, and `detail` objects. Validation responses are not perfectly uniform across every legacy endpoint; see the API reference and technical debt notes.
Faculty assignment writes require Super Admin, validate active faculty and the full active allocation relationship, and reject duplicate active assignments for the same faculty/offering. Cross-faculty reassignment retains a completed record on the prior profile and creates a linked active record on the new profile; this two-document operation is not transactional.
Lecture scheduling writes use a transaction and update a single global guard record before checking resource/date overlaps. This serializes schedule mutations and prevents concurrent overlapping inserts from bypassing validation, but MongoDB must run as a replica set or mongos. Read-only conflict previews are advisory; create/update recheck inside the write transaction. Schedule history is embedded in `lecture_schedules`; actual deliveries are stored in `lecture_deliveries`.

Learning Resources uses `learning_resources` metadata and `resource_categories`, with unique IDs, resource-family/version and category-name indexes. Super Admins can manage categories and the draft/published/archived lifecycle. Faculty APIs require the `upload_study_materials` profile permission and exact active assignment allocation for uploads; faculty can edit only their own drafts and cannot publish/archive. Approved students can read and download only published, non-archived resources visible to their audience and matching their stored enrollment snapshot; representatives and unapproved students are denied. Academic references resolve to existing programme/year/batch/semester/subject and `subject_allocations` documents.

The admin dashboard counts query current users and non-archived academic records. Student enrollment summaries read the approved user's enrollment snapshot. Student and representative announcements are illustrative static entries; syllabus progress, faculty appointment counts, faculty coverage and representative query counts have no connected data source and are not reported as numeric values.

Uploads are limited to 20 MiB and an extension/MIME allowlist (PDF, text/Markdown, common raster images, DOCX and PPTX), with signature/content checks. The default local storage directory is `backend/storage/resources`, excluded from Git; `RESOURCE_STORAGE_DIR` may point to a different local directory. Metadata-write failure attempts to remove the newly written file and is logged/returned as an error. Download routes resolve only generated storage keys and return attachment responses with `nosniff`; absolute paths are not returned to clients. There is no permanent-delete endpoint. Published file replacement creates a new draft version and archives the prior version on publish; the cross-document updates use compensation, not a MongoDB transaction.
Question Papers stores one document per version in `question_papers`, indexed by unique paper ID and unique `(family_id, version)`, with additional current/status and academic-scope indexes. Each record references a validated subject allocation and stores an academic display snapshot. Faculty authoring requires the existing upload permission and an active assigned allocation; students are restricted to published papers matching their enrollment snapshot, with review/lifecycle history and creator identity suppressed. Self-review is denied. Question-paper bytes use the existing private resource storage adapter; the QP module has independent authorization and does not inherit Learning Resources audience visibility.

## Limitations

`server.py` remains a large mixed-responsibility module. MongoDB operations are asynchronous, but there is no explicit transaction strategy for multi-document business actions. Current documentation does not imply transaction-level guarantees.
The lecture module is the exception: it explicitly requires MongoDB transaction support for schedule mutations. Its report/list layer still scans up to a bounded 10,000-document set before in-process filtering, and the global guard limits concurrent write throughput.
Resource replacement uses status-conditional updates with compensating rollback, not a transaction; concurrent replacement publication still needs an operational review. The Question Paper revision/publish workflow also uses conditional writes and compensating cleanup rather than a multi-document transaction. File type checks are allowlist/signature checks, not antivirus or deep document sanitization. Hosted object storage, exam scheduling linkage, and resource/question-paper notifications are not implemented.
