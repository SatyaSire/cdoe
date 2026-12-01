import pytest
from fastapi import HTTPException

import seeds.seed_service as seed_service
import seeds.safety as seed_safety
import faculty_assignment_service
import question_paper_service
import question_paper_routes
import resource_routes
import resource_service
from lecture_routes import can_read_schedule
from seeds.config import SEED_NAMESPACE


def set_safe_environment(monkeypatch, *, opt_in=True, db_name="cdoe_demo_local",
                        mongo_url="mongodb://127.0.0.1:27017"):
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("DB_NAME", db_name)
    monkeypatch.setenv("MONGO_URL", mongo_url)
    monkeypatch.setenv("ALLOW_DEMO_SEED", "true" if opt_in else "false")


def test_seed_guard_accepts_only_explicit_local_development(monkeypatch):
    set_safe_environment(monkeypatch)
    assert seed_safety.environment_errors(require_opt_in=True) == []


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("APP_ENV", "production"),
        ("DB_NAME", "production"),
        ("MONGO_URL", "mongodb://db.example.com:27017"),
        ("MONGO_URL", "mongodb+srv://cluster.example.com"),
    ],
)
def test_seed_guard_rejects_unsafe_database_identity(monkeypatch, field, value):
    set_safe_environment(monkeypatch)
    monkeypatch.setenv(field, value)
    assert seed_safety.environment_errors(require_opt_in=True)


def test_seed_guard_requires_explicit_write_opt_in(monkeypatch):
    set_safe_environment(monkeypatch, opt_in=False)
    errors = seed_safety.environment_errors(require_opt_in=True)
    assert any("ALLOW_DEMO_SEED=true" in error for error in errors)
    assert seed_safety.environment_errors(require_opt_in=False) == []


def test_seed_record_is_stable_idempotent_and_owned(fake_db, monkeypatch):
    monkeypatch.setattr(seed_service, "db", fake_db)
    record = {"id": seed_service.seed_id("test-record"), "value": "original"}

    created, first_action = run(seed_service.ensure_seed_record(
        "seed_test_records", "test-record", record))
    repeated, second_action = run(seed_service.ensure_seed_record(
        "seed_test_records", "test-record", {"id": record["id"], "value": "changed"}))

    assert first_action == "created"
    assert second_action == "skipped"
    assert created["demo_seed"] == {
        "namespace": SEED_NAMESPACE, "key": "test-record",
    }
    assert repeated["value"] == "original"
    assert len(fake_db.seed_test_records.rows) == 1


def test_seed_record_rejects_non_owned_id_and_natural_key_conflicts(fake_db, monkeypatch):
    monkeypatch.setattr(seed_service, "db", fake_db)
    fake_db.seed_test_records.rows.append({"id": "reserved", "owner": "application"})
    with pytest.raises(seed_service.SeedConflict):
        run(seed_service.ensure_seed_record(
            "seed_test_records", "one", {"id": "reserved"}))

    fake_db.seed_test_records.rows.append({"id": "other", "email": "used@example.invalid"})
    with pytest.raises(seed_service.SeedConflict):
        run(seed_service.ensure_seed_record(
            "seed_test_records", "two",
            {"id": "new", "email": "used@example.invalid"},
            {"email": "used@example.invalid"},
        ))


