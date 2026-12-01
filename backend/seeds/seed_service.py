"""Idempotent local demonstration data provisioning using existing models."""
import logging
import os
from datetime import date, datetime, timedelta, timezone
from io import BytesIO

from fastapi import UploadFile
from starlette.datastructures import Headers

from academic_data import STATUS
from auth_core import hash_password
from db import db
from faculty_assignment_routes import (
    AssignmentPayload, assignment_record, event as assignment_event,
    reject_duplicate, valid_payload,
)
from faculty_assignment_service import active_offerings, faculty_is_active
from lecture_routes import (
    SchedulePayload, build_candidate, conflicts_for, schedule_event,
    schedule_snapshot, write_transaction,
)
from question_paper_routes import (
    ReviewPayload, ReviewAction, publish_question_paper, review_question_paper,
    submit_question_paper, validate_payload as validate_question_payload,
)
from question_paper_schemas import ExamType, QuestionPaperPayload
from question_paper_service import paper_record
from resource_routes import (
    ResourcePayload, persist_resource, publish_resource, reject_duplicate as reject_resource_duplicate,
    resource_record,
    validate_payload as validate_resource_payload,
)
import resource_storage
from seeds.config import (
    ACCOUNT_SPECS, APPROVED_STUDENT_KEYS, FACULTY_KEYS, PROGRAMME_CODE,
    SEED_NAMESPACE, SEED_ID_PREFIX, STUDENT_KEYS,
)
from subject_service import build_enrollment_snapshot, registration_subject_config
from syllabus_routes import (
    SyllabusPayload, UnitPayload, ChapterPayload, TopicPayload, SubtopicPayload,
    publish_syllabus, validate_allocation, validate_syllabus_fields,
)
from syllabus_service import clean, hierarchy_metrics, now_iso
from server import (
    AdminActionPayload, RegAccount, RegAcademic, RegPersonal, RegisterPayload,
    admin_action, create_student_registration, validate_password,
)

logger = logging.getLogger(__name__)


class SeedConflict(RuntimeError):
    """A stable seed key collides with a record the seed does not own."""


def seed_marker(key):
    return {"namespace": SEED_NAMESPACE, "key": key}


def seed_id(key):
    return f"{SEED_ID_PREFIX}{key}"


def expected_passwords(account_keys, existing_keys):
    passwords = {}
    errors = []
    for key in account_keys:
        if key in existing_keys:
            continue
        spec = ACCOUNT_SPECS[key]
        password = os.environ.get(spec["password_env"], "")
        if not password:
            errors.append(f"{spec['password_env']} is required to create {key}.")
        elif validate_password(password):
            errors.append(f"{spec['password_env']} does not meet the application password policy.")
        else:
            passwords[key] = password
    return passwords, errors


async def ensure_seed_record(collection_name, key, record, natural_query=None):
    """Insert a seed-owned record once; never update an existing document."""
    collection = db[collection_name]
    record_id = record["id"]
    existing = await collection.find_one({"id": record_id}, {"_id": 0})
    if existing:
        if existing.get("demo_seed") == seed_marker(key):
            return existing, "skipped"
        raise SeedConflict(
            f"{collection_name}:{record_id} exists but is not owned by this seed."
        )
    if natural_query and await collection.find_one(natural_query, {"_id": 0}):
        raise SeedConflict(
            f"{collection_name} has a natural-key conflict for seed key {key}."
        )
    record["demo_seed"] = seed_marker(key)
    await collection.insert_one(record)
    return record, "created"


