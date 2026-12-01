# Development Setup

## Toolchain and dependencies

- Use Node.js 22 and pnpm 10.34.3 from `.mise.toml`.
- Python environment dependencies are pinned in `backend/requirements.txt`; run the backend from `backend/` because modules use local top-level imports.
- MongoDB must be reachable by the backend.
- The frontend is Vite; its configured port defaults to 8443 (from `PORT`), with host default `0.0.0.0`.

## Frontend

From the repository root, install from the lockfile, set the API URL for a real backend, then run Vite:

```powershell
pnpm install --frozen-lockfile
$env:VITE_BACKEND_URL = "http://127.0.0.1:8000"
pnpm dev
```

Without `VITE_BACKEND_URL` in development, Axios enables the local demo adapter. Feature coverage in that adapter is partial; portal subject/syllabus/profile and backend resource/paper/schedule workflows are not simulated.

## Backend

Create and activate a virtual environment, install the pinned requirements, configure `backend/.env`, and start FastAPI:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn server:app --reload --host 127.0.0.1 --port 8000
```

Required and optional variables are listed in [Environment Variables](ENVIRONMENT_VARIABLES.md). Backend API paths are under `/api`; use the [endpoint reference](../api/ENDPOINT_REFERENCE.md).

## Testing

The backend test scaffold uses pytest, which already appears in `backend/requirements.txt`. From repository root, during the explicitly authorized testing phase:

```powershell
python -m pytest
```

There is no configured frontend test runner. Do not treat test plans as executable coverage. See [Test Strategy](../testing/TEST_STRATEGY.md).

## Configuration and security

`.gitignore` excludes `.env*`, `node_modules/`, and build/cache artifacts. Never commit actual credentials. Startup runs index creation and the existing idempotent academic default functions. The new demo account/data seed is an explicit separate command and requires its own local database/opt-in guard. See [Database Schema Reference](../database/SCHEMA_REFERENCE.md) before altering data and [Local demonstration environment](DEMO_ENVIRONMENT.md) before seeding.
