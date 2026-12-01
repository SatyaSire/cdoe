"""Read-only integrity checks for the local demonstration dataset."""
from dataclasses import dataclass
from datetime import date
from datetime import datetime

from db import db
from fastapi import HTTPException
from faculty_assignment_service import allocation_context, faculty_is_active
from lecture_routes import can_read_schedule
from question_paper_routes import question_paper_user
from question_paper_service import paper_accessible
from resource_routes import learning_user
from resource_service import (
    authorized_resource_query, combine_query, student_allocation_ids,
)
from resource_storage import file_exists
from seeds.config import (
    ACCOUNT_SPECS, APPROVED_STUDENT_KEYS, FACULTY_KEYS, SEED_NAMESPACE, STUDENT_KEYS,
)
from seeds.seed_service import seed_marker
from server import INDEXES


@dataclass
class Check:
    status: str
    label: str
    detail: str


class ValidationReport:
    def __init__(self):
        self.checks = []
        self.unsupported = [
            "Attendance records and lecture completion are intentionally not seeded.",
            "Syllabus/topic completion progress has no authoritative source.",
            "Appointments, live announcements, PCP allocations, and exam scheduling are unsupported.",
            "The local demo adapter does not provide equivalent backend portal records.",
        ]

    def add(self, status, label, detail):
        self.checks.append(Check(status, label, detail))

    @property
    def failed(self):
        return any(check.status == "FAIL" for check in self.checks)


def _is_owned(document, key):
    return bool(document and document.get("demo_seed") == seed_marker(key))


async def _load_accounts(report):
    accounts = {}
    admin_rows = await db.users.find({
        "role": "super_admin",
        "is_active": {"$ne": False},
        "status": {"$nin": ["inactive", "suspended"]},
    }, {"_id": 0}).sort("created_at", 1).to_list(1)

    for key, spec in ACCOUNT_SPECS.items():
        if key == "super_admin":
            user = admin_rows[0] if admin_rows else await db.users.find_one(
                {"id": spec["id"]}, {"_id": 0})
            if not user:
                report.add("FAIL", "account:super_admin", "No active Super Admin account exists.")
                continue
            if user.get("role") != "super_admin" or user.get("is_active", True) is False \
                    or user.get("status") in {"inactive", "suspended"}:
                report.add("FAIL", "account:super_admin", "The available seed administrator is inactive.")
                continue
            expected_seed_admin = _is_owned(user, key)
            if expected_seed_admin and user.get("email") != spec["email"]:
                report.add("FAIL", "account:super_admin", "Seed-owned administrator identity is inconsistent.")
                continue
        else:
            user = await db.users.find_one({"id": spec["id"]}, {"_id": 0})
            if not user:
                report.add("FAIL", f"account:{key}", "Expected account is missing.")
                continue
            if not _is_owned(user, key):
                report.add("FAIL", f"account:{key}", "Account exists but is not owned by the demo seed.")
                continue
            if user.get("role") != spec["role"] or user.get("email") != spec["email"]:
                report.add("FAIL", f"account:{key}", "Account identity does not match the seed specification.")
                continue
            expected_status = spec.get("status", "active")
            if (user.get("is_active", True) is False
                    or user.get("status") != expected_status):
                report.add("FAIL", f"account:{key}",
                           f"Expected active account with status {expected_status}.")
                continue

        password_hash = str(user.get("password_hash", ""))
        if not password_hash.startswith(("$2a$", "$2b$", "$2y$")):
            report.add("FAIL", f"credentials:{key}", "Password is missing or is not a bcrypt hash.")
        else:
            report.add("PASS", f"credentials:{key}",
                       "Password hash is present; no credential value was read.")
        accounts[key] = user
        report.add("PASS", f"account:{key}",
                   f"{spec['role']} account exists with the expected active state.")

    return accounts