async def resolve_seed_accounts():
    now = datetime.now(timezone.utc).isoformat()
    existing_by_key = {}
    account_keys = list(ACCOUNT_SPECS)

    active_admins = await db.users.find({
        "role": "super_admin", "is_active": {"$ne": False},
        "status": {"$nin": ["inactive", "suspended"]},
    }, {"_id": 0}).sort("created_at", 1).to_list(1000)
    existing_admin = active_admins[0] if active_admins else None

    for key in account_keys:
        spec = ACCOUNT_SPECS[key]
        by_id = await db.users.find_one({"id": spec["id"]}, {"_id": 0})
        by_email = await db.users.find_one({"email": spec["email"]}, {"_id": 0})
        if key == "super_admin" and existing_admin:
            if by_id and by_id.get("id") != existing_admin.get("id"):
                raise SeedConflict("The reserved demo administrator ID is already in use.")
            if by_email and by_email.get("id") != existing_admin.get("id"):
                raise SeedConflict("The demo administrator email is already in use.")
            existing_by_key[key] = existing_admin
            continue
        if key == "super_admin" and (by_id or by_email):
            existing = by_id or by_email
            if by_id and by_email and by_id.get("id") != by_email.get("id"):
                raise SeedConflict("The reserved demo administrator ID and email refer to different users.")
            if (existing.get("demo_seed") != seed_marker(key)
                    or existing.get("role") != "super_admin"
                    or existing.get("email") != spec["email"]):
                raise SeedConflict("The reserved demo administrator identity conflicts with an existing user.")
            raise SeedConflict(
                "The seed-owned Super Admin exists but is inactive; reactivate it through the normal admin workflow."
            )
        if by_id or by_email:
            existing = by_id or by_email
            if (by_id and by_email and by_id.get("id") != by_email.get("id")):
                raise SeedConflict(f"Account key {key} has an ID/email conflict.")
            if existing.get("demo_seed") != seed_marker(key):
                raise SeedConflict(f"Account key {key} conflicts with an existing user.")
            if existing.get("role") != spec["role"] or existing.get("email") != spec["email"]:
                raise SeedConflict(f"Seed-owned account key {key} has incompatible identity fields.")
            allowed_statuses = {spec.get("status", "active")}
            if key in APPROVED_STUDENT_KEYS:
                allowed_statuses.update({STATUS["PENDING"], STATUS["SUBMITTED"]})
            if (existing.get("is_active", True) is False
                    or existing.get("status") not in allowed_statuses):
                raise SeedConflict(
                    f"Seed-owned account key {key} is not in its expected active or approval state."
                )
            if key.startswith("faculty_") and not existing.get("faculty_profile"):
                raise SeedConflict(f"Seed-owned faculty account {key} has no faculty profile.")
            existing_by_key[key] = existing

    create_keys = [key for key in account_keys if key not in existing_by_key]
    passwords, errors = expected_passwords(create_keys, set())
    if errors:
        raise ValueError(" ".join(errors))
    for key in create_keys:
        spec = ACCOUNT_SPECS[key]
        if spec.get("mobile"):
            digits = "".join(char for char in spec["mobile"] if char.isdigit())
            duplicate = await db.users.find_one({"mobile_digits": digits}, {"_id": 0, "id": 1})
            if duplicate:
                raise SeedConflict(f"Demo mobile number for {key} is already in use.")

    return existing_by_key, create_keys, passwords, now


async def find_demo_offerings():
    programme = await db.programmes.find_one(
        {"code": PROGRAMME_CODE, "status": {"$ne": "archived"}}, {"_id": 0})
    if not programme:
        raise ValueError(f"Configure the existing {PROGRAMME_CODE} programme first.")

    contexts = await active_offerings()
    grouped = {}
    for context in contexts:
        allocation = context["allocation"]
        if (allocation.get("programme_id") != programme["id"]
                or context["academic_year"].get("status") != "active"
                or context["batch"].get("status") != "active"
                or context["semester"].get("status") != "active"):
            continue
        key = (allocation["batch_id"], allocation["semester_id"])
        grouped.setdefault(key, context)

    candidates = []
    for batch_id, semester_id in sorted(grouped):
        sample = grouped[(batch_id, semester_id)]
        batch, semester = sample["batch"], sample["semester"]
        config = await registration_subject_config(
            batch["code"], semester["number"], allow_fallback=False)
        if not config.get("configured"):
            continue
        elective_code = config["electives"][0]["code"] if config["required_elective_selections"] == 1 and config["electives"] else None
        snapshot, error = await build_enrollment_snapshot(
            batch["code"], semester["number"], elective_code)
        if error or not snapshot or len(snapshot["enrolled_subjects"]) < 2:
            continue
        allocation_ids = [
            row.get("allocation_id") for row in snapshot["enrolled_subjects"]
            if row.get("allocation_id")
        ]
        if len(set(allocation_ids)) < 2:
            continue
        by_id = {context["allocation"]["id"]: context for context in contexts}
        selected = [by_id[allocation_id] for allocation_id in allocation_ids if allocation_id in by_id]
        syllabus_targets = []
        for context in selected:
            allocation_id = context["allocation"]["id"]
            existing = await db.syllabuses.find_one(
                {"allocation_id": allocation_id}, {"_id": 0})
            if not existing or existing.get("status") == "published" or (
                    (existing.get("demo_seed") or {}).get("namespace") == SEED_NAMESPACE):
                syllabus_targets.append(context)
        if len(syllabus_targets) >= 2:
            candidates.append({
                "programme": programme,
                "batch": batch,
                "semester": semester,
                "enrollment": snapshot,
                "contexts": selected,
                "syllabus_targets": syllabus_targets[:2],
            })
    if not candidates:
        raise ValueError(
            "No configured active offering has at least two enrolled subjects and two syllabus-ready allocations."
        )
    return candidates[0]


