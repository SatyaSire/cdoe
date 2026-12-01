# Learning Resources

## Scope and navigation

Super Admin, faculty and approved students use one shared Learning Resources page at their role-specific `/learning-resources` path. Its tabs are All Resources, Digital Library, Study Materials, Categories (Super Admin), My Uploads (Super Admin/faculty), and Archived (Super Admin). Prior resource links such as Digital Library, Study Materials, Resource Categories, MOM and Saved Resources redirect to this page with an appropriate tab. Question Papers now has its own role-specific destination and is not authorized through Learning Resources visibility rules. The module does not add separate top-level resource destinations.

The page uses backend data for list results, counts, filters, categories and permission flags. It presents loading/error/empty states, server-side pagination, sorting and search, resource details, file download/external-link actions and lifecycle controls. Files are downloaded as attachments; unsupported formats are not previewed in the browser.

## Data model and integrations

Resource metadata is stored in MongoDB `learning_resources`; categories are stored in `resource_categories`. Each resource contains a unique ID and family/version, title, description, resource type, audience, status, creator/uploader, timestamps and lifecycle actors. Optional `allocation_id` and programme, academic-year, batch, semester and subject IDs point to the existing academic records. A small display snapshot is stored for the offering labels. Resources do not copy academic master documents.

File metadata includes sanitized original filename, byte size, MIME type, SHA-256 digest and a generated storage key. File bytes are not embedded in MongoDB. External learning materials use an HTTP(S) `link_url` and have no file metadata.

Students' visible allocations are resolved from their approved account's `academic.enrollment.enrolled_subjects` snapshot plus programme, batch, semester, subject and active `subject_allocations` records. Faculty visibility and upload eligibility resolve the active assignments embedded in `users.faculty_profile`; upload also requires the stored `upload_study_materials` permission. Subject allocation, academic configuration, enrollment and faculty assignment are real backend relationships. Syllabus links and notifications are not implemented.

## Lifecycle and access

- New external links and file uploads are persisted as `draft`.
- Duplicate links or file contents within the same academic allocation (including general resources with no allocation) are rejected with HTTP 409 while the existing record is a draft or published; archived resources may be re-added.
- Super Admin can publish a draft, archive a published record and restore an archived record.
- Faculty can create resources only with the designated upload permission and an active assigned allocation. Faculty can edit their own drafts, but cannot publish, archive or restore.
- Approved students can list, view and download only published, non-archived resources whose audience includes students and whose offering is general or matches their enrollment.
- Faculty can view published resources for assigned offerings (or general faculty-audience resources) and their own drafts. Other roles are denied.
- Published files are replaced by creating a new draft version. On publication, the newer resource is made current and the previous version is archived; existing metadata and file references remain. The status changes use conditional writes and compensating rollback, not a MongoDB transaction.
- Categories can be created, renamed/described, archived and restored by Super Admin. Referenced categories are not deleted.
- No permanent resource deletion endpoint exists.

Student responses replace the uploader's identity with the generic `CDOE Learning Resources` label and omit creator/publisher/archive actor IDs. Admin and faculty can see the recorded uploader.

## File storage and validation

The local development storage path defaults to `backend/storage/resources`, is ignored by Git, and can be overridden with the optional `RESOURCE_STORAGE_DIR` environment variable. Configure a private persistent directory and back it up together with MongoDB. The storage service generates UUID-based names, rejects arbitrary path keys, and keeps absolute filesystem paths on the server. Downloads use `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.

The maximum upload size is 20 MiB. Allowed extensions are PDF, TXT, Markdown, PNG, JPEG, GIF, WebP, DOCX and PPTX. Extension, declared MIME and file signature/content checks run on the backend; empty, oversized and mismatched files are rejected. External video or learning links must use HTTP or HTTPS. If resource metadata persistence fails after a file write, the storage service attempts to remove the orphan and the API returns an error. File-type checks are not antivirus or deep document sanitization.

`resource_storage.py` is the storage boundary for upload, safe lookup, existence and removal. Local filesystem storage is implemented; hosted object storage is not. Migration can later replace this adapter with private object-storage keys without exposing storage URLs or paths in the frontend.

## API

All routes are under `/api/learning-resources`:

| Method and path | Access | Behavior |
|---|---|---|
| `GET /meta` | Super Admin, faculty, approved student | Active categories, visible academic allocation choices, allowed resource types, upload limit and role capabilities. |
| `GET /summary` | Same | Backend counts for visible published/study-material/digital-library resources; drafts count is returned only to Super Admin. |
| `GET /` | Same | Search, type/category/academic/status filters, tab, allowlisted sort and server-side `page`/`page_size` pagination. Status filtering is Super Admin-only. |
| `GET /categories` | Same | Active categories; archived categories can be included by Super Admin. |
| `POST /categories` | Super Admin | Create a category; duplicate normalized names return 409. |
| `PATCH /categories/{category_id}` | Super Admin | Rename, edit description or change active/archived state. |
| `POST /` | Super Admin, permitted faculty | Create an external-link draft. |
| `POST /upload` | Super Admin, permitted faculty | Multipart upload and draft metadata persistence. |
| `GET /{resource_id}` | Same read roles | Authorized resource details; inaccessible records return 404. |
| `PUT /{resource_id}` | Super Admin, permitted faculty owner | Edit a draft without replacing its file; published resources cannot be edited. |
| `POST /{resource_id}/replace` | Super Admin | Upload a new draft file version for an existing published file resource. |
| `POST /{resource_id}/publish` | Super Admin | Publish a valid draft and archive its predecessor when replacing. |
| `POST /{resource_id}/archive` | Super Admin | Archive a published resource. |
| `POST /{resource_id}/restore` | Super Admin | Restore an archived version when no other family version is published. |
| `GET /{resource_id}/download` | Same read roles | Authorized attachment download; external-link records return 409. |

Validation errors use HTTP 4xx responses with a `detail.code` and `detail.message`; persistence/storage failures are logged and surfaced as service errors. Search and filters run on MongoDB queries rather than downloading the whole collection.

## Tests and limitations

`backend/tests/test_learning_resources.py` adds API regressions for allocation validation, categories, draft editing, publish/archive/restore, audience and student visibility, faculty permission/assignment, upload validation/download, metadata-failure file cleanup, version replacement, pagination/filtering and approved-student access. `src/pages/resources/LearningResources.test.js` checks frontend API and role-control wiring. Tests and builds were not executed as part of this implementation.

The browser demo adapter does not implement Learning Resources; configure the real backend and MongoDB. This module has no resource-specific notification flow, malware scanning, hosted object-storage provider, or automated cleanup retry queue. Replacement publication uses compensation rather than transactions, so concurrent replacement operations need further deployment review.
