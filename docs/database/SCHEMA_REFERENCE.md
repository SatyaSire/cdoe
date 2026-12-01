# MongoDB Collections and Schema Reference

MongoDB documents are schemaless; the fields below describe the current code paths, not a database-enforced complete schema. Identifiers are application-level string `id` values. Relationships are generally stored as those IDs and resolved by services.

| Collection | Purpose and observed fields/relationships |
|---|---|
| `users` | Student, Super Admin, faculty, and representative accounts. Observed fields include `id`, `email`, `full_name`, `role`, `roles`, `status`, `is_active`, `password_hash`, `created_at`, `updated_at`; student `academic` data includes programme/admission/batch/semester and embedded enrollment snapshot; faculty `faculty_profile` includes identity, permissions, assignments, and assigned subjects; representative profile is stored in `rep_profile`. Assignment entries retain legacy subject/batch labels and may also contain `allocation_id`, academic reference IDs, effective start/end dates, lifecycle status, actor/timestamps, and an embedded `history` event list. |
| `sessions` | Server-side session registry: `jti`, `user_id`, `created_at`, `expires_at`. JWT validity is additionally checked against this record. |
| `password_resets` | Password reset tokens: `token_hash`, `user_id`, `expires_at`, `used`, `created_at`; raw reset tokens are not stored in this collection. |
| `programmes` | Programme identity/description/duration/credit and status fields. |
| `academic_years` | Academic periods with `programme_id`, name, dates, status, current marker. |
| `batches` | Cohorts with `programme_id`, `academic_year_id`, code/admission year, dates, status. |
| `semesters` | Terms with `programme_id`, `batch_id`, number/name, dates, status/current marker. |
| `subjects` | Catalogue entries with `programme_id`, code/name/short name/description/category/credits/status. |
| `subject_allocations` | Offering references linking programme, academic year, batch, semester, and subject IDs; includes classification, credits, elective group reference, and status. |
| `elective_groups` | Offering-specific elective configuration, linked to programme/year/batch/semester and required selection count. |
| `syllabuses` | A versioned record linked by `allocation_id`; fields include title/description/version/effective year/date/status, audit timestamps/user IDs, publishing/archive data, and an embedded `units → chapters → topics → subtopics` tree. It does not duplicate academic master documents. |
| `lecture_schedules` | Individual appointments with stable `id`; references to programme/year/batch/semester/subject allocation/subject, faculty assignment and faculty; snapshotted display labels; scheduled date, times, duration, delivery mode and venue/URL; `scheduled`/`completed`/`cancelled` status; creator/timestamps; embedded before/after schedule history. |
| `lecture_deliveries` | One actual delivery record per schedule, uniquely linked by `schedule_id`; actual date/times/duration, delivering faculty ID/name snapshot, mode/venue/URL, optional published syllabus/version and hierarchy node references, notes, recorder and timestamp. Delivery facts remain separate from scheduled values. |
| `lecture_schedule_guards` | One internal `_id: "schedule-write-guard"` coordination document with a monotonically incremented revision. Every schedule mutation updates it inside the same transaction as conflict checks and the schedule write, serializing concurrent changes. MongoDB’s built-in unique `_id` index is sufficient; no custom index is declared. |
| `learning_resources` | Resource metadata with `id`, `resource_family_id`, `version`, title/description/type/category, audience, status, creator/uploader, timestamps and lifecycle actors; optional `allocation_id` plus programme/year/batch/semester/subject IDs and a display snapshot. File resources store original filename, size, MIME, SHA-256 and generated `storage_key`; external resources store an HTTP(S) URL. File bytes are not stored in MongoDB. Replacement versions link through `replaces_resource_id`/`replaced_by_resource_id`; earlier versions remain archived. |
| `resource_categories` | Managed labels with `id`, name, normalized unique `name_key`, description, active/archived status and creator/timestamps. Resources refer to categories by `category_id` and keep a name snapshot. |
| `question_papers` | One document per paper version with unique `id`, `family_id`, family-local `version`, `is_current`, `previous_version_id`, title/description, exam type/date, duration/maximum marks/instructions, status, creator, submission/publication/archive actor fields and timestamps, embedded `review_history` and `lifecycle_history`, validated `allocation_id` plus programme/year/batch/semester/subject IDs and `academic_context` display snapshot. Files store original name, size, MIME, SHA-256 and generated `storage_key`; bytes remain in the shared private file store. |

Seed-owned demonstration documents also carry `demo_seed: {namespace, key}` on the existing user, syllabus, resource, Question Paper, and lecture documents; no separate demo database collection is introduced. This marker is internal ownership metadata, stripped from relevant public serializers. Faculty assignment entries are embedded in `users.faculty_profile` and use deterministic `demo-seed-*` IDs. The seed does not mark or overwrite existing academic master documents.

## Relationships and enrollment history

`programmes → academic_years → batches → semesters` and `subjects → subject_allocations` are referenced by application IDs, not copied master collections. An allocation identifies the actual offering. A syllabus version points to that allocation and embeds its structural children. Student enrollment subject/credit details are snapshotted in `users.academic.enrollment`; the student portal preserves those snapshot labels and does not rewrite enrollment records.
Faculty assignment records reference those same master IDs, especially `subject_allocations.id`; they remain inside faculty user documents to preserve the existing profile API and records. Historical assignment changes are stored as before/after events on each embedded assignment. Older entries without stable IDs are resolved for coverage only when their legacy subject/batch/semester labels identify exactly one active offering. No workload-hour field is maintained.
Student and faculty portal APIs add no collection. Their read scope is derived from the embedded enrollment/assignment data and existing academic masters. The self-profile contact update modifies only `users.mobile`, `users.mobile_digits`, `users.country_code`, and `users.updated_at`; no portal endpoint can update email, account status, student academic allocation, faculty assignment, or professional profile fields.
Question-paper documents also reference `subject_allocations.id`; their academic display snapshot preserves the labels used when the paper version was created. Faculty authorization resolves current active assignments, while student access matches the stored enrollment snapshot against active allocations. A future exam schedule should reference a specific question-paper record/version rather than copying or resolving an unpinned file.