def account_record(key, password, now):
    spec = ACCOUNT_SPECS[key]
    if key in STUDENT_KEYS:
        raise ValueError("Student accounts must use the validated registration workflow.")
    record = {
        "id": spec["id"],
        "email": spec["email"],
        "full_name": spec["full_name"],
        "role": spec["role"],
        "roles": list(spec["roles"]),
        "status": spec.get("status", "active"),
        "is_active": True,
        "is_demo": True,
        "password_hash": hash_password(password),
        "created_at": now,
        "updated_at": now,
        "demo_seed": seed_marker(key),
    }
    if spec.get("mobile"):
        record["mobile"] = spec["mobile"]
        record["country_code"] = "+91"
        record["mobile_digits"] = spec["mobile"]
    if key.startswith("faculty_"):
        profile = {**spec["faculty_profile"]}
        record["faculty_profile"] = profile
        record["reference_number"] = profile["faculty_id"]
    elif key == "super_admin":
        record["role_id"] = "super_admin"
    return record


async def create_accounts(existing, create_keys, passwords, now, offering, report):
    users = dict(existing)
    for key in create_keys:
        try:
            if key in STUDENT_KEYS:
                user = await create_student_account(
                    key, passwords[key], offering, users["super_admin"], report)
                action = None
            else:
                record = account_record(key, passwords[key], now)
                user, action = await ensure_seed_record(
                    "users", key, record, {"email": record["email"]})
        except Exception as exc:
            record_id = ACCOUNT_SPECS[key]["id"]
            if isinstance(exc, SeedConflict):
                report.add("users", record_id, "rejected")
            report.error("users", f"{record_id}: {safe_error(exc)}")
            if key == "super_admin":
                break
            continue
        users[key] = user
        if action:
            report.add("users", user["id"], action)
    for key, user in existing.items():
        report.add("users", user["id"], "reused-existing-admin" if key == "super_admin"
                   and user.get("demo_seed") != seed_marker(key) else "skipped")
    for key in APPROVED_STUDENT_KEYS:
        student = users.get(key)
        if student and student.get("status") in {STATUS["PENDING"], STATUS["SUBMITTED"]}:
            try:
                users[key] = await approve_seed_student(
                    student, users["super_admin"], report)
            except Exception as exc:
                report.error("users", f"{student['id']}: {safe_error(exc)}")
    return users


def registration_payload(key, password, offering):
    spec = ACCOUNT_SPECS[key]
    elective = offering["enrollment"].get("elective")
    return RegisterPayload(
        personal=RegPersonal(
            full_name=spec["full_name"],
            date_of_birth=spec["date_of_birth"],
            gender=spec["gender"],
            email=spec["email"],
            mobile=spec["mobile"],
            country_code="+91",
        ),
        academic=RegAcademic(
            programme=offering["programme"]["code"],
            admission_year=offering["contexts"][0]["academic_year"]["name"],
            batch=offering["batch"]["code"],
            semester=offering["semester"]["number"],
            elective_code=elective["code"] if elective else "",
        ),
        account=RegAccount(
            password=password,
            confirm_password=password,
            accept_terms=True,
            accept_privacy=True,
            accept_declaration=True,
        ),
    )


