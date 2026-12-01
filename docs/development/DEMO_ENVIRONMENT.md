# Local backend demonstration environment

This is a non-destructive, development-only way to populate the existing backend collections for a connected Super Admin, Faculty, and Student demonstration. It uses the real FastAPI authentication and module workflows, not the frontend's separate local demo adapter. **The scripts have not been executed; no data population or runtime verification is claimed.**

## Safety contract

The write-capable command refuses to proceed unless all of the following are true:

- `APP_ENV=development`.
- `ALLOW_DEMO_SEED=true`.
- `DB_NAME=cdoe_demo_local`.
- `MONGO_URL` uses `mongodb://` and a host exactly equal to `localhost`, `127.0.0.1`, or `::1`. Remote hosts and `mongodb+srv` URIs are rejected.
- `JWT_SECRET` is configured because the existing backend authentication modules are imported.

The read-only validator uses the same development/database/host checks but does not require `ALLOW_DEMO_SEED=true`. It never inserts, updates, or deletes documents. Both tools load `backend/.env`; exported process variables take precedence. Keep that file private and untracked. The seed command does not print passwords or URI values.

Use an isolated local MongoDB database named `cdoe_demo_local`. Lecture creation uses the existing MongoDB transaction workflow, so MongoDB must support transactions (replica set or mongos). A standalone server may allow earlier seed steps to succeed but reject schedule writes; the seed reports failures and exits nonzero rather than claiming completion. The seed never clears collections or modifies non-owned user/academic records.

## Existing records, ownership, and repeatability

Before selecting offerings, the seed invokes the same existing `seed_academic_structure()` and `seed_subject_configuration()` `$setOnInsert` defaults used at backend startup. Existing records and administrator edits are not replaced. It then requires a configured `MSC-CS-MU-CDOE` programme, an active year/batch/semester with existing active subject allocations, and at least two syllabus-ready enrolled subjects; if these prerequisites are unavailable, it stops before creating demo accounts.

Stable `demo-seed-*` IDs and a `demo_seed` namespace/key marker identify seed-owned top-level records. Existing natural-key conflicts are rejected. Existing non-seed records are never overwritten. Existing published syllabuses may be reused without modification; non-seed drafts block that offering. An active Super Admin is reused without changing its credentials. If none exists, the seed can create its own administrator using the explicit password variable below; inactive seed-owned administrators are not reactivated automatically.

Reruns skip already-owned records and can complete supported interrupted draft lifecycle transitions. Records a user has archived, cancelled, or otherwise changed into an unsupported state are not silently restored. Failures are collected per independent record where possible; dependent items that lack a required account/assignment are not attempted, and the process exits nonzero if any record failed or was rejected. Created files are removed if the corresponding metadata insert fails.

Faculty assignment rows remain embedded in the seed-owned faculty profile and refer to existing allocation IDs. A small PDF for each file-backed resource and Question Paper goes through `resource_storage.store_upload()` and the existing publication/review functions. Files remain under private `RESOURCE_STORAGE_DIR` (default `backend/storage/resources`) and are not represented by fake paths.

## Credential provisioning

The seed reads initial passwords from local environment variables and hashes them through the application bcrypt helper. Provide strong values through a local secret manager or untracked `backend/.env`; never commit them, paste them into source code, expose them in frontend configuration, or include them in logs. The variables are required only when the corresponding account must be created:

- `DEMO_SEED_SUPER_ADMIN_PASSWORD` — only if there is no active Super Admin to reuse.
- `DEMO_SEED_STUDENT_1_PASSWORD`
- `DEMO_SEED_STUDENT_2_PASSWORD`
- `DEMO_SEED_STUDENT_3_PASSWORD`
- `DEMO_SEED_PENDING_STUDENT_PASSWORD`
- `DEMO_SEED_FACULTY_1_PASSWORD`
- `DEMO_SEED_FACULTY_2_PASSWORD`

Changing an environment variable after account creation does not change the stored hash. Use the existing password-reset workflow or a separately approved account-recovery procedure to rotate an account password; rerunning the seed deliberately preserves its stored credential. The generated seed accounts use normal email/password login. Keep `DEMO_MODE=false`; the separate `/auth/demo-login` feature gate is not the credential path for this dataset.

## Dataset and connected relationships

The seed is designed to provide:

- One active Super Admin account (reuse the existing active administrator whenever possible).
- Three approved students with enrollment snapshots built from the existing registration subject configuration.
- One pending student created through the registration workflow with its normal enrollment snapshot; existing approval gates deny academic/resource/paper access until the account is approved.
- Two active faculty profiles and active assignments to existing subject allocations.
- At least two published syllabus versions with embedded units, chapters, topics, and subtopics; existing published versions are reused, never rewritten.
- Four published file-backed Learning Resources of supported resource types.
- Two Question Papers submitted by their faculty authors, approved by a distinct Super Admin, and published with files.
- Three upcoming scheduled lectures created through the transaction and conflict-check workflow. No attendance, completed delivery, or syllabus-progress records are fabricated.

Student enrollment, faculty assignments, syllabuses, resources, Question Papers, and schedules all refer to the same current academic records. Student and faculty portals use the backend APIs and their existing enrollment/assignment authorization. The frontend local demo adapter remains separate and does not provide equivalent portal/resource/paper/schedule records; set `VITE_BACKEND_URL` to the running local backend for this workflow.

## Commands for the later demo-preparation phase

Configure `backend/.env` with the local database URI, `DB_NAME=cdoe_demo_local`, `JWT_SECRET`, and required initial password variables. The MongoDB URI must point to a local transaction-capable instance. Run the scripts from the repository root in PowerShell; the seed command applies the standard `$setOnInsert` academic defaults, while normal backend startup initializes declared indexes:

```powershell
$env:APP_ENV = "development"
$env:DB_NAME = "cdoe_demo_local"
$env:MONGO_URL = "mongodb://127.0.0.1:27017/?replicaSet=rs0"
$env:ALLOW_DEMO_SEED = "true"
$env:DEMO_MODE = "false"
$env:VITE_BACKEND_URL = "http://127.0.0.1:8000"
python .\backend\scripts\seed_demo_data.py
$env:ALLOW_DEMO_SEED = "false"
python .\backend\scripts\validate_demo_data.py
```

Use the actual local replica-set name/connection string. Do not copy these settings into a production environment. The seed command's action log omits secrets; any `FAIL` or `rejected` item requires review before relying on the dataset. The validator prints PASS/WARNING/FAIL, checks required declared indexes and file existence, and exits nonzero on failures. Unsupported workflows (attendance, completion/progress, appointments, live announcements, PCP, and exam scheduling) are explicitly reported as warnings rather than simulated.

The backend and Vite servers must be started separately for interactive use; no server restart, build, seed, validator, browser check, or test run is performed by this implementation task.
