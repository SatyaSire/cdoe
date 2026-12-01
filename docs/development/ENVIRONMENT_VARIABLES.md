# Environment Variables

No values below are production credentials. Create the backend environment file locally and keep it untracked.

| Variable | Required | Read by | Purpose / observed behavior |
|---|---:|---|---|
| `MONGO_URL` | Yes | `backend/db.py` | MongoDB connection URI. |
| `DB_NAME` | Yes | `backend/db.py` | MongoDB database name. |
| `JWT_SECRET` | Yes | `backend/auth_core.py` | JWT signing secret. Use a high-entropy private value. |
| `APP_ENV` | Demo tooling | `backend/seeds/safety.py` | Demo seed and validator require the exact value `development`. |
| `ALLOW_DEMO_SEED` | Seed only | `backend/seeds/safety.py` | Must be `true` to run the write-capable local seed command. Not required by the read-only validator. |
| `DEMO_SEED_SUPER_ADMIN_PASSWORD` | Conditional | `backend/seeds/config.py` | Private initial password if no active Super Admin exists and the seed must create its own administrator. Existing administrator credentials are never changed. |
| `DEMO_SEED_STUDENT_1_PASSWORD` | Conditional | `backend/seeds/config.py` | Private initial password for the first approved demo student, when the account must be created. |
| `DEMO_SEED_STUDENT_2_PASSWORD` | Conditional | `backend/seeds/config.py` | Private initial password for the second approved demo student, when the account must be created. |
| `DEMO_SEED_STUDENT_3_PASSWORD` | Conditional | `backend/seeds/config.py` | Private initial password for the third approved demo student, when the account must be created. |
| `DEMO_SEED_PENDING_STUDENT_PASSWORD` | Conditional | `backend/seeds/config.py` | Private initial password for the pending demo student, when the account must be created. |
| `DEMO_SEED_FACULTY_1_PASSWORD` | Conditional | `backend/seeds/config.py` | Private initial password for the first demo faculty account, when the account must be created. |
| `DEMO_SEED_FACULTY_2_PASSWORD` | Conditional | `backend/seeds/config.py` | Private initial password for the second demo faculty account, when the account must be created. |
| `RESOURCE_STORAGE_DIR` | No | `backend/resource_storage.py` | Local filesystem directory for Learning Resources file bytes; defaults to `backend/storage/resources`. Keep this location private and back it up alongside MongoDB metadata. |
| `APP_BASE_URL` | No | `backend/server.py` | Base URL used to construct password reset links; trailing slash is removed. |
| `CORS_ORIGINS` | No | `backend/server.py` | Comma-separated CORS origins; code defaults to `*`. Configure explicitly for deployment. |
| `DEMO_MODE` | No | `backend/seed.py`, `backend/server.py` | Defaults to false. When true, the separate `/auth/demo-login` feature gate is enabled. Startup no longer creates or replaces demo accounts. The new seed accounts use normal email/password login; keep this false for the connected local demonstration. |
| `EMERGENT_EMAIL_KEY` | No | `backend/email_service.py` | Email provider integration key; inspect deployment provider configuration before use. |
| `EMAIL_FROM_NAME` | No | `backend/email_service.py` | Sender display name; defaults to `CDOE Student Hub`. |
| `EMAIL_REPLY_TO` | No | `backend/email_service.py` | Optional reply-to address. |
| `VITE_BACKEND_URL` | No | `src/lib/api.js` | Backend origin; frontend appends `/api`. When empty in development, local demo adapter is enabled. |
| `PORT` | No | `vite.config.ts` | Vite dev/preview port; defaults to 8443. |
| `FIGMA_PUBLIC_URL` | No | `vite.config.ts` | Optional public base path for built assets. |
| `FIGMA_DEV_SERVER_HOST` | No | `vite.config.ts` | Optional dev/preview host override. |

The seed tools also require `DB_NAME=cdoe_demo_local` and an `MONGO_URL` whose hostname is exactly `localhost`, `127.0.0.1`, or `::1`; SRV URIs and remote hosts are rejected. The password environment variables are required only for accounts the seed will create. Existing seed-owned accounts retain their stored password hashes; an existing Super Admin is reused without credential changes. The seed command never prints passwords.

`.gitignore` currently excludes `.env*`; do not change that policy to commit secrets or local credentials. A tracked `.env.example` is not present.