async def create_student_account(key, password, offering, admin, report):
    user = await create_student_registration(
        registration_payload(key, password, offering),
        user_id=ACCOUNT_SPECS[key]["id"],
        is_demo=True,
        demo_seed=seed_marker(key),
    )
    report.add("users", user["id"], "created")
    if key in APPROVED_STUDENT_KEYS:
        user = await approve_seed_student(user, admin, report)
    return user


async def approve_seed_student(student, admin, report):
    await admin_action(
        student["id"], AdminActionPayload(action="approve"),
        workflow_user(admin, "super_admin"),
    )
    approved = await db.users.find_one({"id": student["id"]}, {"_id": 0})
    if not approved or approved.get("status") != STATUS["APPROVED"]:
        raise RuntimeError(
            f"Student {student['id']} was not approved by the existing workflow."
        )
    report.add("users", student["id"], "updated")
    return approved


def workflow_user(user, role):
    return {**user, "active_role": role}


def safe_error(exc):
    message = str(exc)
    for spec in ACCOUNT_SPECS.values():
        secret = os.environ.get(spec["password_env"])
        if secret:
            message = message.replace(secret, "[redacted]")
    for name in ("MONGO_URL", "JWT_SECRET"):
        secret = os.environ.get(name)
        if secret:
            message = message.replace(secret, "[redacted]")
    return f"{type(exc).__name__}: {message or 'no further details'}"


async def attempt_record(report, collection, record_id, operation):
    try:
        return await operation()
    except Exception as exc:
        if isinstance(exc, SeedConflict):
            report.add(collection, record_id, "rejected")
        report.error(collection, f"{record_id}: {safe_error(exc)}")
        return None


def _assignment_seed_key(faculty_key, allocation_id):
    return f"assignment-{faculty_key}-{allocation_id}"


async def ensure_assignment(faculty_key, faculty, context, actor, report):
    allocation = context["allocation"]
    key = _assignment_seed_key(faculty_key, allocation["id"])
    assignment_id = seed_id(key)
    profile = faculty.get("faculty_profile")
    if not profile:
        raise SeedConflict(
            f"Seed-owned faculty record {faculty['id']} has no profile to receive an assignment."
        )
    assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
    existing = next((row for row in assignments if row.get("id") == assignment_id), None)
    if existing:
        if existing.get("allocation_id") != allocation["id"] or existing.get("status") != "active":
            raise SeedConflict(f"Seed assignment {assignment_id} has incompatible fields.")
        report.add("faculty_assignments", assignment_id, "skipped")
        return existing
    payload = AssignmentPayload(
        faculty_id=faculty["id"], allocation_id=allocation["id"], start_date=date.today())
    validated_faculty, validated_context = await valid_payload(payload)
    await reject_duplicate(faculty["id"], allocation["id"])
    assignment = assignment_record(payload, validated_faculty, validated_context, actor["id"])
    assignment["id"] = assignment_id
    assignment["history"] = [assignment_event("created", actor["id"], after={
        "faculty_id": faculty["id"],
        "allocation_id": allocation["id"],
        "status": "active",
    })]
    assignments.append(assignment)
    profile["assignments"] = assignments
    profile["assigned_subjects"] = assignments
    result = await db.users.update_one({
        "id": faculty["id"], "demo_seed": seed_marker(faculty_key),
    }, {"$set": {"faculty_profile": profile, "updated_at": now_iso()}})
    if not result.matched_count:
        raise SeedConflict(f"Refusing to modify non-seed-owned faculty record {faculty['id']}.")
    report.add("users", faculty["id"], "updated")
    report.add("faculty_assignments", assignment_id, "created")
    return assignment


