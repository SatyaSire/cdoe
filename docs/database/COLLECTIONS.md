# Collections and demonstration ownership

The application stores academic, user, and workflow records in existing MongoDB collections. No separate set of per-dashboard collections is created. The detailed field and index reference is [SCHEMA_REFERENCE.md](SCHEMA_REFERENCE.md).

## Relationship map

```text
programmes
  -> academic_years
  -> batches
  -> semesters
  -> subjects
  -> subject_allocations

users (approved student)
  -> academic.enrollment snapshot
  -> subject allocation IDs

users (faculty)
  -> faculty_profile
  -> embedded assignments
  -> subject allocation IDs

subject_allocations
  -> syllabuses (versioned; units/chapters/topics/subtopics embedded)
  -> learning_resources (metadata; file bytes in private local storage)
  -> question_papers (versioned metadata; file bytes in private local storage)
  -> lecture_schedules
```

The portal does not create copies of these records. Student reads are scoped from the authenticated user's approved enrollment snapshot; faculty reads are scoped from active embedded assignments. Resource, Question Paper, syllabus, and lecture endpoints continue to enforce their own lifecycle and access rules.

## Reused collections

| Collection | Demonstration use | Seed behavior |
|---|---|---|
| `users` | One existing or seed-created Super Admin; three approved students; one pending student; two faculty accounts. | Students are created through the existing registration model; approved demo students are approved through the existing admin action. Existing active Super Admin is reused without changing the user or password. New account IDs and email identities are checked before insertion. Owned faculty profiles are updated only to add the seed assignment entries. |
| `subject_allocations` | Existing offering IDs shared by students, faculty, syllabus, resources, papers, and lectures. | Read and validate only; no allocation or subject changes. The seed requires at least two active configured subjects in one offering. |
| `syllabuses` | Published hierarchy records visible to enrolled students and assigned faculty. | Seed drafts use the existing lifecycle; published non-seed syllabuses are reused unchanged. A conflicting non-seed draft blocks that offering. |
| `learning_resources` | Four published file-backed materials with valid allocation and audience metadata. | Existing storage validation, metadata persistence, and Super Admin publication helper are reused. |
| `question_papers` | Two file-backed papers with existing exam metadata and lifecycle fields. | Existing author submission, Super Admin review, and publication workflow is used; authors cannot self-review. |
| `lecture_schedules` | Three upcoming scheduled lectures visible to assigned faculty and eligible students. | Existing schedule validation, conflict checks, and transaction are used. No delivery or attendance is fabricated. |

`demo_seed: {namespace: "cdoe-local-demo-v1", key: ...}` identifies top-level records owned by this seed. IDs use the `demo-seed-` prefix where the model supports stable IDs. Faculty assignment entries are embedded and use deterministic IDs. The seed rejects a collision with any non-owned record and does not run collection-wide deletes or updates to non-owned records. Existing academic defaults remain managed by the application's `$setOnInsert` startup functions.

## Indexes and validation

The validator reads index metadata for `users`, `subject_allocations`, `syllabuses`, `learning_resources`, `question_papers`, and `lecture_schedules`, comparing installed names to the declarations in `server.INDEXES`. It also verifies account state, enrollment/assignment references, published syllabus availability, published file-backed content, Question Paper/resource student scope, schedule role visibility, and stored file existence.

The validator is read-only and requires `APP_ENV=development`, `DB_NAME=cdoe_demo_local`, and a local non-SRV MongoDB host. It prints unsupported workflows separately; validation does not imply support for attendance, progress, PCP, appointments, announcements, or exam scheduling. See [DEMO_ENVIRONMENT.md](../development/DEMO_ENVIRONMENT.md) for credential provisioning and exact commands.
