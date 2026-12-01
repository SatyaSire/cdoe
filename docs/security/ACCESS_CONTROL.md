# Security and Access Control

## Authentication

The public routes include registration, login, optional demo login, password reset initiation/validation/completion, and academic metadata used by registration. See the actual methods and paths in the [API reference](../api/ENDPOINT_REFERENCE.md).

`auth_core.py` uses FastAPI HTTP bearer credentials, JWT HS256, a required `JWT_SECRET`, and `sessions` records. The current user is reloaded from `users`; role membership, faculty suspension, account activation, and session existence are checked server-side. Passwords are bcrypt-hashed. Public user serialization removes `password_hash`, `jti`, lockout fields, and other listed internals.

## Role gates observed

| Role | Server-side behavior found |
|---|---|
| `super_admin` | Admin dashboard, registrations/actions, faculty administration and assignments/coverage, academic configuration, subjects/allocations/credits, syllabus management, all Learning Resources operations, and Question Paper review/publication/archive/restore/download. |
| `student` | Registration status and resubmission; academic subject/syllabus/resource/Question Paper/lecture routes require approved status. Portal subject display preserves the authenticated enrollment snapshot; syllabus reads are published-only and allocation-scoped. Learning Resources and Question Paper list/detail/download keep their distinct audience/status/enrollment checks. Lecture schedules hide cancelled records and match the student's enrollment. Profile reads/updates target the authenticated user; only mobile and country code can be changed. |
| `faculty` | Faculty dashboard and portal routes require faculty role. Subject/syllabus scope is derived from active assignments on the authenticated faculty profile and validated allocations; faculty cannot edit assignments or syllabus versions. Lecture schedules/list/detail are restricted to the authenticated faculty ID; only assigned faculty can record their own delivery. Learning Resources and Question Paper access retain their existing audience/assignment/permission/ownership rules. Profile reads/updates target the authenticated user; only mobile and country code can be changed. |
| `representative` | Representative dashboard requires representative role. |

The frontend guards route navigation but server-side dependencies enforce API access. Stored faculty permission labels are not equivalent to demonstrated endpoint-level granular authorization.

## Additional safeguards and configuration

- Five failed login attempts trigger a temporary 15-minute lock.
- Reset tokens are SHA-256 hashed in storage, expire after 60 minutes, are marked used, and successful password reset revokes user sessions.
- Registration validates personal information, academic offering, password strength, consent checkboxes, and duplicate email/mobile records.
- Admin routes use Pydantic models and relationship validation; syllabus handlers validate offering relationships and parent-child membership.
- Faculty assignment routes independently enforce the Super Admin role, require an active faculty account and active valid subject allocation, check related programme/year/batch/semester/subject references, validate date ranges, and reject duplicate active assignments for the same faculty/offering. Coverage excludes inactive faculty and assignments outside their effective dates.
- Lecture endpoints enforce server-side role and record scoping. Scheduling requires an active faculty account and an active embedded assignment that matches the exact valid allocation and schedule date. Completion checks the delivering faculty's active assignment and accepts syllabus references only from a published version for that offering. Student responses omit admin audit and delivery notes.
- Learning Resources endpoints enforce role and record scope on every list, detail, and download request. Uploads use a 20 MiB limit, extension/MIME allowlist, content-signature checks, generated storage names and safe-key path resolution; downloads use attachment disposition and `X-Content-Type-Options: nosniff`. Only HTTP(S) external links are accepted. There is no permanent delete API.
- Question Paper endpoints enforce role, allocation, enrollment, and record scope on list, detail, lifecycle and download requests. Uploads reuse the private resource storage allowlist, signature/MIME/extension validation, generated keys, size cap and safe-key resolution. Students can only download published records matching their enrollment; status and review endpoints reject unauthorized roles and invalid transitions. Paper authors cannot review their own submissions.
- `/api/portal/subjects` and `/api/portal/syllabuses` derive access from the authenticated user and existing enrollment/assignment allocation resolvers; caller-supplied allocation IDs are selectors only, and an out-of-scope syllabus selection returns 404. Syllabus responses include published records and active hierarchy nodes only.
- `/api/portal/profile` uses an allowlist and never returns `password_hash`, `mobile_digits`, faculty permissions, or assignment administration controls. `/api/portal/profile/contact` accepts only `mobile` and `country_code`; extra profile fields are rejected, country/digit length is checked, and duplicate numbers are rejected. Email, academic identity, approval state, account state, faculty identity, and assignments cannot be updated through this endpoint.
- Schedule writes use a transaction and a shared guard document to serialize conflict checks. MongoDB must support transactions (replica set or mongos); unsupported standalone deployments receive an explicit service error instead of bypassing overlap checks.
- `CORS_ORIGINS` defaults to `"*"` in `server.py`; configure deployment origins explicitly.
- `.env*` is excluded by `.gitignore`. Required/optional names are listed without values in the [environment guide](../development/ENVIRONMENT_VARIABLES.md).
- The explicit demo seed is restricted to `APP_ENV=development`, `DB_NAME=cdoe_demo_local`, a local non-SRV MongoDB URI, and `ALLOW_DEMO_SEED=true`; the validator uses the same local database identity checks but is read-only. Neither script prints credentials or connection strings.
- Seed-owned demo records use deterministic identifiers and an internal `demo_seed` marker. Existing non-owned users and academic records are not updated. Existing Super Admin accounts are reused without password changes; new account passwords are supplied through untracked local environment configuration and hashed with the existing bcrypt helper.
- Automatic startup replacement of demo user documents is disabled. `DEMO_MODE` only enables the separate demo-login route; connected demo accounts should use normal email/password login with the real backend.
- Seed and validation tools must run only against an isolated `cdoe_demo_local` database. Lecture scheduling still requires a transaction-capable MongoDB deployment; the seed does not bypass that control.

## Risks/controls not established by inspection

Tokens are stored in browser localStorage. No general rate-limit middleware, CSRF mechanism, platform-wide audit trail beyond workflow-specific histories such as Question Papers, refresh-token flow, or field-level encryption was found in the inspected application. These are review items, not claims that the current deployment is exposed; deployment controls and threat model require verification.