def build_syllabus_tree(key, subject_name):
    units = []
    for unit_number in (1, 2):
        unit_id = seed_id(f"{key}-unit-{unit_number}")
        unit_payload = UnitPayload(
            number=unit_number,
            title=f"Unit {unit_number}: {subject_name} foundations",
            description=f"Core concepts and practical context for {subject_name}.",
            learning_objectives=["Explain key concepts", "Apply methods to a worked example"],
            estimated_teaching_hours=8,
            display_order=unit_number,
        )
        unit = {
            **unit_payload.model_dump(),
            "id": unit_id, "status": "active", "chapters": [],
        }
        for chapter_number in (1, 2):
            chapter_id = seed_id(f"{key}-unit-{unit_number}-chapter-{chapter_number}")
            chapter_payload = ChapterPayload(
                number=chapter_number,
                title=f"Chapter {unit_number}.{chapter_number}: Applied concepts",
                description=f"Demonstrations and analysis for {subject_name}.",
                learning_objectives=["Interpret examples", "Compare alternative approaches"],
                estimated_teaching_hours=4,
                display_order=chapter_number,
            )
            chapter = {
                **chapter_payload.model_dump(),
                "id": chapter_id, "status": "active", "topics": [],
            }
            topic_payload = TopicPayload(
                title="Concepts and worked examples",
                description="Structured overview with a guided example.",
                learning_objectives=["Summarize the topic", "Solve a representative problem"],
                estimated_teaching_hours=2,
                display_order=1,
            )
            topic = {
                **topic_payload.model_dump(),
                "id": seed_id(f"{key}-u{unit_number}-c{chapter_number}-topic-1"),
                "status": "active", "subtopics": [],
            }
            subtopic_payload = SubtopicPayload(
                title="Guided practice",
                description="Practice activity for discussion in class.",
                display_order=1,
            )
            topic["subtopics"].append({
                **subtopic_payload.model_dump(),
                "id": seed_id(f"{key}-u{unit_number}-c{chapter_number}-subtopic-1"),
                "status": "active",
            })
            chapter["topics"].append(topic)
            unit["chapters"].append(chapter)
        units.append(unit)
    return units


async def ensure_syllabus(context, actor, report):
    allocation = context["allocation"]
    key = f"syllabus-{allocation['id']}"
    existing = await db.syllabuses.find_one({"allocation_id": allocation["id"]}, {"_id": 0})
    if existing and existing.get("demo_seed") != seed_marker(key):
        if existing.get("status") == "published":
            report.add("syllabuses", existing["id"], "reused-published")
            return existing
        raise SeedConflict(
            f"Syllabus {existing['id']} exists in {existing.get('status')} state and is not seed-owned."
        )
    if existing and existing.get("status") == "published":
        report.add("syllabuses", existing["id"], "skipped")
        return existing
    if existing and existing.get("status") != "draft":
        raise SeedConflict(
            f"Seed-owned syllabus {existing['id']} is {existing.get('status')}; it will not be changed."
        )
    if not existing:
        payload = SyllabusPayload(
            title=f"Demonstration syllabus - {context['subject']['name']}",
            description="Fictional instructional outline for the isolated local demonstration database.",
            allocation_id=allocation["id"],
            effective_academic_year_id=allocation["academic_year_id"],
            effective_date=date.today().isoformat(),
        )
        validated_allocation, errors = await validate_allocation(payload.allocation_id)
        if errors:
            raise ValueError(f"Invalid allocation for syllabus seed: {errors}")
        await validate_syllabus_fields(
            payload.title, payload.effective_academic_year_id,
            payload.effective_date, validated_allocation, errors)
        if errors:
            raise ValueError(f"Invalid syllabus seed fields: {errors}")
        record = {
            "id": seed_id(key),
            "allocation_id": allocation["id"],
            "title": clean(payload.title),
            "description": clean(payload.description),
            "version": 1,
            "effective_academic_year_id": payload.effective_academic_year_id,
            "effective_date": payload.effective_date,
            "status": "draft",
            "units": build_syllabus_tree(key, context["subject"]["name"]),
            "created_by": actor["id"],
            "created_at": now_iso(),
            "updated_by": actor["id"],
            "updated_at": now_iso(),
            "published_at": None,
            "demo_seed": seed_marker(key),
        }
        hierarchy_metrics(record)
        record, status = await ensure_seed_record(
            "syllabuses", key, record,
            {"allocation_id": allocation["id"], "version": 1},
        )
        report.add("syllabuses", record["id"], status)
    if record.get("status") == "draft":
        was_existing = bool(existing)
        await publish_syllabus(record["id"], actor)
        record = await db.syllabuses.find_one({"id": record["id"]}, {"_id": 0})
        if was_existing:
            report.add("syllabuses", record["id"], "updated")
        report.add("syllabuses", record["id"], "published")
    return record


