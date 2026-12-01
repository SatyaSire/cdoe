# System Architecture

## Implemented shape

The application is a browser-based React SPA and a separately run FastAPI service. The browser requests JSON from the backend using the Axios instance in `src/lib/api.js`; the API base is `VITE_BACKEND_URL` plus `/api`. The frontend can instead use `localDemoAdapter` in development when no backend URL is configured.

```text
React pages
  ├─ AuthProvider / React Router role gates
  ├─ AppLayout (persistent collapsible desktop sidebar + responsive header)
  ├─ UI primitives and api.js
  └─ localDemoApi.js (development fallback for supported endpoints only)
                  │ HTTP JSON + bearer token
                  ▼
FastAPI server.py (/api)
  ├─ authentication and registration handlers
  ├─ academic_routes.py
  ├─ subject_routes.py
  ├─ syllabus_routes.py
  ├─ faculty_assignment_routes.py
  ├─ lecture_routes.py
  ├─ resource_routes.py
  └─ question_paper_routes.py
        │ services
        ▼
MongoDB through shared Motor database handle (backend/db.py)
```

`server.py` constructs the FastAPI app, mounts the API router, configures CORS, declares indexes, and runs startup seeding. Academic and subject routers are mounted under `/api/admin/academic` and `/api/admin/subjects`; syllabus routes are mounted under `/api/admin/syllabuses`.
Faculty assignment and coverage routes are mounted under `/api/admin/faculty-assignments`. They extend `users.faculty_profile.assignments`, retaining the existing faculty-profile API and its embedded history; no new assignment collection is created.
Lecture routes are mounted under `/api/lectures`. `lecture_schedules` stores individual appointments with embedded schedule-change history; `lecture_deliveries` stores actual teaching records separately. Both collections reference existing subject allocations, faculty assignments and published syllabus versions. A transaction guard document serializes schedule writes to protect conflict checks.
Learning Resources routes are mounted under `/api/learning-resources`; `resource_service.py` resolves existing enrollment, assignment, subject-allocation and academic records, while `resource_storage.py` keeps upload bytes in local development storage outside MongoDB. Question Paper routes are mounted under `/api/question-papers`; their own role checks and service layer reuse the same academic-scope helpers and private storage adapter without using Learning Resources audience rules.

## Current module inventory

See [Module Inventory](../modules/MODULE_INVENTORY.md) for frontend/backend file locations, collections, integrations, status, and limitations. Navigation entries do not imply an implemented module.

## Shared shell and navigation

`src/components/layout/AppLayout.jsx` owns a CSS Grid with a desktop `264px`/`72px` sidebar track and a `minmax(0, 1fr)` content track; `Sidebar.jsx` renders role-configured static groups and `Topbar.jsx` handles workspace/profile actions. Mobile uses the existing Radix Sheet separately. Role route definitions and visible groups come from `src/config/navigation.js`; old resource paths redirect to the consolidated module. Shared base styles provide keyboard focus, disabled and pressed feedback. Search and live notifications are not implemented.

See the [Module Integration Matrix](MODULE_INTEGRATION_MATRIX.md) for implemented cross-module data relationships and placeholder-only areas.

## Data flow and constraints

- User, registration, and faculty records share `users`; academic structures, subjects, allocations, and syllabuses use separate MongoDB collections.
- Student registration snapshots selected subjects and credits inside `users.academic.enrollment`; current catalogue/credit changes do not rewrite that embedded snapshot.
- Syllabus documents reference a `subject_allocations.id`; their unit/chapter/topic/subtopic tree is embedded in the syllabus version document.
- Faculty assignments reference active academic offerings by ID but remain embedded with each faculty profile for backward compatibility. Coverage excludes inactive faculty, non-active assignments, invalid/archived offerings, and assignments outside their effective date range.
- Published syllabus versions are intended to be read-only. New changes are made from an explicit draft version.
- Lecture scheduling validates active faculty assignments and academic references. Delivery snapshots actual date/time and faculty separately; only published syllabus hierarchy references may be recorded. Schedule status never changes just because a scheduled time has passed.
- Learning Resources documents reference existing `subject_allocations`, academic master IDs, categories, and users; student visibility resolves the stored enrollment snapshot against active offerings, while faculty visibility resolves active assignments. Uploaded bytes are written to local storage, not MongoDB.
- Question Paper version documents in `question_papers` reference validated `subject_allocations` and snapshot academic labels. `family_id` and version identify immutable revisions; each file uses the shared private storage adapter. Faculty creation/submission is permission and assignment scoped; approved students see only published papers matching enrollment. Review data is hidden from students.
- Super Admin can manage all schedules; faculty can list only their own and record their own deliveries; approved students can read schedules only for their enrolled batch, semester, programme and subjects. Administrative write operations remain server-authorized.
- The frontend currently has no syllabus behavior in the local demo adapter.
- Lecture scheduling and reporting require the backend; the local demo adapter intentionally contains no fictional lecture or delivery records.
- Learning Resources requires the backend and MongoDB. Its local development file path defaults to `backend/storage/resources` and can be overridden with `RESOURCE_STORAGE_DIR`; the demo adapter does not provide simulated resource records.
- Question Paper Management requires the backend and MongoDB; its files use the same private local storage configuration and it has no local demo data. Examination scheduling is not implemented and must later pin a published paper ID/version.

## Runtime limitations

- The frontend and backend have independent development commands; no process supervisor or deployment configuration is present in the repository.
- No migration framework or automated database migration history is present.
- Several dashboard responses contain illustrative or placeholder values, as marked in their implementations.
- Product areas present only as placeholders are listed in the module inventory and roadmap.