def test_student_registration_uses_existing_schema_and_approval_gates():
    offering = {
        "programme": {"code": "MSC-CS-MU-CDOE"},
        "contexts": [{"academic_year": {"name": "2025-27"}}],
        "batch": {"code": "2025-27"},
        "semester": {"number": 2},
        "enrollment": {"elective": {"code": "CS-ELECTIVE"}},
    }
    payload = seed_service.registration_payload(
        "student_pending", "local-test-password", offering)
    pending = {
        "id": "pending-student",
        "active_role": "student",
        "status": "pending_verification",
        "academic": {
            "programme": payload.academic.programme,
            "batch": payload.academic.batch,
            "semester": payload.academic.semester,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    }

    assert payload.personal.email == "pending.student@demo.invalid"
    assert payload.academic.elective_code == "CS-ELECTIVE"
    assert payload.account.accept_terms
    with pytest.raises(HTTPException):
        run(resource_routes.learning_user(pending))
    with pytest.raises(HTTPException):
        run(question_paper_routes.question_paper_user(pending))


def test_partial_failure_is_reported_without_hiding_error():
    report = seed_service.SeedReport()

    async def failing_operation():
        raise ValueError("invalid active allocation")

    result = run(seed_service.attempt_record(
        report, "syllabuses", "offering-1", failing_operation))

    assert result is None
    assert report.failed
    assert report.errors[0]["phase"] == "syllabuses"
    assert "offering-1" in report.errors[0]["message"]


def test_seed_id_and_marker_are_deterministic():
    assert seed_service.seed_id("stable") == seed_service.seed_id("stable")
    assert seed_service.seed_marker("stable") == {
        "namespace": SEED_NAMESPACE, "key": "stable",
    }


def test_syllabus_tree_has_valid_ordered_stable_hierarchy():
    units = seed_service.build_syllabus_tree("syllabus-a1", "Database Systems")

    assert [unit["number"] for unit in units] == [1, 2]
    assert all(len(unit["chapters"]) == 2 for unit in units)
    assert all(
        len(chapter["topics"]) == 1
        and len(chapter["topics"][0]["subtopics"]) == 1
        for unit in units for chapter in unit["chapters"]
    )
    ids = [
        node["id"]
        for unit in units
        for chapter in unit["chapters"]
        for node in (unit, chapter, *chapter["topics"],
                     *chapter["topics"][0]["subtopics"])
    ]
    assert all(identifier.startswith("demo-seed-") for identifier in ids)


def test_generated_pdf_has_file_signature_and_terminator():
    content = seed_service.demo_pdf(
        "Study Material", "Database Systems", "Fictional practice notes")

    assert content.startswith(b"%PDF-1.4")
    assert content.rstrip().endswith(b"%%EOF")


def test_student_and_faculty_scope_resolves_same_existing_allocation(fake_db):
    student = {
        "id": "student-1",
        "active_role": "student",
        "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE",
            "batch": "2025-27",
            "semester": 1,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    }
    faculty = {
        "id": "faculty1",
        "active_role": "faculty",
        "faculty_profile": {
            "assignments": [{"id": "assignment-1", "allocation_id": "a1", "status": "active"}],
        },
    }

    async def verify():
        allocation = await fake_db.subject_allocations.find_one({"id": "a1"})
        context = await faculty_assignment_service.allocation_context(allocation)
        student_allocations = await resource_service.student_allocation_ids(student)
        faculty_allocations = await resource_service.faculty_allocation_ids(faculty)
        fake_db.learning_resources.rows.append({
            "id": "resource1",
            "status": "published",
            "audience": ["student", "faculty"],
            "allocation_id": "a1",
            "created_by": "faculty1",
        })
        student_query = await resource_service.authorized_resource_query(student)
        faculty_query = await resource_service.authorized_resource_query(faculty)
        student_resource = await fake_db.learning_resources.find_one(
            resource_service.combine_query(student_query, {"id": "resource1"}))
        faculty_resource = await fake_db.learning_resources.find_one(
            resource_service.combine_query(faculty_query, {"id": "resource1"}))
        paper_visible = await question_paper_service.paper_accessible(
            {"allocation_id": "a1", "status": "published"}, student)
        draft_visible = await question_paper_service.paper_accessible(
            {"allocation_id": "a1", "status": "draft"}, student)
        return (
            context, student_allocations, faculty_allocations,
            bool(student_resource), bool(faculty_resource),
            paper_visible, draft_visible,
        )

    (
        context, student_allocations, faculty_allocations,
        student_resource, faculty_resource, paper_visible, draft_visible,
    ) = run(verify())

    assert context["allocation"]["id"] == "a1"
    assert "a1" in student_allocations
    assert "a1" in faculty_allocations
    assert student_resource
    assert faculty_resource
    assert paper_visible
    assert not draft_visible


def test_schedule_visibility_is_scoped_by_faculty_and_approved_enrollment():
    lecture = {
        "faculty_id": "faculty1",
        "status": "scheduled",
        "programme_code": "MSC-CS-MU-CDOE",
        "batch_code": "2025-27",
        "semester_number": 1,
        "subject_code": "CS101",
    }
    student = {
        "active_role": "student",
        "status": "approved",
        "academic": {
            "programme": "MSC-CS-MU-CDOE",
            "batch": "2025-27",
            "semester": 1,
            "enrollment": {"enrolled_subjects": [{"code": "CS101"}]},
        },
    }

    assert can_read_schedule(
        lecture, {**student, "status": "pending_verification"}) is False
    assert can_read_schedule(lecture, {**student, "active_role": "student"}) is True
    assert can_read_schedule(lecture, {"active_role": "faculty", "id": "faculty1"})
    assert not can_read_schedule(lecture, {"active_role": "faculty", "id": "faculty2"})


def run(awaitable):
    import asyncio

    return asyncio.run(awaitable)
