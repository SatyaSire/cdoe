# Question Paper Management

## Scope and navigation

Question Papers is a dedicated route for Super Admin, faculty and approved students at `/admin/question-papers`, `/faculty/question-papers` and `/student/question-papers`. The sidebar item is in the examinations group for each role; the student dashboard shortcut resolves to the same module. The prior Question Papers alias no longer redirects into Learning Resources. Exam scheduling and student exam records remain separate future work.

The page provides role-specific tabs, academic/exam filters, server-side search and pagination, private document downloads, draft editing/submission, review decisions, publication/archive/restore, and version/review history. The `tab` query parameter preserves the selected view in the URL. All question-paper data and authorization come from the backend; the local demo adapter does not simulate this module.

## Data model and integrations

MongoDB `question_papers` holds one document per immutable paper version. `family_id` groups versions, `(family_id, version)` is unique, and `previous_version_id` links a revision to the version it supersedes. `is_current` identifies the active version in the family. Documents retain title, description, exam type/date, duration, maximum marks, instructions, status, creator, lifecycle actor/timestamps, review history, lifecycle history and file metadata.

Each record references an existing active `subject_allocations.id`. The backend validates the allocation and its programme, academic year, batch, semester and subject, then snapshots display names under `academic_context`; it does not create academic master records or synthetic offerings. Faculty assignment and student enrollment visibility reuse the existing Learning Resources academic-scope helpers. Students can list, view and download only published papers matching their active enrolled subject allocations.

File bytes remain outside MongoDB and use the existing private `resource_storage.py` adapter. Metadata includes a generated storage key, original filename, MIME, byte size and digest; storage keys and filesystem paths are not returned in API responses. QP authorization is implemented in its own router and does not rely on Learning Resources audience visibility.

## Lifecycle and access

- Creation stores a draft, either with `POST /upload` multipart data or with `POST /` JSON metadata followed by `POST /{paper_id}/upload`.
- Faculty draft creation, editing, document upload, submission and revision creation require `upload_study_materials` and an active assigned allocation. Faculty can edit/submit their own draft or returned paper and may revise only their own paper family. Super Admin can manage all records.
- Only a Super Admin can review a submitted paper. Approve, return and reject decisions are recorded with reviewer, time, action and comment. A paper's creator cannot review their own submission; reject/return require a comment.
- Only an approved current version with a document can be published. Archiving and restoring are Super Admin actions. A newly published revision archives the previous published version in its family.
- Revisions create a new record/version and retain prior documents and records. Draft/returned versions can be edited; published content is not overwritten.
- Approved students can access only published versions for their enrolled offering. Student responses omit creator identity and return empty review/lifecycle histories.
- Representatives and unapproved students are denied. Inaccessible records are returned as not found to avoid revealing their existence.

Status values are `draft`, `submitted`, `returned`, `approved`, `rejected`, `published`, and `archived`. Exam type values are `internal`, `end_semester`, `supplementary`, `practical`, and `other`. Record status changes use conditional writes to reject stale/conflicting transitions. The lifecycle event list records draft creation/update, document attachment, submission, review action, publication, archive and restore; review comments remain available only to an authorized reviewer or the paper's creator.

## File validation and operational constraints

Question papers use the shared resource storage allowlist, maximum upload size, generated UUID keys, signature/MIME/extension checks, safe path resolution, and orphan cleanup on failed metadata writes. The default local storage path and `RESOURCE_STORAGE_DIR` configuration are documented in [environment variables](../development/ENVIRONMENT_VARIABLES.md). Configure private persistent storage and back it up alongside MongoDB. Signature validation is not antivirus or deep document sanitization. Hosted storage, notifications, exam schedule linkage and automated retention cleanup are not implemented.

## API

All paths are prefixed with `/api/question-papers`. See the [API reference](../api/ENDPOINT_REFERENCE.md) for request/query fields and role scopes. Lists return `{question_papers, pagination}`; summary returns `{summary: {total, by_status}}`; record operations return `{question_paper}`. Metadata includes role tabs, visible allocations, capabilities, enums, upload types and size limit. Validation and transition errors use HTTP 4xx responses with a `detail.code` and `detail.message`.

## Tests and limitations

`backend/tests/test_question_papers.py` covers lifecycle transitions, author self-review denial, academic relationship validation, faculty permission/assignment, student enrollment visibility, private download, upload cleanup, search/filter/pagination, summary counts and version replacement. `src/pages/examinations/QuestionPaperManagement.test.js` checks frontend route/API wiring and lifecycle controls. Tests and builds have not been executed; follow the repository's separate testing authorization requirement.

No examination scheduler currently consumes published paper IDs. A future exam record should reference a specific `question_paper.id` and version together with its subject allocation and academic/exam scope; it must not resolve an unspecified "latest" file after scheduling.