## Indexes declared in `server.py`

| Collection | Declared index keys and constraint |
|---|---|
| `users` | Unique `id`, unique `email`, non-unique `mobile_digits`, `role`, `status`, `role_id`; unique sparse `faculty_profile.faculty_id`. |
| `sessions` | Unique `jti`; `user_id`. |
| `password_resets` | Unique `token_hash`. No TTL index is declared. |
| `programmes` | Unique `id`, unique `code`, `status`. |
| `academic_years` | Unique `id`; unique `(programme_id, name)`; `status`. |
| `batches` | Unique `id`; unique `(programme_id, code)`; `academic_year_id`. |
| `semesters` | Unique `id`; unique `(programme_id, batch_id, number)`; `batch_id`. |
| `subjects` | Unique `id`; unique `(programme_id, code)`; `(programme_id, category, status)`. |
| `subject_allocations` | Unique `id`; unique `(programme_id, academic_year_id, batch_id, semester_id, subject_id)`; `(batch_id, semester_id, status)`. |
| `elective_groups` | Unique `id`; unique `(programme_id, academic_year_id, batch_id, semester_id, name)`. |
| `syllabuses` | Unique `id`; unique `(allocation_id, version)`; unique `allocation_id` for documents matching partial filter `{status: "draft"}`; `(allocation_id, status)`. |
| `learning_resources` | Unique `id`; `(status, resource_type, created_at)`; `(category_id, status)`; `(programme_id, batch_id, semester_id, status)`; `(subject_id, status)`; `(allocation_id, status)`; `(created_by, status)`; `(allocation_id, sha256, status)` for file duplicate checks; `(allocation_id, link_url, status)` for link duplicate checks; unique `(resource_family_id, version)`. |
| `resource_categories` | Unique `id`; unique `name_key`; `(status, name)`. |
| `question_papers` | Unique `id`; unique `(family_id, version)`; `(allocation_id, is_current, status)`; `(status, is_current, created_at)`; `(created_by, status, is_current)`; `(programme_id, academic_year_id, batch_id, semester_id, subject_id)`. |

No assignment-specific collection or index is declared. Duplicate active faculty/offering pairs are validated by the application, not protected by a database uniqueness constraint.

## Lecture indexes and history

| Collection | Declared index keys and constraint |
|---|---|
| `lecture_schedules` | Unique `id`; `(allocation_id, status, scheduled_date)`; `(faculty_id, status, scheduled_date)`; `(batch_id, status, scheduled_date)`; `(subject_id, status, scheduled_date)`; `(status, scheduled_date, start_time)`. |
| `lecture_deliveries` | Unique `id`; unique `schedule_id` (one delivery per lecture); `(delivered_by_faculty_id, actual_date)`. |

Schedule changes append before/after snapshots with actor and timestamp to the schedule. Cancellation/restore preserve the same schedule document; a completed lecture cannot be rescheduled or cancelled. Actual delivery lives in a separate record and is inserted atomically with the completed status. No recurrence documents, venue master, room lock, or syllabus mutation is created.

## Status, archival, and versioning

Academic and subject records use status fields; most related history is retained through inactive/archived states or application-level references. Syllabus and resource statuses are `draft`, `published`, and `archived`; published resources are read-only and replacement creates a later version, retaining the archived version and its file reference. Resource replacement uses compensating status updates rather than a MongoDB transaction. Resource categories use `active`/`archived`; permanent resource deletion is not exposed. Indexes enforce the declared resource family/version and category-name uniqueness when successfully installed.

## Seed and migration behavior

- Startup index creation is attempted by `ensure_indexes`; failures are logged and startup continues. No migration framework is present.
- Lecture schedule mutations require transaction-capable MongoDB (replica set or mongos). A global guard serializes these write transactions; on standalone MongoDB, writes fail with an explicit 503 rather than silently bypassing conflict protection.
- `seed_academic_structure()` and `seed_subject_configuration()` use `$setOnInsert` upserts so existing edits are not overwritten by those seeds.
- Academic and subject fallback configuration remains in `academic_data.py`; it is source/default data and is not a second runtime master store.
- The legacy startup account-replacement path is disabled. `DEMO_MODE` only gates the separate `/auth/demo-login` route; it does not run the new local seed.
- The explicit demo seed requires `APP_ENV=development`, `ALLOW_DEMO_SEED=true`, `DB_NAME=cdoe_demo_local`, and a local non-SRV MongoDB host. It uses stable IDs/ownership markers, never clears collections, reuses active Super Admin credentials unchanged, and rejects non-owned ID/natural-key conflicts.
- Demo seed files use the existing private `resource_storage.py` path and resource/Question Paper publication workflows. The read-only validator checks reference integrity, published state, file presence, portal scope, and declared indexes.
- See [Collection ownership and relationships](COLLECTIONS.md) and [Local demonstration environment](../development/DEMO_ENVIRONMENT.md) for the actual commands and account setup.
- Index changes are not a formal migration; existing conflicting data can prevent a unique index from being created. Verify production data/index state before rollout.
- Student and faculty portal integration adds no new database collections, indexes, or seed records.
- Resource upload bytes default to `backend/storage/resources`, which is excluded from Git. `RESOURCE_STORAGE_DIR` can override the local path. Backups must cover both MongoDB metadata and local resource files; storing file bytes in MongoDB or hosted object storage is not implemented.
