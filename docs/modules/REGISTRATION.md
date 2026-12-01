# Student Registration and Approval

**Purpose:** accept student applications, capture academic selection and preserve a reviewable enrollment context.

**Frontend:** `src/pages/auth/Register.jsx` and `RegisterSteps.jsx`; status in `src/pages/student/StudentStatus.jsx`; admin actions in `src/pages/admin/AdminRegistrations.jsx`. `/register` is a public-only route in `src/App.jsx` and is linked from the login page.

**Backend:** registration, status/resubmission, and approval actions in `backend/server.py`; academic relationship validation/snapshot helpers in `backend/academic_service.py` and `backend/subject_service.py`.

**Data flow:** student submission validates personal data, managed programme/year/batch/semester, elective selection, password and consent through `/api/auth/register`. The selected subject/credit enrollment is embedded as `users.academic.enrollment`. Admin state changes modify the user registration status and invalidate user sessions.

**Authorization:** registration is public; status/resubmit requires student role; registration list/actions require Super Admin. Student academic dashboard separately requires approved status.

**Error handling:** the registration page keeps metadata loading separate from form submission errors. If `/academic/meta` fails or lacks required fields, it presents a visible retry/login state and does not render an empty wizard. A registration-specific React error boundary presents a recovery screen for unexpected render errors. Subject configuration failures are shown as academic configuration errors; backend field errors are displayed on their registration step.

**Limitations/testing:** enrollment snapshots are historical context, not a live join to future catalogue edits. A separate comprehensive “All Students” management module was not found. Registration compatibility includes legacy academic response fields and fallback data. Backend registration endpoint tests exist; no frontend test runner is configured, so navigation/component regression tests remain unavailable until one is selected.
