# Authentication Architecture

## Sign-in and session lifecycle

The server validates credentials against `users`, hashes passwords with bcrypt, and issues a JWT containing a session ID and active workspace. A corresponding `sessions` document is created. `get_current_user` validates the JWT, checks the session still exists, then re-derives role/status from the database user record. Logout and workspace switching revoke the current session; switching creates a new token for the selected role.

The client auth provider stores the returned token via `src/lib/api.js`, refreshes user/workspace state through `/api/auth/me`, and clears the token on protected 401 responses. Exact storage is browser `localStorage` under the `cdoe_token` key.

## Registration and password recovery

Student registration is reached from the public `/register` route linked by the login page. Its metadata-driven form validates personal/academic/account input, confirms a valid managed academic offering and selected elective, hashes the password, and creates a pending student record. A failed or incomplete `/academic/meta` response is shown as a retryable error state; it no longer bypasses the loading state and renders an empty wizard. Password reset requests return a generic response, store only a SHA-256 token hash with expiry/use state, send the raw token by email, and invalidate sessions after a successful reset.

## Authorization

- Backend APIs use `get_current_user`, `require_roles(...)`, or `require_approved_student`. Super Admin CRUD for academic, subject, and syllabus routes is protected by `require_roles("super_admin")`.
- Faculty and student role endpoints are server-side role gated; approved student dashboard uses `require_approved_student`.
- The React app uses `ProtectedRoute`, `RoleRoute`, and `ApprovedStudentRoute`. These client guards improve navigation but do not replace backend authorization.
- Faculty profile permission values are stored and surfaced in faculty management. The inspected implemented faculty APIs rely on role-level checks; granular permission checks are not established in the inspected routes.

## Implemented safeguards

- bcrypt password hashing; `public_user` removes password/internal authentication fields.
- JWT bearer token parsing and server-side session existence check.
- Account active/suspended checks on current-user resolution.
- Login failure counter and temporary lock after five failed attempts.
- Password reset token hashing, 60-minute expiry, one-use state, and session revocation.
- Server-side Pydantic validation and role checks.

## Configuration and limits

`JWT_SECRET` is required; MongoDB configuration is required; email/CORS/application URL settings are documented in [Environment Variables](../development/ENVIRONMENT_VARIABLES.md). The frontend stores access tokens in localStorage. Rate limiting beyond the login lock and additional request/CSRF controls were not found in the inspected implementation; deployments should review reverse-proxy and origin configuration.
