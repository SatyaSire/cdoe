# CDOE Student Hub

The CDOE Student Hub is a React web application and FastAPI backend for University of Mumbai Centre for Distance and Online Education academic and administrative workflows. The current academic configuration targets the M.Sc. Computer Science programme. This repository contains both implemented modules and navigation placeholders; see the [module inventory](docs/modules/MODULE_INVENTORY.md) for the actual status.

## Technology

- Frontend: React 19, Vite 8, React Router 7, Tailwind CSS 4, Radix UI-based shared components.
- Backend: FastAPI, Pydantic 2, Motor/PyMongo, MongoDB.
- Authentication: JWT bearer credentials backed by MongoDB sessions.
- Frontend package manager/toolchain: pnpm 10.34.3 and Node.js 22, as specified by `.mise.toml`.
- Backend dependencies: pinned in `backend/requirements.txt`.

## Repository map

```text
backend/                 FastAPI routes, authentication, MongoDB services and seed data
src/App.jsx              React Router registration and role route composition
src/config/              Role navigation and route metadata
src/components/          Shared layout, guards, common components and UI primitives
src/pages/               Existing module pages, dashboards and placeholders
src/lib/                 Axios API client, auth provider and local demo adapter
docs/                    Architecture, API, database, security, module and testing docs
backend/tests/           Pytest fixtures and API/service test coverage
```

## Prerequisites

- Node.js 22 and pnpm 10.34.3 for the frontend.
- Python compatible with the versions of FastAPI and the other pinned packages in `backend/requirements.txt`.
- A reachable MongoDB database.
- Backend environment variables described in [environment configuration](docs/development/ENVIRONMENT_VARIABLES.md).

## Local development

### Frontend

From the repository root:

```powershell
pnpm install --frozen-lockfile
$env:VITE_BACKEND_URL = "http://127.0.0.1:8000"
pnpm dev
```

When `VITE_BACKEND_URL` is unset in development, `src/lib/api.js` enables the local demo adapter. Student/Faculty portal subjects, syllabus and profile, Syllabus Management, Faculty Assignments & Teaching Coverage, Lecture Scheduling & History, Learning Resources, and Question Paper Management require the real backend; the adapter does not generate fictional academic or paper records. For an isolated MongoDB-backed workflow using shared records, follow [Local demonstration environment](docs/development/DEMO_ENVIRONMENT.md).

### Backend

Configure the required environment variables, then run from `backend/`:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn server:app --reload --host 127.0.0.1 --port 8000
```

The API is mounted below `/api`. FastAPI's default interactive schema routes are available unless disabled by the runtime configuration.

### Environment and database

`backend/db.py` loads `backend/.env`, then requires `MONGO_URL` and `DB_NAME`. `JWT_SECRET` is also required when authentication code is imported. Optional email, CORS, demo, application URL, and resource-storage path variables are documented in the environment guide. Learning Resources and Question Paper Management share local file storage under `backend/storage/resources` by default; configure a private persistent `RESOURCE_STORAGE_DIR` for development/operations and back it up with MongoDB. Keep real environment files out of version control; `.gitignore` excludes `.env*` and the default upload directory.

The backend creates indexes during startup and calls idempotent `$setOnInsert` academic/subject seed functions. Startup no longer replaces demo account documents. The explicit local demo seeder is separate, guarded by development/local-database checks and an opt-in variable; it does not clear collections or overwrite non-owned records. Review [database architecture](docs/database/SCHEMA_REFERENCE.md) and [demo environment instructions](docs/development/DEMO_ENVIRONMENT.md) before using it.

## Development commands

```powershell
pnpm dev
pnpm build
pnpm format
```

Backend test command (do not run until the user starts the testing phase):

```powershell
python -m pytest
```

No frontend component-test framework or script is configured. Dependency-free Node built-in tests cover route/layout/dashboard/placeholder/resource/portal source wiring; pytest covers backend API behavior. See the [test strategy](docs/testing/TEST_STRATEGY.md). Tests have not been run for the current portal integration.

## Documentation

- [System architecture](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Frontend architecture and application shell](docs/architecture/FRONTEND_ARCHITECTURE.md)
- [Module integration matrix](docs/architecture/MODULE_INTEGRATION_MATRIX.md)
- [API endpoint reference](docs/api/ENDPOINT_REFERENCE.md)
- [Database schema and indexes](docs/database/SCHEMA_REFERENCE.md)
- [Collection ownership and relationships](docs/database/COLLECTIONS.md)
- [Security and access control](docs/security/ACCESS_CONTROL.md)
- [Module inventory](docs/modules/MODULE_INVENTORY.md)
- [Faculty Assignments & Teaching Coverage](docs/modules/FACULTY_ASSIGNMENTS_TEACHING_COVERAGE.md)
- [Student Portal](docs/modules/STUDENT_PORTAL.md)
- [Faculty Portal](docs/modules/FACULTY_PORTAL.md)
- [Lecture Scheduling & Lecture History](docs/modules/LECTURE_SCHEDULING_HISTORY.md)
- [Learning Resources](docs/modules/LEARNING_RESOURCES.md)
- [Question Paper Management](docs/modules/QUESTION_PAPER_MANAGEMENT.md)
- [Development setup](docs/development/DEVELOPMENT_SETUP.md)
- [Local demonstration environment](docs/development/DEMO_ENVIRONMENT.md)
- [Testing strategy](docs/testing/TEST_STRATEGY.md)
- [Roadmap](docs/PROJECT_ROADMAP.md)
- [Technical debt](docs/TECHNICAL_DEBT.md)

Copilot Agent-specific change and testing rules are in [AGENTS.md](AGENTS.md).
