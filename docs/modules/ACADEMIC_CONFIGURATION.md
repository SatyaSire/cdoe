# Academic Configuration

**Purpose:** maintain programme, academic year, batch, and semester records shared by registration and subject allocation.

**Frontend:** `src/pages/admin/AcademicConfiguration.jsx`; page mapping in `src/App.jsx`; navigation in `src/config/navigation.js`.

**Backend:** `backend/academic_routes.py` and `backend/academic_service.py`, mounted by `backend/server.py` below `/api/admin/academic`.

**Data and relationships:** four collections: `programmes`, `academic_years`, `batches`, and `semesters`, related by application string IDs. Startup `$setOnInsert` seeding materializes legacy defaults without overwriting existing managed records.

**Authorization/validation:** CRUD routes require Super Admin; payloads validate names, date order, relationships, duplicate programme/year/batch/semester keys, and lifecycle transitions.

**Faculty assignment integration:** assignments reference the existing IDs and validate the programme/year/batch/semester chain against each subject allocation. Archived references are excluded from new assignments and current coverage.

**Limitations:** registration endpoints preserve a legacy response shape and can return static academic defaults when managed records are absent. The defaults are also retained in `academic_data.py`.
