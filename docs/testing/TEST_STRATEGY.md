# Test Strategy

## Current foundation

- `backend/requirements.txt` already declares `pytest`, `pytest-xdist`, and `httpx`.
- `pytest.ini` points pytest at `backend/tests` and adds `backend` to the Python import path.
- `backend/tests/conftest.py` provides an in-memory Mongo-like fake and constructs a FastAPI test app with the existing domain routers and an overridable authenticated user.
- `backend/tests/test_syllabus_management.py` contains service metric and route-level API cases for draft creation/duplicate rejection, authorization, edit/version/publish immutability, hierarchy CRUD/reordering/archive/restore, and allocation protection.
- `backend/tests/test_faculty_assignments.py` covers assignment creation, duplicate prevention, inactive/missing references, history, reassignment retention, status transitions, coverage, and Super Admin authorization.
- `backend/tests/test_lecture_management.py` covers schedule references, faculty assignment eligibility, time/date validation, overlap boundaries and resource conflicts, reschedule/cancel/restore history, delivery separation and duration, published syllabus references, role scoping, and delivery-derived hours.
- `backend/tests/test_learning_resources.py` adds API cases for academic reference validation, categories, draft changes, publish/archive/restore, audience visibility, faculty permissions, upload validation/download, metadata-failure cleanup, version replacement, pagination/filters, and approved-student access.
- `backend/tests/test_question_papers.py` covers question-paper lifecycle, self-review denial, academic references, faculty permission/assignment, student enrollment scope, private download, upload cleanup, search/filter/pagination, summary counts and version replacement.
- `backend/tests/test_academic_portal.py` covers enrollment snapshot scope, approved-student access, published-only syllabus visibility, faculty active-assignment scope, profile allowlisting/contact-field restrictions, and authenticated dashboard data.
- `backend/tests/test_registration.py` covers the registration API pending-account success path, password validation, duplicate email rejection, and the legacy faculty-assignment soft-delete contract.
- `backend/tests/test_demo_seed.py` covers explicit local-environment guards, stable ownership/idempotency, non-owned record conflict protection, pending-student enrollment separation, syllabus-tree/file construction, role-scoped content relationships, and partial failure reporting.
- `backend/tests/test_demo_validation.py` checks that the read-only validator does not mutate the fake database.
- **This suite has not been executed.** These files are a scaffold, not verified evidence.

The demo-seed tests were created but have not been executed. No seed or validation script has been run.

## Commands for the testing phase

From repository root:

```powershell
python -m pytest
python -m pytest backend/tests/test_syllabus_management.py
python -m pytest backend/tests/test_faculty_assignments.py backend/tests/test_registration.py
python -m pytest backend/tests/test_lecture_management.py
python -m pytest backend/tests/test_question_papers.py
python -m pytest backend/tests/test_academic_portal.py
```

The first uses `pytest.ini`. Do not run these commands until the user explicitly authorizes testing.

## Coverage direction

### Backend unit tests

Test pure validation/metric helpers and service transformations without touching a live database. Keep tests independent of startup seed behavior and external credentials.

### API integration tests

Use an isolated FastAPI app, override the existing auth dependency, and use an in-memory/fake database. Cover success/error response contracts, role restrictions, reference validation, duplicate constraints, status transitions, and related-module protections.

### Frontend

No frontend component-test framework, test libraries, or test script are configured in `package.json`. `src/config/navigation.test.js` uses Node's built-in `node:test` and `node:assert` to check role route inventory, account routes, static navigation groups, legacy resource redirects, nested path matching, and distinct lecture destinations. `src/components/layout/shell-structure.test.js` checks source structure for the desktop grid track, compact sidebar/header wiring, placeholder/dashboard states, mobile drawer wiring, reduced-motion support, shared interactions, and top-bar controls. `src/pages/resources/LearningResources.test.js` checks API wiring, pagination/filter values and role-gated controls; `src/pages/examinations/QuestionPaperManagement.test.js` checks Question Paper API and lifecycle wiring; `src/pages/portal/AcademicPortal.test.js` checks portal API/navigation/download wiring and dashboard source contracts. These source tests do not render React or validate visual behavior.

After explicit authorization, these focused files can be executed with `node --test src/config/navigation.test.js src/components/layout/shell-structure.test.js src/pages/resources/LearningResources.test.js src/pages/examinations/QuestionPaperManagement.test.js src/pages/portal/AcademicPortal.test.js`. Before component interaction coverage is required, select an approved runner and dependency plan; do not treat static source assertions as browser or component verification.

### API contract and regression

After separate approval to test, compare documented methods/paths/payloads against FastAPI routes and exercise registration, faculty, academic configuration, subject allocation, assignment/coverage, portal profile/subject/syllabus reads, lecture schedules/deliveries, Learning Resources, and Question Paper Management. Include regressions for enrollment snapshots, published syllabus filtering, contact-only profile edits, resource audience/assignment scope, Question Paper faculty permissions and student scope, self-review denial, review/publish transitions, immutable versions, file cleanup/download authorization, legacy assignment compatibility, transaction support/concurrent overlap checks, demo adapter scope, and unrelated navigation.

The demo-data test set should additionally exercise seed opt-in/database identity, idempotency, ownership conflicts, partial failures, published content/file relationships, student and faculty visibility, schedule references, and validator read-only behavior. Run the seed and validation scripts only after review and only against the isolated local `cdoe_demo_local` database.

## Current gaps

- No frontend unit/component test infrastructure.
- No complete API schema/contract snapshot or CI workflow was found.
- The added backend fake intentionally supports only the operations used by these tests; it is not a MongoDB emulator. Add a dedicated isolated Mongo integration job only if the project explicitly adopts and configures one.
