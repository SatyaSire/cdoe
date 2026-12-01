# Coding Standards

## General

- Follow the established patterns in the relevant module before adding abstractions.
- Make small, scoped changes; preserve unrelated behavior and historical data.
- Use existing dependencies and shared components. Avoid generated duplicate modules.
- Keep error paths explicit and user-visible; do not convert failed requests into successful-looking empty data.
- Do not add business mock data to real backend workflows.

## Frontend

- React JSX pages live under `src/pages/`; shared UI primitives are in `src/components/ui/`.
- Use `@/` alias imports and existing API client `api`/`errText` in `src/lib/api.js`.
- Use shared layout, `PageHeader`, `StatCard`, status badges, dialogs, tables, and Sonner toasts where they fit.
- Keep Tailwind CSS v4 usage consistent with project palette and global base-layer guidance in root `AGENTS.md`.
- Connect routes through `src/App.jsx` and navigation through `src/config/navigation.js`; don't remove existing entries.
- Keep shared shell changes in `src/components/layout/`; menu group edits must preserve `routesForRole` paths and role visibility. Do not expose placeholder search/notification UI as functional.

## Backend

- FastAPI routers are organized by domain in route modules and included in `backend/server.py`.
- Use shared `db` from `backend/db.py`, async Motor operations, Pydantic request models, `HTTPException`, and `require_roles`/approved-student dependencies.
- Reuse existing academic/subject IDs, validation helpers, and service patterns.
- Preserve compatibility contracts and existing collection semantics.
- New database indexes belong in `INDEXES` in `backend/server.py`; index failures are logged currently, so document deployment implications.

## Tests and docs

- Add pytest coverage for backend changes when the repository has compatible dependencies.
- There is no frontend component-test runner currently. Pure navigation helpers have a dependency-free Node built-in regression test; do not add a component runner or packages without explicit approval.
- Do not run tests, builds, or browser QA until the user explicitly starts the testing phase.
- Update relevant API, schema, security, module, and limitations docs in the same feature change.
