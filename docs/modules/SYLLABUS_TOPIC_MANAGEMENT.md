# Syllabus and Topic Management

## Purpose and integration

The Super Admin manages syllabus versions for existing subject allocations. The page is `src/pages/admin/SyllabusManagement.jsx`, mapped from the existing syllabus and “Units, Chapters & Topics” navigation entries in `src/App.jsx`. The API is `backend/syllabus_routes.py`, with hierarchy metrics/enrichment in `backend/syllabus_service.py`. The router is mounted under `/api/admin/syllabuses`.

Academic masters are not duplicated. Each syllabus document references a `subject_allocations.id`; that allocation supplies programme, academic year, batch, semester, and subject relationships.

## Hierarchy and persistence

```text
Programme → Academic Year / Batch → Semester → Subject Allocation
  → Syllabus version
      → embedded Units → Chapters → Topics → Subtopics
```

Each version is a document in `syllabuses`; child records are embedded with application IDs, status, display order, and audit metadata. Units and chapters have local unique numbers validated within their parent; topics/subtopics are ordered using display order. Academic master links are resolved when the API returns details/list rows.

Syllabus fields currently include title, description, allocation ID, integer version, effective academic year ID, effective date, draft/published/archived status, creator/updater IDs and timestamps, publish/archive metadata, and embedded units. Unit/chapter/topic fields include title, description, learning objectives, estimated hours, display order and status; unit/chapter also have numbers. Subtopics include title, description, display order and status.

## Lifecycle and invariants

- First creation makes version 1 as a draft for an active allocation. An offering with any syllabus history cannot be recreated as a fresh version 1.
- Draft metadata and children can be edited. Publishing makes the version read-only through syllabus endpoints.
- A new explicit version clones the selected version into a draft with the next version number; only one draft per offering is allowed.
- Archiving preserves a version and its content; child nodes can be archived/restored inside drafts without deleting descendants.
- Reordering sends every sibling ID once and updates order without replacing child content.
- A unique `(allocation_id, version)` index and a partial unique draft-per-allocation index are declared. Index installation failures are logged and do not stop startup.
- Subject allocation deletion and offering identity changes are blocked when syllabus history references the offering. Changing the programme relationship of a referenced subject is also blocked.

## Metrics

The API computes active unit, chapter, topic, and subtopic counts; summed estimated hours across active units/chapters/topics; and a structural configuration percentage. Archived children are excluded. This percentage means configured hierarchy fields/child structures only; it is **not** a measure of teaching completion, faculty coverage, or student progress.

## Security, errors, and data flow

All syllabus endpoints use `require_roles("super_admin")`. The UI loads backend metadata/list, requests existing allocations for a selected academic context, and uses the existing Axios helper/toasts. Routes validate active allocation references, relationship consistency, effective year, ISO date, parent-child membership, unique numbering, status values, and complete reorder ID sets. Expected errors include 422 validation, 404 missing records, and 409 duplicate/immutable/stale draft conflicts.

## Limitations

- The module is backend-connected only; `src/lib/localDemoApi.js` has not been extended and no fictional syllabus content is supplied.
- The nested hierarchy is embedded in a single syllabus document; large syllabus document limits and concurrent edits should be monitored.
- A new draft copies the prior effective year/date and full tree; the user can edit draft metadata afterward.
- The API returns one latest-version row per allocation, while version history is fetched separately.
- Faculty assignments use the same subject allocation reference but do not attach a syllabus version. Completed lecture delivery can reference a published syllabus version and active hierarchy-node IDs for the same allocation. Those references are immutable snapshots on the delivery record; the lecture workflow does not modify published syllabus content, set topic completion statuses, or claim student progress.