def demo_pdf(title, subject, detail):
    def escape(value):
        text = str(value).encode("ascii", "replace").decode("ascii")
        return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    lines = [escape(title), escape(subject), escape(detail),
             "Local demonstration material. No real student data."]
    commands = "BT /F1 15 Tf 50 760 Td "
    commands += " T* ".join(f"({line}) Tj" for line in lines)
    commands += " ET"
    stream = commands.encode("ascii")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode("ascii") + b" >>\nstream\n" + stream + b"\nendstream",
    ]
    output = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for number, body in enumerate(objects, 1):
        offsets.append(len(output))
        output.extend(f"{number} 0 obj\n".encode("ascii"))
        output.extend(body)
        output.extend(b"\nendobj\n")
    xref_offset = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    output.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n".encode("ascii")
    )
    return bytes(output)


def upload_pdf(filename, content):
    return UploadFile(
        filename=filename,
        file=BytesIO(content),
        headers=Headers({"content-type": "application/pdf"}),
    )


async def store_resource(context, faculty, actor, key, resource_type, title, detail, report):
    record_id = seed_id(key)
    existing = await db.learning_resources.find_one({"id": record_id}, {"_id": 0})
    if existing:
        if existing.get("demo_seed") != seed_marker(key):
            raise SeedConflict(f"Resource ID {record_id} is not seed-owned.")
        if existing.get("status") == "draft":
            if not existing.get("storage_key") or not resource_storage.file_exists(existing["storage_key"]):
                raise ValueError(f"Seed resource {record_id} is missing its stored file.")
            await publish_resource(record_id, workflow_user(actor, "super_admin"))
            report.add("learning_resources", record_id, "updated")
            report.add("learning_resources", record_id, "published")
        elif existing.get("status") == "published":
            if not existing.get("storage_key") or not resource_storage.file_exists(existing["storage_key"]):
                raise ValueError(f"Published seed resource {record_id} is missing its stored file.")
            report.add("learning_resources", record_id, "skipped")
        else:
            raise SeedConflict(
                f"Seed resource {record_id} is {existing.get('status')}; it will not be changed."
            )
        return existing

    payload = ResourcePayload(
        title=title,
        description="Fictional material prepared for the local development demonstration.",
        resource_type=resource_type,
        allocation_id=context["allocation"]["id"],
        audience=["student", "faculty"],
    )
    faculty_actor = workflow_user(faculty, "faculty")
    academic_context, link_url = await validate_resource_payload(
        payload, faculty_actor, is_file=True)
    content = demo_pdf(title, context["subject"]["name"], detail)
    uploaded = await resource_storage.store_upload(upload_pdf(f"{key}.pdf", content))
    if not resource_storage.SAFE_KEY.fullmatch(uploaded["storage_key"]):
        resource_storage.remove_file(uploaded["storage_key"])
        raise ValueError("Resource storage returned an invalid generated key.")
    try:
        await reject_resource_duplicate(
            "sha256", uploaded["sha256"], context["allocation"]["id"])
        record = resource_record(
            payload, faculty_actor, academic_context, None,
            file_data=uploaded, link_url=link_url)
    except Exception:
        try:
            resource_storage.remove_file(uploaded["storage_key"])
        except OSError:
            logger.exception("Could not remove a demo resource file after validation failure.")
        raise
    record["id"] = record_id
    record["resource_family_id"] = seed_id(f"{key}-family")
    record["demo_seed"] = seed_marker(key)
    await persist_resource(record, file_data=uploaded)
    report.add("learning_resources", record_id, "created")
    await publish_resource(record_id, workflow_user(actor, "super_admin"))
    report.add("learning_resources", record_id, "published")
    return record


