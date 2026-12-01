# Frontend Architecture

## Entry and route composition

- `src/main.jsx` imports global styles and mounts `App` inside React Strict Mode.
- `src/App.jsx` registers public routes, role workspaces, page mappings, and a fallback. The public registration page (`/register`) depends on academic metadata; unavailable/incomplete metadata renders a visible retry state rather than a partially empty form. The Super Admin Faculty Assignments & Teaching Coverage navigation entry is mapped to `src/pages/admin/FacultyAssignmentManagement.jsx`.
- `src/config/navigation.js` supplies role-specific navigation labels/slugs, menu groups, `routesForRole`, and `allRoutesForRole` for existing shared account/compatibility paths; Learning Resources and Question Papers have separate destinations.
- `src/components/layout/AppLayout.jsx` owns shared desktop sidebar width/mobile drawer state, persists the desktop collapsed preference as `cdoe_drawer_collapsed`, resolves the current page title, and composes the top bar and route outlet.
- `src/components/layout/Sidebar.jsx` renders the rounded, inset navigation card, compact navigation filter, static section headings, compact icon links with tooltips, and an anchored workspace indicator. The user's profile summary remains in the header rather than being duplicated in the sidebar. Sign out remains an actual button action.
- `src/components/layout/Topbar.jsx` provides the responsive desktop/mobile sidebar controls, current page title, authorized workspace switching, notification empty state, profile routes, and sign out. Navigation search filters the sidebar's role-specific menu; it is not a global content search.
- `src/components/common/DemoModeBanner.jsx` provides the compact, always-visible-in-demo-mode header badge; it does not occupy a separate banner row.
- `src/components/routing/guards.jsx` implements authenticated, role-specific, and approved-student route gates.

## State and API

- `src/lib/auth.jsx` owns client session/user/workspace state and delegates login, logout, and refresh calls to `src/lib/api.js`.
- `src/lib/api.js` creates the Axios client, attaches the stored session token, enables the development local demo adapter when appropriate, and handles protected 401 responses.
- `src/lib/localDemoApi.js` provides browser-local demo flows for selected existing features; it is not a general backend simulator and does not implement syllabuses or assignment/coverage data.
- Most CRUD pages own their loading/error/form state and use the shared toast utility (`sonner`).
- `src/pages/resources/LearningResources.jsx` calls the backend for permission metadata, summary counts, filtering/pagination, categories, file/link upload, draft editing, lifecycle actions, details and downloads. The local demo adapter does not simulate this module.
- `src/pages/examinations/QuestionPaperManagement.jsx` uses bookmarkable role-specific tabs and backend search/filter/pagination, allocation metadata, upload/download, draft/review/publish/archive actions, and version/review history. It uses the same Axios client but separate question-paper APIs and access rules; the local demo adapter does not simulate this module.

## Shared UI and styling

Reusable UI primitives are under `src/components/ui/`; common layout and display elements are under `src/components/common/` and `src/components/layout/`. Styling uses Tailwind CSS 4 and the CDOE palette, with global setup in `src/index.css`. The shared base rules define pointer/disabled cursors, focus-visible outlines, restrained pressed/hover feedback and form-field border feedback; the shared Button primitive adds pressed feedback. Noninteractive summary cards no longer translate on hover.

## Shared application shell

At desktop breakpoints the application shell is a two-column CSS Grid. `AppLayout` sets the grid track to `264px minmax(0, 1fr)` when expanded and `72px minmax(0, 1fr)` when collapsed; the desktop sidebar is a sticky, normal-flow child in the first track, inset within the page and rendered as a rounded card. The header and route content occupy the second track, so the content width is physically recomputed by the parent layout without page-specific offsets. Its expanded/collapsed preference is read and written in local storage. Sidebar and top-bar toggles change that state without navigation. Below the desktop breakpoint the grid has one column and the desktop sidebar is hidden; the shared Radix `Sheet` provides the mobile overlay drawer. Route changes, outside clicks, Escape and switching to desktop close the drawer; Radix dialog behavior supplies focus management. The navigation list scrolls independently above its compact workspace footer. Expanded navigation provides a compact filter for role-specific link labels and groups; identity remains in the top header.

Navigation remains role-specific in `src/config/navigation.js`. Super Admin headings follow Overview, Student Management, Faculty Management, Academic Configuration, Academic Operations, Learning Resources, Examinations & PCP, Communication & Support, System Administration and Account. The other roles retain their own groups. Expanded sections are static headings with visible links; the desktop sidebar can be collapsed from its own header or the top bar. Collapsed mode shows every destination as an icon link with a tooltip, without group popovers. The Account group contains profile/settings routes and a working sign-out button; the profile dropdown also retains account actions. Learning Resources and Question Papers have separate role destinations; only legacy resource URLs redirect to Learning Resources tabs. Active parent routes use path-boundary matching. Existing role route guards remain in place.

The header displays the resolved current route title and has no global breadcrumb or repeated university branding. Demo mode is shown as a compact, truthful badge in the header rather than a full-width banner. The existing workspace switch operation remains tied to authorized workspaces and its session refresh/reload flow. The sidebar filter is limited to role-specific navigation labels and group names; it does not search page content. Notifications are not connected to a live provider; the header shows an honest unavailable state instead of static sample notifications. Profile dropdown links and sign out continue using existing route and auth behavior.

Shared page headers, KPI cards, panels, and empty states use more compact spacing and type scale. Admin dashboard counts are queried from MongoDB; student enrollment counts are taken from the account snapshot. Demonstration announcements are labeled as illustrative, and unavailable student-progress, faculty-appointment, faculty-coverage, and representative-query values are not represented as real counts. Placeholder destinations use a compact non-functional state. Global motion responds to `prefers-reduced-motion`.

## Implemented page groups

- Auth/registration: `src/pages/auth/`.
- Admin registration, faculty, academic configuration, subjects/credits, syllabus, and faculty assignments/coverage: `src/pages/admin/`.
- Learning Resources: `src/pages/resources/LearningResources.jsx`, shared across Super Admin, faculty and approved students; all resource data is backend-provided.
- Question Papers: `src/pages/examinations/QuestionPaperManagement.jsx`, shared across Super Admin, faculty and approved students; paper data and status transitions are backend-provided.
- Student status and dashboards: `src/pages/student/` and `src/pages/dashboards/`.
- Unimplemented page labels use `src/pages/common/Placeholders.jsx`.

## Limitations

There is no frontend component-test framework or test script in the inspected manifest. `src/config/navigation.test.js` uses Node's built-in test/assert modules for route inventory, role groups, legacy resource redirects and active path helper checks. `src/components/layout/shell-structure.test.js` adds source-structure assertions for the grid layout, static headings, mobile drawer wiring, and top-bar controls. `src/pages/resources/LearningResources.test.js` and `src/pages/examinations/QuestionPaperManagement.test.js` check their respective source integrations. These tests do not render React or validate visual behavior. Tests were not executed for this feature. Local demo adapter coverage is incomplete by design.