async def validate_demo_dataset():
    """Inspect database and private file metadata only; never writes."""
    report = ValidationReport()
    accounts = await _load_accounts(report)

    for key in STUDENT_KEYS:
        student = accounts.get(key)
        if not student:
            continue
        enrollment = (student.get("academic") or {}).get("enrollment") or {}
        enrolled_subjects = enrollment.get("enrolled_subjects", [])
        allocation_ids = await student_allocation_ids(student)
        snapshots_resolve = bool(enrolled_subjects)
        for entry in enrolled_subjects:
            allocation = await db.subject_allocations.find_one(
                {"id": entry.get("allocation_id")}, {"_id": 0})
            context = await allocation_context(allocation)
            if (not context or context["allocation"]["id"] not in allocation_ids
                    or context["subject"].get("code") != entry.get("code")):
                snapshots_resolve = False
                break
        if snapshots_resolve:
            report.add("PASS", f"student-enrollment:{key}",
                       "Enrollment snapshot allocation IDs resolve to active allocations and matching subject codes.")
        else:
            report.add("FAIL", f"student-enrollment:{key}",
                       "Enrollment subjects are missing or do not resolve to active allocations.")

    pending = accounts.get("student_pending")
    if pending:
        pending_actor = {**pending, "active_role": "student"}
        blocked_by_all_modules = True
        for guard in (learning_user, question_paper_user):
            try:
                await guard(pending_actor)
            except HTTPException as exc:
                if exc.status_code != 403:
                    blocked_by_all_modules = False
            else:
                blocked_by_all_modules = False
        if pending.get("status") == "pending_verification" and blocked_by_all_modules:
            report.add("PASS", "student-status:pending",
                       "Pending student remains blocked from Learning Resources and Question Papers.")
        else:
            report.add("FAIL", "student-status:pending",
                       "Pending student has an unexpected status or can reach an approved-student module.")

    faculty_allocations = {}
    for key in FACULTY_KEYS:
        faculty = accounts.get(key)
        if not faculty:
            continue
        profile = faculty.get("faculty_profile") or {}
        if not profile.get("faculty_id") or not faculty_is_active(faculty):
            report.add("FAIL", f"faculty-profile:{key}",
                       "Faculty identity/profile or active account state is invalid.")
            continue
        seed_assignments = [
            row for row in (profile.get("assignments") or profile.get("assigned_subjects") or [])
            if str(row.get("id", "")).startswith("demo-seed-assignment-")
        ]
        valid_allocation_ids = set()
        for assignment in seed_assignments:
            allocation = await db.subject_allocations.find_one(
                {"id": assignment.get("allocation_id")}, {"_id": 0})
            context = await allocation_context(allocation)
            try:
                starts = date.fromisoformat(assignment.get("start_date", ""))
                ends = date.fromisoformat(assignment["end_date"]) if assignment.get("end_date") else None
                effective_today = starts <= date.today() and (ends is None or ends >= date.today())
            except (TypeError, ValueError):
                effective_today = False
            references_match = bool(context and all(
                assignment.get(field) == context["allocation"].get(field)
                for field in (
                    "programme_id", "academic_year_id", "batch_id",
                    "semester_id", "subject_id",
                )
            ) and assignment.get("code") == context["subject"].get("code"))
            if (references_match and effective_today
                    and assignment.get("faculty_id") == faculty["id"]
                    and assignment.get("status", "active") == "active"):
                valid_allocation_ids.add(context["allocation"]["id"])
        if valid_allocation_ids:
            faculty_allocations[key] = valid_allocation_ids
            report.add("PASS", f"faculty-profile:{key}",
                       "Faculty account is active and linked to its faculty profile.")
            report.add("PASS", f"faculty-assignment:{key}",
                       f"{len(valid_allocation_ids)} active assignments reference valid offerings.")
        else:
            report.add("FAIL", f"faculty-assignment:{key}",
                       "No active seed assignment resolves to a valid subject allocation.")

    all_allocations = set().union(*faculty_allocations.values()) if faculty_allocations else set()
    for allocation_id in sorted(all_allocations):
        syllabus = await db.syllabuses.find_one(
            {"allocation_id": allocation_id, "status": "published"}, {"_id": 0})
        context = await allocation_context(await db.subject_allocations.find_one(
            {"id": allocation_id}, {"_id": 0}))
        if syllabus and context:
            report.add("PASS", f"syllabus:{allocation_id}",
                       "Published syllabus references an assigned active offering.")
        else:
            report.add("FAIL", f"syllabus:{allocation_id}",
                       "No published syllabus exists for this assigned offering.")

    for label, collection_name, minimum in (
        ("resources", "learning_resources", 4),
        ("question-papers", "question_papers", 2),
    ):
        rows = await db[collection_name].find(
            {"demo_seed.namespace": SEED_NAMESPACE, "status": "published"},
            {"_id": 0},
        ).to_list(100)
        valid_count = 0
        access_checks_passed = True
        approved_students = [
            accounts[key] for key in APPROVED_STUDENT_KEYS if key in accounts
        ]
        for row in rows:
            context = await allocation_context(await db.subject_allocations.find_one(
                {"id": row.get("allocation_id")}, {"_id": 0}))
            try:
                valid_file = bool(row.get("storage_key") and file_exists(row["storage_key"]))
            except Exception:
                valid_file = False
            if context and valid_file:
                valid_count += 1
            student_access = False
            for student in approved_students:
                scoped_student = {**student, "active_role": "student"}
                if collection_name == "learning_resources":
                    query = await authorized_resource_query(scoped_student)
                    visible = await db.learning_resources.find_one(
                        combine_query(query, {"id": row["id"]}), {"_id": 0})
                else:
                    visible = await paper_accessible(row, scoped_student)
                if visible:
                    student_access = True
                    break
            faculty_access = False
            for faculty_key in FACULTY_KEYS:
                faculty = accounts.get(faculty_key)
                if not faculty or row.get("allocation_id") not in faculty_allocations.get(faculty_key, set()):
                    continue
                query = await authorized_resource_query({
                    **faculty, "active_role": "faculty",
                })
                if collection_name == "learning_resources":
                    visible = await db.learning_resources.find_one(
                        combine_query(query, {"id": row["id"]}), {"_id": 0})
                else:
                    visible = await paper_accessible(
                        row, {**faculty, "active_role": "faculty"})
                if visible:
                    faculty_access = True
                    break
            if not student_access or not faculty_access:
                access_checks_passed = False
        if valid_count >= minimum:
            if access_checks_passed:
                report.add("PASS", label,
                           f"{valid_count} published records have valid offering references, stored files, and approved-student visibility.")
            else:
                report.add("FAIL", label,
                           "At least one published record is not visible to an eligible approved student.")
        else:
            report.add("FAIL", label,
                       f"Expected at least {minimum}; found {valid_count} valid published records.")

    lectures = await db.lecture_schedules.find(
        {"demo_seed.namespace": SEED_NAMESPACE}, {"_id": 0},
    ).to_list(100)
    if len(lectures) < 3:
        report.add("FAIL", "lecture-schedules", f"Expected at least 3; found {len(lectures)}.")
    else:
        valid_schedules = True
        approved_students = [
            accounts[key] for key in APPROVED_STUDENT_KEYS if key in accounts
        ]
        for lecture in lectures:
            allocation = await db.subject_allocations.find_one(
                {"id": lecture.get("allocation_id")}, {"_id": 0})
            context = await allocation_context(allocation)
            faculty = await db.users.find_one(
                {"id": lecture.get("faculty_id"), "role": "faculty"}, {"_id": 0})
            faculty_assignments = ((faculty or {}).get("faculty_profile") or {}).get(
                "assignments", [])
            assignment = next((
                row for row in faculty_assignments
                if row.get("id") == lecture.get("assignment_id")
                and row.get("allocation_id") == lecture.get("allocation_id")
                and row.get("status", "active") == "active"
            ), None)
            try:
                scheduled_date = date.fromisoformat(lecture.get("scheduled_date", ""))
                start = datetime.strptime(lecture.get("start_time", ""), "%H:%M")
                end = datetime.strptime(lecture.get("end_time", ""), "%H:%M")
                valid_time = end > start
                future_date = scheduled_date >= date.today()
            except (TypeError, ValueError):
                valid_time = False
                future_date = False
            valid_mode = (
                lecture.get("delivery_mode") == "in_person"
                and bool(lecture.get("venue", "").strip())
            ) or (
                lecture.get("delivery_mode") == "online"
                and bool(lecture.get("meeting_url", "").strip())
            )
            if not (context and faculty and assignment
                    and assignment.get("faculty_id") == faculty["id"]
                    and lecture.get("status") == "scheduled"
                    and valid_time and future_date and valid_mode):
                valid_schedules = False
                continue
            faculty_view = {**faculty, "active_role": "faculty"}
            student_visible = any(
                student.get("status") == "approved"
                and can_read_schedule(lecture, {**student, "active_role": "student"})
                for student in approved_students
            )
            if (not can_read_schedule(lecture, faculty_view)
                    or not student_visible):
                valid_schedules = False
            if pending and can_read_schedule(
                    lecture, {**pending, "active_role": "student"}):
                valid_schedules = False
        if valid_schedules:
            report.add("PASS", "lecture-schedules",
                       f"{len(lectures)} scheduled lectures have valid references and role-scoped visibility.")
        else:
            report.add("FAIL", "lecture-schedules",
                       "At least one lecture reference, status, or role-visibility check is invalid.")

    for collection_name in (
        "users", "subject_allocations", "syllabuses",
        "learning_resources", "question_papers", "lecture_schedules",
    ):
        expected = {
            model.document["name"] for model in INDEXES.get(collection_name, [])
        }
        try:
            installed = await db[collection_name].index_information()
        except Exception as exc:
            report.add("FAIL", f"indexes:{collection_name}",
                       f"Could not inspect index metadata ({type(exc).__name__}).")
            continue
        missing = sorted(expected - set(installed))
        if missing:
            report.add("FAIL", f"indexes:{collection_name}",
                       "Missing indexes: " + ", ".join(missing))
        else:
            report.add("PASS", f"indexes:{collection_name}",
                       f"All {len(expected)} application-declared indexes are present.")

    return report