async def ensure_question_paper(context, faculty, actor, key, report):
    paper_id = seed_id(key)
    existing = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    if existing:
        if existing.get("demo_seed") != seed_marker(key):
            raise SeedConflict(f"Question paper ID {paper_id} is not seed-owned.")
        if not existing.get("storage_key") or not resource_storage.file_exists(existing["storage_key"]):
            raise ValueError(f"Seed question paper {paper_id} is missing its stored file.")
        if existing.get("status") == "draft":
            await submit_question_paper(paper_id, workflow_user(faculty, "faculty"))
            report.add("question_papers", paper_id, "updated")
            existing = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
        if existing.get("status") == "submitted":
            await review_question_paper(
                paper_id, ReviewPayload(action=ReviewAction.APPROVE),
                workflow_user(actor, "super_admin"))
            report.add("question_papers", paper_id, "updated")
            existing = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
        if existing.get("status") == "approved":
            await publish_question_paper(
                paper_id, workflow_user(actor, "super_admin"))
            report.add("question_papers", paper_id, "updated")
            report.add("question_papers", paper_id, "published")
        elif existing.get("status") == "published":
            report.add("question_papers", paper_id, "skipped")
        else:
            raise SeedConflict(
                f"Seed question paper {paper_id} is {existing.get('status')}; it will not be changed."
            )
        return existing

    exam_date = date.today() + timedelta(days=30)
    payload = QuestionPaperPayload(
        title=f"Demonstration {context['subject']['name']} assessment",
        description="Fictional assessment paper for local workflow demonstration.",
        allocation_id=context["allocation"]["id"],
        exam_type=ExamType.INTERNAL,
        exam_date=exam_date,
        duration_minutes=120,
        maximum_marks=100,
        instructions="Answer all sections. This is sample material, not an official examination.",
    )
    faculty_actor = workflow_user(faculty, "faculty")
    academic_context = await validate_question_payload(payload, faculty_actor)
    content = demo_pdf(payload.title, context["subject"]["name"],
                       "Fictional internal assessment sample. Not for official use.")
    uploaded = await resource_storage.store_upload(upload_pdf(f"{key}.pdf", content))
    paper = paper_record(
        payload, faculty, academic_context, file_data=uploaded,
        family_id=seed_id(f"{key}-family"), version=1,
    )
    paper["id"] = paper_id
    paper["demo_seed"] = seed_marker(key)
    conflict = await db.question_papers.find_one({
        "family_id": paper["family_id"], "version": paper["version"],
    }, {"_id": 0})
    if conflict:
        try:
            resource_storage.remove_file(uploaded["storage_key"])
        except OSError:
            logger.exception("Could not remove a demo paper file after family/version conflict.")
        raise SeedConflict(
            f"Question paper family/version already exists for seed key {key}."
        )
    try:
        await db.question_papers.insert_one(paper)
    except Exception:
        try:
            resource_storage.remove_file(uploaded["storage_key"])
        except OSError:
            logger.exception("Could not remove a demo paper file after metadata failure.")
        raise
    report.add("question_papers", paper_id, "created")
    await submit_question_paper(paper_id, faculty_actor)
    await review_question_paper(
        paper_id, ReviewPayload(action=ReviewAction.APPROVE),
        workflow_user(actor, "super_admin"))
    await publish_question_paper(
        paper_id, workflow_user(actor, "super_admin"))
    report.add("question_papers", paper_id, "published")
    return await db.question_papers.find_one({"id": paper_id}, {"_id": 0})


async def ensure_lecture(context, assignment, faculty, actor, key, day_offset, report):
    lecture_id = seed_id(key)
    if (not faculty_is_active(faculty)
            or assignment.get("faculty_id") != faculty.get("id")):
        raise SeedConflict(
            f"Lecture {lecture_id} does not match an active assigned faculty account."
        )
    existing = await db.lecture_schedules.find_one({"id": lecture_id}, {"_id": 0})
    if existing:
        if existing.get("demo_seed") != seed_marker(key):
            raise SeedConflict(f"Lecture ID {lecture_id} is not seed-owned.")
        report.add("lecture_schedules", lecture_id, "skipped")
        return existing
    target_date = date.today() + timedelta(days=day_offset)
    payload = SchedulePayload(
        allocation_id=context["allocation"]["id"],
        assignment_id=assignment["id"],
        scheduled_date=target_date,
        start_time="10:00",
        end_time="11:30",
        delivery_mode="in_person",
        venue="CDOE Demonstration Room",
        title=f"{context['subject']['name']} seminar",
        description="Upcoming local demonstration lecture; no attendance is recorded.",
    )
    async with write_transaction() as session:
        candidate = await build_candidate(payload, session)
        await conflicts_for(candidate, session)
        now = now_iso()
        candidate.update({
            "id": lecture_id,
            "created_by": actor["id"],
            "created_at": now,
            "updated_at": now,
            "history": [schedule_event(
                "scheduled", actor["id"], after=schedule_snapshot(candidate))],
            "demo_seed": seed_marker(key),
        })
        await db.lecture_schedules.insert_one(candidate, session=session)
    report.add("lecture_schedules", lecture_id, "created")
    return candidate


