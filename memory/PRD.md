# CDOE Student Hub — PRD

## Original problem statement (summary of the customer's brief)
Build CDOE Student Hub for University of Mumbai CDOE (M.Sc. Computer Science), from scratch. Scope: authentication and password recovery, 4-step student self-registration with server-side validation and an approval lifecycle (Draft, Submitted, Pending Verification, Additional Information Required, Approved, Rejected, Suspended), five demo identities (Platform Administrator / Super Admin, Aarav Rao / Approved Student, Prof. Neha Shah / Faculty, Rohan Mehta / Student Representative, Priya Sharma / Pending Student), backend and route role-based authorization, role dashboard shells, navigation drawer, top bar, placeholder module pages, responsive/mobile layout, minimum Super Admin approval controls. Colours: navy #102F59, white, ice blue #DCE7F4, muted gold #C99A35, steel blue #4778AD, text #172B45, border #D6E1EE. Detailed academic modules are out of scope.

User choices: email + password login; Emergent managed email (Resend) for resets; text-based CDOE identity placeholder.

## Architecture
- FastAPI (`/app/backend`): server.py (routes), auth_core.py (bcrypt, JWT plus a server-side session collection, role dependencies), academic_data.py (programme, subjects, demo fixtures), email_service.py, seed.py (demo seed when DEMO_MODE=true)
- MongoDB collections: users, sessions, password_resets
- React (`/app/frontend/src`): lib/api.js, lib/auth.jsx, config/navigation.js (role menus), routing/guards.jsx, layout (Sidebar/Topbar/AppLayout), pages/auth, pages/dashboards, pages/admin/AdminRegistrations, pages/student/StudentStatus

## Implemented (2026-11-23)
- Login with generic errors and a 5-attempt / 15-minute lockout; logout; session-expired handling; redirect preserved after login with open-redirect protection
- Forgot password / reset with a hashed, single-use 60-minute token; all sessions revoked after a reset
- 4-step registration: personal details, academic (Sem 1 2026-28 = 4 compulsory + 1 of 3 electives, 5 subjects / 16 credits), account security, review; server validation for every field and duplicate email/mobile
- Approval lifecycle with server-enforced transitions (409) and a required message for reject / request info / suspend; students can resubmit
- Demo panel (DEMO_MODE only) and a Demo Mode banner; Super Admin workspace switcher (admin ↔ student)
- Four role dashboards, all menu items as placeholders, collapsible drawer and mobile sheet
- Tests: iteration_1 and iteration_2, backend 42/42, frontend retests pass

## Backlog
- P1: Production auth decision (currently custom bcrypt/JWT, not Emergent-managed)
- P1: Confirm real reset-email delivery in production (sender domain, APP_BASE_URL)
- P2: Admin edit of student profile/academic data; shadcn calendar for DOB
- P2: Detailed academic modules (syllabus, library, exams, PCP)
