# Authentication

**Purpose:** student registration, sign-in, session identity, workspace selection, and password recovery.

**Frontend:** `src/pages/auth/`, `src/lib/auth.jsx`, `src/lib/api.js`, `src/components/routing/guards.jsx`.

**Backend:** auth/registration endpoints in `backend/server.py`; password, JWT, role, and current-user helpers in `backend/auth_core.py`.

**Data:** `users` holds accounts; `sessions` provides revocable session IDs; `password_resets` stores reset token hashes and expiration/use metadata. See [database schema](../database/SCHEMA_REFERENCE.md).

**Permissions/flow:** public register/login/reset endpoints; authenticated logout/current-user/workspace switch; role-restricted workspace APIs. New student registration creates a pending student after academic and consent validation.

**Limitations:** browser access token is stored in localStorage. Demo login is optional and environment-gated. No refresh token flow or global API rate limiting was found in the inspected code.