class SeedReport:
    def __init__(self):
        self.items = []
        self.errors = []

    def add(self, collection, record_id, status):
        self.items.append({
            "collection": collection,
            "id": record_id,
            "status": status,
        })

    def error(self, phase, message):
        self.errors.append({"phase": phase, "message": message})
        logger.error("Demo seed %s: %s", phase, message)

    @property
    def failed(self):
        return bool(self.errors)


async def seed_demo_dataset():
    report = SeedReport()
    offering = await find_demo_offerings()
    existing, create_keys, passwords, now = await resolve_seed_accounts()
    users = await create_accounts(existing, create_keys, passwords, now, offering, report)
    admin = users.get("super_admin")
    if not admin:
        report.error("accounts", "No usable Super Admin is available; dependent records were not attempted.")
        return report

    faculty_assignments = {}
    faculty_contexts = {}
    for index, context in enumerate(offering["contexts"][:2]):
        faculty_key = FACULTY_KEYS[index]
        faculty = users.get(faculty_key)
        if not faculty:
            report.error("faculty_assignments",
                         f"{faculty_key} account is unavailable; dependent records were skipped.")
            continue
        assignment = await attempt_record(
            report, "faculty_assignments",
            f"{faculty_key}:{context['allocation']['id']}",
            lambda: ensure_assignment(faculty_key, faculty, context, admin, report),
        )
        if not assignment:
            continue
        faculty_assignments[faculty_key] = assignment
        faculty_contexts[faculty_key] = context

    for context in offering["syllabus_targets"]:
        await attempt_record(
            report, "syllabuses", context["allocation"]["id"],
            lambda context=context: ensure_syllabus(context, admin, report),
        )

    resource_types = ("study_material", "lecture_notes", "reference_document", "presentation")
    for index, resource_type in enumerate(resource_types):
        faculty_key = FACULTY_KEYS[index % 2]
        context = offering["contexts"][index % 2]
        key = f"resource-{index + 1}-{context['allocation']['id']}"
        faculty = users.get(faculty_key)
        if faculty_key not in faculty_assignments or not faculty:
            report.error("learning_resources",
                         f"{key}: required faculty assignment is unavailable; record was not attempted.")
            continue
        await attempt_record(
            report, "learning_resources", key,
            lambda: store_resource(
                context, faculty, admin, key, resource_type,
                f"{context['subject']['name']} {resource_type.replace('_', ' ').title()}",
                f"Resource overview for {context['subject']['code']}.",
                report,
            ),
        )

    for index, context in enumerate(offering["contexts"][:2]):
        faculty_key = FACULTY_KEYS[index]
        faculty = users.get(faculty_key)
        key = f"question-paper-{index + 1}-{context['allocation']['id']}"
        if faculty_key not in faculty_assignments or not faculty:
            report.error("question_papers",
                         f"{key}: required faculty assignment is unavailable; record was not attempted.")
            continue
        await attempt_record(
            report, "question_papers", key,
            lambda: ensure_question_paper(context, faculty, admin, key, report),
        )

    lecture_plans = [
        (0, 1),
        (1, 3),
        (0, 5),
    ]
    for index, (faculty_index, day_offset) in enumerate(lecture_plans, 1):
        faculty_key = FACULTY_KEYS[faculty_index]
        faculty = users.get(faculty_key)
        assignment = faculty_assignments.get(faculty_key)
        context = faculty_contexts.get(faculty_key)
        key = f"lecture-{index}"
        if not (faculty and assignment and context):
            report.error("lecture_schedules",
                         f"{key}: required faculty assignment is unavailable; record was not attempted.")
            continue
        await attempt_record(
            report, "lecture_schedules", key,
            lambda: ensure_lecture(
                context, assignment, faculty, admin, key, day_offset, report),
        )

    logger.info(
        "Demo seed finished: %d record actions, %d errors.",
        len(report.items), len(report.errors),
    )
    return report
