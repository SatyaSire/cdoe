# Module Integration Matrix

This matrix distinguishes implemented data/API links from visual navigation. A sidebar destination or placeholder page is not evidence that a workflow is integrated.

| From | To | Existing connection | Status |
|---|---|---|---|
| Authentication | Role workspaces and routes | `AuthProvider` owns user, role, authorized workspaces and session actions; protected and role route guards wrap `AppLayout` in `src/App.jsx`. Backend dependencies enforce authorization independently. | Implemented |
| Registration | Student management and approval | Registration creates a student record in `users`; admin registration workflows update the same account status and approval lifecycle. | Implemented |
| Student management | Academic records | Student academic details and enrollment snapshot are embedded in `users`; academic configuration and subject services validate and resolve the selected offering. A full general-purpose student CRUD module is not present. | Partially implemented |
| Faculty management | Faculty assignments | Faculty accounts and their compatible assignment profile live in `users`; the separate assignment service validates assignments against subject allocations and preserves assignment history. | Implemented |
| Academic configuration | Subject and credit management | Subject allocations reference programme, academic year, batch, semester, and subject IDs; academic and subject services validate those relationships. | Implemented |
| Subject allocations | Syllabus management | Syllabus documents reference `subject_allocations.id`; published versions preserve their own embedded hierarchy. | Implemented |
| Syllabus | Faculty assignments | Faculty assignments reference the same allocation IDs as syllabus versions. Assignment coverage is separate from topic progress; no topic-progress connection is implemented. | Data relationship implemented; topic progress not implemented |
| Faculty assignments | Lecture scheduling | Schedule creation validates active embedded assignments against the exact active allocation and effective schedule date. | Implemented |
| Lecture scheduling | Lecture history and delivery | Schedule history is embedded on each schedule; actual delivery is stored separately in `lecture_deliveries` and transactionally updates schedule status. | Implemented |
| Lecture history | Teaching coverage | Coverage combines schedules and deliveries for actual hours, counts, overlap reporting, and offering assignment gaps. | Implemented |
| Student enrollment | Lecture schedules | Approved students can read only schedules matching their enrollment snapshot, programme, batch, and semester; cancelled records are hidden. | Implemented |
| Student enrollment | Student subject and syllabus workspace | `/api/portal/subjects` preserves the embedded enrollment snapshot and attaches only validated current allocations; `/api/portal/syllabuses` returns published active hierarchy nodes for those allocations. | Implemented in source; no topic-progress data |
| Faculty assignments | Faculty subject and syllabus workspace | `/api/portal/subjects` resolves active assignment allocation IDs from the authenticated faculty profile and validates referenced academic records; published syllabus reads use the same scope. | Implemented in source; faculty assignment creation remains Super Admin-only |
| Student / faculty profile | Self-service contact update | `/api/portal/profile` returns allowlisted fields for the authenticated account; `/api/portal/profile/contact` changes only mobile/country code. | Implemented in source; email and administrative/academic fields remain read-only |
| Examination scheduling | Question Paper Management, academic records | The exam schedule pages remain placeholders; no exam schedule API or persisted exam record exists. Future exam records must pin a published question-paper ID/version and allocation/scope. | Not implemented |
| PCP centre management | Student PCP allocations | Navigation is present, but the PCP pages are placeholders; no centre/allocation workflow or data relationship was found. | Not implemented |
| Communication | Notifications | Navigation and header controls exist, but no live notification data/provider is connected. Header status is presented as pending rather than sample notifications. | Not implemented |
| Communication | Announcements, appointments, support | Student announcements are an empty list; faculty appointment/coverage metrics are `null`. Communication menus remain placeholders because no connected provider/workflow exists. Representative announcements remain illustrative. | Not implemented / representative demo only |
| Learning Resources | Academic configuration, subject allocations, student enrollment, faculty assignments | `/api/learning-resources` resolves active allocation/master records; approved student scope uses the enrollment snapshot, faculty scope uses assigned allocation IDs, and files use private local storage. Categories, audience, draft/publish/archive, replacement and authorized download are connected. | Implemented; cloud storage and notifications not implemented |
| Question Paper Management | Academic configuration, subject allocations, student enrollment, faculty assignments, private file storage | `/api/question-papers` validates and snapshots existing allocations; faculty authoring is permission/assignment scoped; approved students can list, view and download published papers matching enrollment. Review, publication, lifecycle audit and version history are independent of Learning Resources. | Implemented in source; exam scheduling integration, cloud storage and malware scanning are not implemented |
| Examination Management | Question Paper Management, academic records | No exam scheduler exists. The future contract is to pin a published question-paper ID and version and the associated allocation/scope on each scheduled exam. | Not implemented |
| Shared application shell | Existing pages and APIs | `AppLayout` uses a desktop grid track for the 264px/72px inset sidebar and remaining content; mobile uses a separate Radix Sheet. The shell includes a compact navigation filter, header demo-mode badge, restrained shared component styles and reduced-motion support. | Implemented in source; browser appearance not verified |
| Local demonstration seed | Existing academic masters, users, assignments, syllabuses, resources, Question Papers, and lecture schedules | `backend/seeds/seed_service.py` resolves active configured offerings and reuses the same IDs and module lifecycle helpers; all seed-created records use stable IDs and an internal ownership marker. | Tooling implemented in source; deliberately not executed or runtime-verified |

## Boundaries

- Navigation entries and generated role routes remain in `src/config/navigation.js`; expanded groups are static headings, the Account group is visible, and every collapsed route remains an icon link with a tooltip.
- Learning Resources and Question Papers are separate sidebar destinations for their authorized roles. Legacy Learning Resources paths continue to redirect to resource tabs; Question Papers uses its dedicated route.
- Account routes remain available in the Account group and the profile dropdown. Sign-out buttons invoke the existing auth logout.
- Role route guards and backend authorization behavior are unchanged by the shell redesign.
- Learning Resources is not served by the local demo adapter. File validation does not include antivirus scanning, and replacement writes use compensation rather than transactions.
- Question Papers is not served by the local demo adapter; private file storage uses the shared resource storage adapter. Exam scheduling is not implemented.
- The new academic portal subject, syllabus, and profile APIs require the backend; the local demo adapter does not provide equivalent records or profile updates.
- Faculty topic-completion navigation is absent because no topic-progress model exists; published syllabus structure is not treated as teaching progress.
- The matrix records repository implementation, not production deployment configuration or browser/test verification.
